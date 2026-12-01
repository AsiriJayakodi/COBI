import { AgentLifecycleState } from '../core/gameState';

export type AgentProvider = 'antigravity';

export type NormalizedAgentEventType =
    | 'session-started'
    | 'working'
    | 'invocation-ended'
    | 'tool-started'
    | 'tool-ended'
    | 'completed'
    | 'needs-input'
    | 'error';

export interface NormalizedAgentEvent {
    readonly provider: AgentProvider;
    readonly type: NormalizedAgentEventType;
    readonly lifecycleState: AgentLifecycleState;
    readonly sessionId: string;
    readonly timestampMs: number;
    readonly detail?: string;
}

export interface AgentAdapterDisposable {
    dispose(): void;
}

export interface AgentAdapter {
    readonly provider: AgentProvider;
    onDidEmitEvent(listener: (event: NormalizedAgentEvent) => void): AgentAdapterDisposable;
    dispose(): void;
}
