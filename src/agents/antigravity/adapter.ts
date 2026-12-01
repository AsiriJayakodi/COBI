import {
    AgentAdapter,
    AgentAdapterDisposable,
    NormalizedAgentEvent,
} from '../agentAdapter';
import {
    parseAntigravityHookPayload,
    ParsedAntigravityHookEvent,
} from './eventParser';

interface ConversationCursor {
    lastInvocationNum: number;
    lastInitialNumSteps: number;
    lastStepIdx: number;
    lastExecutionNum: number;
    lastTimestampMs: number;
    isTerminalStopped: boolean;
    readonly seenKeys: Set<string>;
}

const STALE_TIMESTAMP_TOLERANCE_MS = 5000;
const MAX_SEEN_KEYS_PER_CONVERSATION = 200;

/**
 * Normalizes validated Antigravity hook payloads into COBI internal agent events,
 * filtering duplicate, stale, and out-of-order signals.
 */
export class AntigravityAdapter implements AgentAdapter {
    public readonly provider = 'antigravity' as const;

    private readonly listeners = new Set<(event: NormalizedAgentEvent) => void>();
    private readonly conversations = new Map<string, ConversationCursor>();
    private isDisposed = false;

    public onDidEmitEvent(
        listener: (event: NormalizedAgentEvent) => void
    ): AgentAdapterDisposable {
        this.listeners.add(listener);
        return {
            dispose: () => {
                this.listeners.delete(listener);
            },
        };
    }

    /**
     * Validates, deduplicates, and normalizes an incoming raw Antigravity hook payload.
     */
    public ingestRawPayload(raw: unknown): NormalizedAgentEvent | null {
        if (this.isDisposed) {
            return null;
        }

        const parsed = parseAntigravityHookPayload(raw);
        if (!parsed.ok) {
            return null;
        }

        return this.ingestParsedEvent(parsed.event);
    }

    public ingestParsedEvent(event: ParsedAntigravityHookEvent): NormalizedAgentEvent | null {
        if (this.isDisposed) {
            return null;
        }

        const cursor = this.getOrCreateCursor(event.conversationId);
        const timestampMs = event.timestampMs ?? Date.now();

        if (this.isDuplicateOrStale(cursor, event, timestampMs)) {
            return null;
        }

        const normalized = this.normalizeEvent(event, timestampMs);
        this.updateCursor(cursor, event, normalized, timestampMs);

        for (const listener of this.listeners) {
            try {
                listener(normalized);
            } catch {
                // Keep event delivery resilient against listener errors.
            }
        }

        return normalized;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.listeners.clear();
        this.conversations.clear();
    }

    private getOrCreateCursor(conversationId: string): ConversationCursor {
        const existing = this.conversations.get(conversationId);
        if (existing) {
            return existing;
        }

        const created: ConversationCursor = {
            lastInvocationNum: -1,
            lastInitialNumSteps: -1,
            lastStepIdx: -1,
            lastExecutionNum: -1,
            lastTimestampMs: 0,
            isTerminalStopped: false,
            seenKeys: new Set<string>(),
        };
        this.conversations.set(conversationId, created);
        return created;
    }

    private buildDedupKey(event: ParsedAntigravityHookEvent): string {
        switch (event.hookEventName) {
            case 'SessionStart':
                return 'SessionStart';
            case 'PreInvocation':
            case 'PostInvocation':
                return `${event.hookEventName}:${event.invocationNum ?? 'none'}:${event.initialNumSteps ?? 'none'}`;
            case 'PreToolUse':
            case 'PostToolUse':
                return `${event.hookEventName}:${event.stepIdx ?? 'none'}:${event.toolCall?.id ?? 'none'}`;
            case 'Stop':
                return `Stop:${event.executionNum ?? 'none'}:${event.terminationReason ?? 'none'}:${String(event.fullyIdle)}`;
        }
    }

    private isNewTurnStart(
        cursor: ConversationCursor,
        event: ParsedAntigravityHookEvent
    ): boolean {
        if (!cursor.isTerminalStopped) {
            return false;
        }

        if (event.hookEventName === 'SessionStart') {
            return true;
        }

        if (event.hookEventName === 'PreInvocation') {
            if (
                event.initialNumSteps !== undefined &&
                event.initialNumSteps > cursor.lastInitialNumSteps
            ) {
                return true;
            }
            if (event.invocationNum === 0 && event.initialNumSteps === undefined) {
                return true;
            }
        }

        if (
            event.hookEventName === 'PreToolUse' &&
            event.stepIdx !== undefined &&
            event.stepIdx > cursor.lastStepIdx
        ) {
            return true;
        }

        return false;
    }

    private resetTurnCursor(cursor: ConversationCursor): void {
        cursor.lastInvocationNum = -1;
        cursor.lastExecutionNum = -1;
        cursor.isTerminalStopped = false;
        cursor.seenKeys.clear();
    }

