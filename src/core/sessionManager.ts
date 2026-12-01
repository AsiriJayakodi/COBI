import {
    AgentLifecycleState,
    PauseReason,
    SessionSnapshot,
    SessionState,
} from './gameState';
import { PauseManager } from './pauseManager';

export interface SessionCallbacks {
    readonly onStartGame?: () => void;
    readonly onPauseGame?: (reason: PauseReason | undefined) => void;
    readonly onResumeGame?: () => void;
    readonly onStopGame?: () => void;
    readonly onStateChange?: (snapshot: SessionSnapshot) => void;
}

/**
 * Coordinates explicit session states, independent pause reasons, terminal switching, and errors.
 */
export class SessionManager {
    private readonly pauseManager = new PauseManager();
    private readonly callbacks: SessionCallbacks;

    private state: SessionState = 'idle';
    private terminalActive = false;
    private agentState: AgentLifecycleState = 'unknown';
    private agentPermitsGameplay = true;
    private lastError: string | undefined;

    public constructor(callbacks: SessionCallbacks = {}) {
        this.callbacks = callbacks;
    }

    public startManualSession(): SessionSnapshot {
        if (this.pauseManager.hasReason('shutdown')) {
            return this.getSnapshot();
        }

        if (this.state === 'starting' || this.state === 'playing' || this.state === 'paused') {
            return this.getSnapshot();
        }

        this.pauseManager.clearAll();
        this.agentPermitsGameplay = true;
        this.lastError = undefined;
        this.state = 'starting';
        this.emitStateChange();

        try {
            this.callbacks.onStartGame?.();
        } catch (error) {
            this.handleError(error);
            return this.getSnapshot();
        }

        if (this.state === 'starting') {
            if (this.pauseManager.hasAnyReason()) {
                this.state = 'paused';
                this.safeInvoke(() =>
                    this.callbacks.onPauseGame?.(this.pauseManager.getPrimaryReason())
                );
            } else {
                this.state = 'playing';
            }
            this.emitStateChange();
        }

        return this.getSnapshot();
    }

    /**
     * Starts a game session automatically on agent activity when no shutdown or manual blocker exists.
     */
    public startAutoSession(): SessionSnapshot {
        if (
            this.pauseManager.hasReason('shutdown') ||
            this.pauseManager.hasReason('manual')
        ) {
            return this.getSnapshot();
        }

        if (this.state === 'starting' || this.state === 'playing' || this.state === 'paused') {
            return this.getSnapshot();
        }

        this.pauseManager.removeReason('agent-finished');
        this.pauseManager.removeReason('agent-needs-input');
        this.pauseManager.removeReason('agent-error');
        this.pauseManager.removeReason('terminal-switch');
        this.agentPermitsGameplay = true;
        this.lastError = undefined;
        this.state = 'starting';
        this.emitStateChange();

        try {
            this.callbacks.onStartGame?.();
        } catch (error) {
            this.handleError(error);
            return this.getSnapshot();
        }

        if (this.state === 'starting') {
            if (this.pauseManager.hasAnyReason()) {
                this.state = 'paused';
                this.safeInvoke(() =>
                    this.callbacks.onPauseGame?.(this.pauseManager.getPrimaryReason())
                );
            } else {
                this.state = 'playing';
            }
            this.emitStateChange();
        }

        return this.getSnapshot();
    }

    public pauseManual(): boolean {
        if (this.state !== 'playing' && this.state !== 'paused') {
            return false;
        }

        this.pauseManager.addReason('manual');

        if (this.state === 'playing') {
            this.state = 'paused';
            this.safeInvoke(() => this.callbacks.onPauseGame?.('manual'));
            this.emitStateChange();
        } else {
            this.emitStateChange();
        }

        return true;
    }

    public resumeManual(): boolean {
        if (this.state !== 'paused' && this.state !== 'playing') {
            return false;
        }

        this.pauseManager.removeReason('manual');
        this.pauseManager.removeReason('agent-finished');
        this.pauseManager.removeReason('agent-needs-input');
        this.pauseManager.removeReason('agent-error');
        this.agentPermitsGameplay = true;

        if (this.state === 'playing') {
            return true;
        }

        if (this.canResumeGameplay()) {
            this.state = 'playing';
            this.safeInvoke(() => this.callbacks.onResumeGame?.());
            this.emitStateChange();
            return true;
        }

        this.safeInvoke(() =>
            this.callbacks.onPauseGame?.(this.pauseManager.getPrimaryReason())
        );
        this.emitStateChange();
        return false;
    }

    public toggleManualPause(): boolean {
        if (this.state === 'playing') {
            return this.pauseManual();
        }
        if (this.state === 'paused') {
            return this.resumeManual();
        }
        return false;
    }

