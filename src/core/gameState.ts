export type CobiMode = 'both' | 'automatic' | 'manual';

export type SessionState =
    | 'idle'
    | 'starting'
    | 'playing'
    | 'paused'
    | 'completed'
    | 'stopped'
    | 'error';

export type PauseReason =
    | 'terminal-switch'
    | 'agent-finished'
    | 'agent-needs-input'
    | 'agent-error'
    | 'manual'
    | 'shutdown';

export type AgentLifecycleState =
    | 'unknown'
    | 'working'
    | 'completed'
    | 'needs-input'
    | 'error';

export interface SessionSnapshot {
    readonly state: SessionState;
    readonly pauseReasons: readonly PauseReason[];
    readonly terminalActive: boolean;
    readonly agentState: AgentLifecycleState;
    readonly agentPermitsGameplay: boolean;
    readonly lastError: string | undefined;
}

/**
 * Returns a concise human-readable label for the highest-priority active pause reason.
 */
export function formatPauseReason(reason: PauseReason): string {
    switch (reason) {
        case 'manual':
            return 'Game paused manually';
        case 'terminal-switch':
            return 'Paused (switched terminal)';
        case 'agent-finished':
            return 'Antigravity response is ready!';
        case 'agent-needs-input':
            return 'Antigravity needs your input!';
        case 'agent-error':
            return 'Antigravity encountered an error';
        case 'shutdown':
            return 'Paused (shutting down)';
    }
}