    private isDuplicateOrStale(
        cursor: ConversationCursor,
        event: ParsedAntigravityHookEvent,
        timestampMs: number
    ): boolean {
        if (
            event.timestampMs !== undefined &&
            cursor.lastTimestampMs > 0 &&
            event.timestampMs + STALE_TIMESTAMP_TOLERANCE_MS < cursor.lastTimestampMs
        ) {
            return true;
        }

        if (this.isNewTurnStart(cursor, event)) {
            this.resetTurnCursor(cursor);
            return false;
        }

        // Background task wakeups can start a new invocation cycle (invocationNum: 0)
        // with a higher initialNumSteps even after a non-idle Stop (fullyIdle: false).
        if (
            event.hookEventName === 'PreInvocation' &&
            event.initialNumSteps !== undefined &&
            event.initialNumSteps > cursor.lastInitialNumSteps &&
            event.invocationNum === 0
        ) {
            this.resetTurnCursor(cursor);
            return false;
        }

        const key = this.buildDedupKey(event);
        if (cursor.seenKeys.has(key)) {
            return true;
        }

        if (event.hookEventName === 'PostInvocation' || event.hookEventName === 'PreInvocation') {
            if (
                event.invocationNum !== undefined &&
                event.invocationNum < cursor.lastInvocationNum
            ) {
                return true;
            }
            if (
                cursor.isTerminalStopped &&
                event.hookEventName === 'PostInvocation' &&
                (event.invocationNum === undefined || event.invocationNum <= cursor.lastInvocationNum)
            ) {
                return true;
            }
        }

        if (event.hookEventName === 'PreToolUse' || event.hookEventName === 'PostToolUse') {
            if (event.stepIdx !== undefined && event.stepIdx < cursor.lastStepIdx) {
                return true;
            }
            if (
                cursor.isTerminalStopped &&
                event.hookEventName === 'PostToolUse' &&
                (event.stepIdx === undefined || event.stepIdx <= cursor.lastStepIdx)
            ) {
                return true;
            }
        }

        if (
            event.hookEventName === 'Stop' &&
            event.executionNum !== undefined &&
            event.executionNum < cursor.lastExecutionNum
        ) {
            return true;
        }

        void timestampMs;
        return false;
    }

    private updateCursor(
        cursor: ConversationCursor,
        event: ParsedAntigravityHookEvent,
        normalized: NormalizedAgentEvent,
        timestampMs: number
    ): void {
        if (cursor.seenKeys.size >= MAX_SEEN_KEYS_PER_CONVERSATION) {
            cursor.seenKeys.clear();
        }
        cursor.seenKeys.add(this.buildDedupKey(event));

        if (timestampMs > cursor.lastTimestampMs) {
            cursor.lastTimestampMs = timestampMs;
        }

        if (event.hookEventName === 'PreInvocation' || event.hookEventName === 'PostInvocation') {
            if (event.invocationNum !== undefined && event.invocationNum > cursor.lastInvocationNum) {
                cursor.lastInvocationNum = event.invocationNum;
            }
            if (
                event.initialNumSteps !== undefined &&
                event.initialNumSteps > cursor.lastInitialNumSteps
            ) {
                cursor.lastInitialNumSteps = event.initialNumSteps;
            }
        }

        if (event.hookEventName === 'PreToolUse' || event.hookEventName === 'PostToolUse') {
            if (event.stepIdx !== undefined && event.stepIdx > cursor.lastStepIdx) {
                cursor.lastStepIdx = event.stepIdx;
            }
        }

        if (event.hookEventName === 'Stop') {
            if (event.executionNum !== undefined && event.executionNum > cursor.lastExecutionNum) {
                cursor.lastExecutionNum = event.executionNum;
            }
            cursor.isTerminalStopped =
                normalized.lifecycleState === 'completed' ||
                normalized.lifecycleState === 'error';
        } else if (
            normalized.type === 'session-started' ||
            normalized.type === 'working' ||
            normalized.type === 'tool-started'
        ) {
            cursor.isTerminalStopped = false;
        }
    }

    private normalizeEvent(
        event: ParsedAntigravityHookEvent,
        timestampMs: number
    ): NormalizedAgentEvent {
        switch (event.hookEventName) {
            case 'SessionStart':
                return {
                    provider: this.provider,
                    type: 'session-started',
                    lifecycleState: 'working',
                    sessionId: event.conversationId,
                    timestampMs,
                };
            case 'PreInvocation':
                return {
                    provider: this.provider,
                    type: 'working',
                    lifecycleState: 'working',
                    sessionId: event.conversationId,
                    timestampMs,
                };
            case 'PostInvocation':
                return {
                    provider: this.provider,
                    type: 'invocation-ended',
                    lifecycleState: 'working',
                    sessionId: event.conversationId,
                    timestampMs,
                };
            case 'PreToolUse':
                if (event.toolCall?.name === 'ask_question') {
                    return {
                        provider: this.provider,
                        type: 'needs-input',
                        lifecycleState: 'needs-input',
                        sessionId: event.conversationId,
                        timestampMs,
                        detail: event.toolCall.name,
                    };
                }
                return {
                    provider: this.provider,
                    type: 'tool-started',
                    lifecycleState: 'working',
                    sessionId: event.conversationId,
                    timestampMs,
                    detail: event.toolCall?.name,
                };
            case 'PostToolUse':
                return {
                    provider: this.provider,
                    type: 'tool-ended',
                    lifecycleState: 'working',
                    sessionId: event.conversationId,
                    timestampMs,
                    detail: event.error ? 'tool-error' : event.toolCall?.name,
                };
            case 'Stop':
                return this.normalizeStopEvent(event, timestampMs);
        }
    }

    private normalizeStopEvent(
        event: Extract<ParsedAntigravityHookEvent, { hookEventName: 'Stop' }>,
        timestampMs: number
    ): NormalizedAgentEvent {
        if (event.continuationActive === true || event.fullyIdle === false) {
            return {
                provider: this.provider,
                type: 'working',
                lifecycleState: 'working',
                sessionId: event.conversationId,
                timestampMs,
                detail: event.terminationReason,
            };
        }

        if ((event.error && event.error.length > 0) || event.terminationReason === 'ERROR') {
            return {
                provider: this.provider,
                type: 'error',
                lifecycleState: 'error',
                sessionId: event.conversationId,
                timestampMs,
                detail: event.error ?? event.terminationReason ?? 'ERROR',
            };
        }

        return {
            provider: this.provider,
            type: 'completed',
            lifecycleState: 'completed',
            sessionId: event.conversationId,
            timestampMs,
            detail: event.terminationReason,
        };
    }
}