    public stopSession(): boolean {
        if (this.state === 'idle' || this.state === 'stopped') {
            return false;
        }

        this.pauseManager.clearAll();
        this.state = 'stopped';
        this.safeInvoke(() => this.callbacks.onStopGame?.());
        this.emitStateChange();
        return true;
    }

    public onTerminalActiveChanged(isActive: boolean): void {
        this.terminalActive = isActive;

        if (!isActive) {
            if (this.state === 'starting' || this.state === 'playing' || this.state === 'paused') {
                this.pauseManager.addReason('terminal-switch');
                if (this.state === 'playing') {
                    this.state = 'paused';
                    this.safeInvoke(() => this.callbacks.onPauseGame?.('terminal-switch'));
                }
                this.emitStateChange();
            }
            return;
        }

        this.pauseManager.removeReason('terminal-switch');

        if (this.state === 'paused' && this.canResumeGameplay()) {
            this.state = 'playing';
            this.safeInvoke(() => this.callbacks.onResumeGame?.());
            this.emitStateChange();
            return;
        }

        this.emitStateChange();
    }

    public onTerminalClosed(): void {
        const hadActiveSession = this.state !== 'idle';
        this.terminalActive = false;
        this.pauseManager.clearAll();

        if (!hadActiveSession) {
            return;
        }

        this.state = 'idle';
        this.safeInvoke(() => this.callbacks.onStopGame?.());
        this.emitStateChange();
    }

    public onAgentStateChanged(nextAgentState: AgentLifecycleState): void {
        this.agentState = nextAgentState;

        if (nextAgentState === 'working') {
            this.agentPermitsGameplay = true;
            this.pauseManager.removeReason('agent-finished');
            this.pauseManager.removeReason('agent-needs-input');
            this.pauseManager.removeReason('agent-error');

            if (this.state === 'paused' && this.canResumeGameplay()) {
                this.state = 'playing';
                this.safeInvoke(() => this.callbacks.onResumeGame?.());
            }
            this.emitStateChange();
            return;
        }

        if (nextAgentState === 'completed') {
            this.applyAgentBlocker('agent-finished', 'completed');
            return;
        }

        if (nextAgentState === 'needs-input') {
            this.applyAgentBlocker('agent-needs-input');
            return;
        }

        if (nextAgentState === 'error') {
            this.applyAgentBlocker('agent-error');
            return;
        }

        this.emitStateChange();
    }

    public handleError(error: unknown): void {
        this.lastError = error instanceof Error ? error.message : String(error);
        this.state = 'error';
        this.safeInvoke(() => this.callbacks.onStopGame?.());
        this.emitStateChange();
    }

    public dispose(): void {
        this.pauseManager.addReason('shutdown');
        const wasActive =
            this.state === 'starting' || this.state === 'playing' || this.state === 'paused';
        if (wasActive) {
            this.state = 'stopped';
            this.safeInvoke(() => this.callbacks.onStopGame?.());
            this.emitStateChange();
        }
    }

    public canResumeGameplay(): boolean {
        return (
            !this.pauseManager.hasAnyReason() &&
            this.terminalActive &&
            this.agentPermitsGameplay
        );
    }

    public getPrimaryPauseReason(): PauseReason | undefined {
        return this.pauseManager.getPrimaryReason();
    }

    public hasPauseReason(reason: PauseReason): boolean {
        return this.pauseManager.hasReason(reason);
    }

    public getSnapshot(): SessionSnapshot {
        return {
            state: this.state,
            pauseReasons: this.pauseManager.getReasons(),
            terminalActive: this.terminalActive,
            agentState: this.agentState,
            agentPermitsGameplay: this.agentPermitsGameplay,
            lastError: this.lastError,
        };
    }

    private applyAgentBlocker(
        reason: 'agent-finished' | 'agent-needs-input' | 'agent-error',
        idleTransition?: 'completed'
    ): void {
        this.agentPermitsGameplay = false;
        this.pauseManager.addReason(reason);

        if (this.state === 'playing') {
            this.state = 'paused';
            this.safeInvoke(() => this.callbacks.onPauseGame?.(reason));
        } else if (this.state === 'paused') {
            this.safeInvoke(() =>
                this.callbacks.onPauseGame?.(this.pauseManager.getPrimaryReason())
            );
        } else if (this.state === 'idle' && idleTransition) {
            this.state = idleTransition;
        }

        this.emitStateChange();
    }

    private emitStateChange(): void {
        const snapshot = this.getSnapshot();
        this.safeInvoke(() => this.callbacks.onStateChange?.(snapshot));
    }

    private safeInvoke(action: () => void): void {
        try {
            action();
        } catch {
            // Keep session state transitions resilient against callback errors.
        }
    }
}
