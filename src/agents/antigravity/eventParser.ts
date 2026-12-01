import { z } from 'zod';

const ToolCallSummarySchema = z.object({
    id: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
});

const BaseHookSchema = z.object({
    hookEventName: z.enum([
        'SessionStart',
        'PreInvocation',
        'PostInvocation',
        'PreToolUse',
        'PostToolUse',
        'Stop',
    ]),
    conversationId: z.string().min(1),
    cwd: z.string().optional(),
    workspacePaths: z.array(z.string()).optional(),
    timestampMs: z.number().finite().optional(),
});

const SessionStartSchema = BaseHookSchema.extend({
    hookEventName: z.literal('SessionStart'),
});

const InvocationSchema = BaseHookSchema.extend({
    hookEventName: z.enum(['PreInvocation', 'PostInvocation']),
    invocationNum: z.number().int().nonnegative().optional(),
    initialNumSteps: z.number().int().nonnegative().optional(),
});

const ToolUseSchema = BaseHookSchema.extend({
    hookEventName: z.enum(['PreToolUse', 'PostToolUse']),
    stepIdx: z.number().int().nonnegative().optional(),
    toolCall: ToolCallSummarySchema.optional(),
    error: z.string().optional(),
});

const StopSchema = BaseHookSchema.extend({
    hookEventName: z.literal('Stop'),
    executionNum: z.number().int().nonnegative().optional(),
    terminationReason: z.string().optional(),
    error: z.string().optional(),
    fullyIdle: z.boolean().optional(),
    continuationActive: z.boolean().optional(),
});

export const AntigravityHookPayloadSchema = z.discriminatedUnion('hookEventName', [
    SessionStartSchema,
    InvocationSchema,
    ToolUseSchema,
    StopSchema,
]);

export type ParsedAntigravityHookEvent = z.infer<typeof AntigravityHookPayloadSchema>;

export type ParseAntigravityResult =
    | { readonly ok: true; readonly event: ParsedAntigravityHookEvent }
    | { readonly ok: false; readonly error: string };

const MAX_ERROR_DETAIL_LENGTH = 200;

function sanitizeShortText(value: string | undefined): string | undefined {
    if (typeof value !== 'string') {
        return undefined;
    }
    const trimmed = value.trim();
    if (trimmed.length === 0) {
        return undefined;
    }
    return trimmed.slice(0, MAX_ERROR_DETAIL_LENGTH);
}

/**
 * Safely parses and validates an Antigravity hook JSON payload, stripping sensitive fields
 * such as raw user prompts (`lastUserInput`), transcripts, and tool arguments.
 */
export function parseAntigravityHookPayload(raw: unknown): ParseAntigravityResult {
    let candidate: unknown = raw;

    if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed.length === 0) {
            return { ok: false, error: 'Empty hook payload.' };
        }
        try {
            candidate = JSON.parse(trimmed) as unknown;
        } catch {
            return { ok: false, error: 'Malformed JSON hook payload.' };
        }
    }

    const parsed = AntigravityHookPayloadSchema.safeParse(candidate);
    if (!parsed.success) {
        return {
            ok: false,
            error: parsed.error.issues[0]?.message ?? 'Unsupported hook payload.',
        };
    }

    const event = parsed.data;
    if ('error' in event && event.error !== undefined) {
        return {
            ok: true,
            event: {
                ...event,
                error: sanitizeShortText(event.error),
            },
        };
    }

    return { ok: true, event };
}
