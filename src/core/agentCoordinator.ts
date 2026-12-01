import { NormalizedAgentEvent } from '../agents/agentAdapter';
import { CobiMode } from './gameState';
import { SessionManager } from './sessionManager';

export interface AgentAutomationSettings {
    readonly mode: CobiMode;
    readonly autoStart: boolean;
    readonly autoPause: boolean;
    readonly activationDelayMs: number;
}

export interface AgentCoordinatorOptions {
    readonly getSettings: () => AgentAutomationSettings;
    readonly setTimeoutFn?: (callback: () => void, ms: number) => ReturnType<typeof setTimeout>;
    readonly clearTimeoutFn?: (handle: ReturnType<typeof setTimeout>) => void;
}

/**
 * Coordinates normalized AI agent events with SessionManager, including
 * configurable activation delay, automatic start/pause, and manual mode gating.
 */
export class AgentCoordinator {
    private readonly getSettings: () => AgentAutomationSettings;
    private readonly setTimeoutFn: (
        callback: () => void,
        ms: number
    ) => ReturnType<typeof setTimeout>;
    private readonly clearTimeoutFn: (handle: ReturnType<typeof setTimeout>) => void;

    private pendingTimer: ReturnType<typeof setTimeout> | undefined;
    private agentCurrentlyWorking = false;
    private autoActivatedForWindow = false;
    private userStoppedDuringWindow = false;
    private isDisposed = false;

    public constructor(
        private readonly sessionManager: SessionManager,
        options: AgentCoordinatorOptions
    ) {
        this.getSettings = options.getSettings;
        this.setTimeoutFn = options.setTimeoutFn ?? setTimeout;
        this.clearTimeoutFn = options.clearTimeoutFn ?? clearTimeout;
    }

    public handleAgentEvent(event: NormalizedAgentEvent): void {
        if (this.isDisposed) {
            return;
        }

        const settings = this.getSettings();
        if (settings.mode === 'manual') {
            this.clearPendingTimer();
            this.agentCurrentlyWorking = false;
            this.autoActivatedForWindow = false;
            this.userStoppedDuringWindow = false;
            return;
        }

        if (event.lifecycleState === 'working') {
            this.handleWorkingSignal(settings);
            return;
        }

        if (
            event.lifecycleState === 'completed' ||
            event.lifecycleState === 'needs-input' ||
            event.lifecycleState === 'error'
        ) {
            this.agentCurrentlyWorking = false;
            this.autoActivatedForWindow = false;
            this.userStoppedDuringWindow = false;
            this.clearPendingTimer();

            if (settings.autoPause) {
                this.sessionManager.onAgentStateChanged(event.lifecycleState);
            }
        }
    }

    public notifyUserStopped(): void {
        this.clearPendingTimer();
        if (this.agentCurrentlyWorking) {
            this.userStoppedDuringWindow = true;
        }
    }

    public onSettingsChanged(): void {
        const settings = this.getSettings();
        if (settings.mode === 'manual' || !settings.autoStart) {
            this.clearPendingTimer();
        }
    }

    public hasPendingActivation(): boolean {
        return this.pendingTimer !== undefined;
    }

    public isAgentWorking(): boolean {
        return this.agentCurrentlyWorking;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.clearPendingTimer();
    }

    private handleWorkingSignal(settings: AgentAutomationSettings): void {
        this.agentCurrentlyWorking = true;

        if (
            !settings.autoStart ||
            this.pendingTimer !== undefined ||
            this.autoActivatedForWindow ||
            this.userStoppedDuringWindow
        ) {
            return;
        }

        const snapshot = this.sessionManager.getSnapshot();
        const isPausedByAgent =
            this.sessionManager.hasPauseReason('agent-finished') ||
            this.sessionManager.hasPauseReason('agent-needs-input') ||
            this.sessionManager.hasPauseReason('agent-error');

        const canAutoActivate =
            snapshot.state === 'idle' ||
            snapshot.state === 'stopped' ||
            snapshot.state === 'completed' ||
            snapshot.state === 'error' ||
            (snapshot.state === 'paused' && isPausedByAgent);

        if (!canAutoActivate) {
            return;
        }

        const delayMs = Math.max(0, settings.activationDelayMs);
        this.pendingTimer = this.setTimeoutFn(() => {
            this.pendingTimer = undefined;
            this.activateAfterDelay();
        }, delayMs);
    }

    private activateAfterDelay(): void {
        if (this.isDisposed || !this.agentCurrentlyWorking || this.userStoppedDuringWindow) {
            return;
        }

        const settings = this.getSettings();
        if (settings.mode === 'manual' || !settings.autoStart) {
            return;
        }

        const snapshot = this.sessionManager.getSnapshot();
        if (snapshot.state === 'paused') {
            this.autoActivatedForWindow = true;
            this.sessionManager.onAgentStateChanged('working');
            return;
        }

        if (
            snapshot.state === 'idle' ||
            snapshot.state === 'stopped' ||
            snapshot.state === 'completed' ||
            snapshot.state === 'error'
        ) {
            this.autoActivatedForWindow = true;
            this.sessionManager.startAutoSession();
        }
    }

    private clearPendingTimer(): void {
        if (this.pendingTimer !== undefined) {
            this.clearTimeoutFn(this.pendingTimer);
            this.pendingTimer = undefined;
        }
    }
}
