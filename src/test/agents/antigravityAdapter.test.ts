import * as assert from 'assert';
import { NormalizedAgentEvent } from '../../agents/agentAdapter';
import { AntigravityAdapter } from '../../agents/antigravity/adapter';
import { parseAntigravityHookPayload } from '../../agents/antigravity/eventParser';

suite('AntigravityAdapter Test Suite', () => {
    test('Rejects malformed and unsupported payloads safely and strips sensitive fields', () => {
        assert.strictEqual(parseAntigravityHookPayload('').ok, false);
        assert.strictEqual(parseAntigravityHookPayload('{invalid json').ok, false);
        assert.strictEqual(parseAntigravityHookPayload(null).ok, false);
        assert.strictEqual(
            parseAntigravityHookPayload({
                hookEventName: 'UnknownEvent',
                conversationId: 'conv-1',
            }).ok,
            false
        );
        assert.strictEqual(
            parseAntigravityHookPayload({
                hookEventName: 'SessionStart',
                conversationId: '',
            }).ok,
            false
        );

        const parsed = parseAntigravityHookPayload({
            hookEventName: 'PreToolUse',
            conversationId: 'conv-1',
            lastUserInput: 'SECRET PROMPT SHOULD BE STRIPPED',
            transcriptPath: '/secret/transcript.jsonl',
            stepIdx: 2,
            toolCall: {
                id: 'tool-1',
                name: 'run_command',
                args: { CommandLine: 'echo secret' },
            },
        });

        assert.strictEqual(parsed.ok, true);
        if (parsed.ok) {
            const serialized = JSON.stringify(parsed.event);
            assert.strictEqual(serialized.includes('SECRET PROMPT'), false);
            assert.strictEqual(serialized.includes('transcript.jsonl'), false);
            assert.strictEqual(serialized.includes('echo secret'), false);
        }
    });

    test('Normalizes lifecycle events and does not treat PostInvocation alone as completion', () => {
        const emitted: NormalizedAgentEvent[] = [];
        const adapter = new AntigravityAdapter();
        const sub = adapter.onDidEmitEvent((event) => emitted.push(event));

        const startEvent = adapter.ingestRawPayload({
            hookEventName: 'SessionStart',
            conversationId: 'conv-1',
            timestampMs: 1000,
        });
        assert.strictEqual(startEvent?.type, 'session-started');
        assert.strictEqual(startEvent?.lifecycleState, 'working');

        const preInv = adapter.ingestRawPayload({
            hookEventName: 'PreInvocation',
            conversationId: 'conv-1',
            invocationNum: 1,
            timestampMs: 1100,
        });
        assert.strictEqual(preInv?.type, 'working');
        assert.strictEqual(preInv?.lifecycleState, 'working');

        const preTool = adapter.ingestRawPayload({
            hookEventName: 'PreToolUse',
            conversationId: 'conv-1',
            stepIdx: 1,
            toolCall: { id: 't1', name: 'run_command' },
            timestampMs: 1200,
        });
        assert.strictEqual(preTool?.type, 'tool-started');
        assert.strictEqual(preTool?.detail, 'run_command');

        const postTool = adapter.ingestRawPayload({
            hookEventName: 'PostToolUse',
            conversationId: 'conv-1',
            stepIdx: 1,
            toolCall: { id: 't1', name: 'run_command' },
            timestampMs: 1300,
        });
        assert.strictEqual(postTool?.type, 'tool-ended');
        assert.strictEqual(postTool?.lifecycleState, 'working');

        const postInv = adapter.ingestRawPayload({
            hookEventName: 'PostInvocation',
            conversationId: 'conv-1',
            invocationNum: 1,
            timestampMs: 1400,
        });
        assert.strictEqual(postInv?.type, 'invocation-ended');
        assert.strictEqual(postInv?.lifecycleState, 'working');

        assert.strictEqual(emitted.length, 5);

        sub.dispose();
        adapter.dispose();
    });

    test('Distinguishes active Stop continuation, completion, and errors', () => {
        const adapter = new AntigravityAdapter();

        const continuing = adapter.ingestRawPayload({
            hookEventName: 'Stop',
            conversationId: 'conv-2',
            executionNum: 1,
            fullyIdle: false,
            continuationActive: true,
            terminationReason: 'NO_TOOL_CALL',
            timestampMs: 2000,
        });
        assert.strictEqual(continuing?.type, 'working');
        assert.strictEqual(continuing?.lifecycleState, 'working');

        const completed = adapter.ingestRawPayload({
            hookEventName: 'Stop',
            conversationId: 'conv-2',
            executionNum: 2,
            fullyIdle: true,
            continuationActive: false,
            terminationReason: 'NO_TOOL_CALL',
            timestampMs: 3000,
        });
        assert.strictEqual(completed?.type, 'completed');
        assert.strictEqual(completed?.lifecycleState, 'completed');
        assert.strictEqual(completed?.detail, 'NO_TOOL_CALL');

        const errored = adapter.ingestRawPayload({
            hookEventName: 'Stop',
            conversationId: 'conv-3',
            executionNum: 1,
            fullyIdle: true,
            terminationReason: 'ERROR',
            error: 'Model request failed',
            timestampMs: 4000,
        });
        assert.strictEqual(errored?.type, 'error');
        assert.strictEqual(errored?.lifecycleState, 'error');
        assert.strictEqual(errored?.detail, 'Model request failed');

        adapter.dispose();
    });

    test('Suppresses duplicate, stale, and out-of-order events safely', () => {
        const adapter = new AntigravityAdapter();

        // Initial invocation and stop.
        assert.ok(
            adapter.ingestRawPayload({
                hookEventName: 'PreInvocation',
                conversationId: 'conv-4',
                invocationNum: 2,
                timestampMs: 10000,
            })
        );

        // Exact duplicate must be ignored.
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'PreInvocation',
                conversationId: 'conv-4',
                invocationNum: 2,
                timestampMs: 10050,
            }),
            null
        );

        // Out-of-order lower invocationNum must be ignored.
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'PostInvocation',
                conversationId: 'conv-4',
                invocationNum: 1,
                timestampMs: 10100,
            }),
            null
        );

        // Delayed event much older than latest timestamp must be ignored.
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'PreToolUse',
                conversationId: 'conv-4',
                stepIdx: 5,
                toolCall: { id: 't5', name: 'view_file' },
                timestampMs: 1000,
            }),
            null
        );

        // Completion Stop locks out late PostInvocation from same turn.
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'Stop',
                conversationId: 'conv-4',
                executionNum: 1,
                fullyIdle: true,
                terminationReason: 'NO_TOOL_CALL',
                timestampMs: 11000,
            })?.lifecycleState,
            'completed'
        );

        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'PostInvocation',
                conversationId: 'conv-4',
                invocationNum: 2,
                timestampMs: 11100,
            }),
            null
        );

        // New SessionStart after completion reopens activity.
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'SessionStart',
                conversationId: 'conv-4',
                timestampMs: 12000,
            })?.type,
            'session-started'
        );

        adapter.dispose();
    });

    test('Handles consecutive turns in the same conversation where invocationNum and executionNum reset to 0', () => {
        const adapter = new AntigravityAdapter();

        // Turn 1
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'PreInvocation',
                conversationId: 'conv-multi',
                invocationNum: 0,
                initialNumSteps: 10,
                timestampMs: 1000,
            })?.lifecycleState,
            'working'
        );
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'Stop',
                conversationId: 'conv-multi',
                executionNum: 0,
                terminationReason: 'NO_TOOL_CALL',
                fullyIdle: true,
                continuationActive: false,
                timestampMs: 2000,
            })?.lifecycleState,
            'completed'
        );

        // Turn 2 in same conversation starts again at invocationNum 0 with higher initialNumSteps.
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'PreInvocation',
                conversationId: 'conv-multi',
                invocationNum: 0,
                initialNumSteps: 12,
                timestampMs: 5000,
            })?.lifecycleState,
            'working'
        );
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'Stop',
                conversationId: 'conv-multi',
                executionNum: 0,
                terminationReason: 'NO_TOOL_CALL',
                fullyIdle: true,
                continuationActive: false,
                timestampMs: 6000,
            })?.lifecycleState,
            'completed'
        );

        adapter.dispose();
    });

    test('Maps ask_question PreToolUse to needs-input and handles post-background invocation cycles', () => {
        const adapter = new AntigravityAdapter();

        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'PreInvocation',
                conversationId: 'conv-bg',
                invocationNum: 1,
                initialNumSteps: 100,
                timestampMs: 1000,
            })?.lifecycleState,
            'working'
        );

        // Non-idle Stop (background command still running).
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'Stop',
                conversationId: 'conv-bg',
                executionNum: 0,
                terminationReason: 'NO_TOOL_CALL',
                fullyIdle: false,
                continuationActive: false,
                timestampMs: 2000,
            })?.lifecycleState,
            'working'
        );

        // Next invocation cycle restarts at invocationNum: 0 with higher initialNumSteps.
        assert.strictEqual(
            adapter.ingestRawPayload({
                hookEventName: 'PreInvocation',
                conversationId: 'conv-bg',
                invocationNum: 0,
                initialNumSteps: 102,
                timestampMs: 3000,
            })?.lifecycleState,
            'working'
        );

        // ask_question tool triggers needs-input pause signal.
        const questionEvent = adapter.ingestRawPayload({
            hookEventName: 'PreToolUse',
            conversationId: 'conv-bg',
            stepIdx: 103,
            toolCall: { id: 'q-1', name: 'ask_question' },
            timestampMs: 3500,
        });
        assert.strictEqual(questionEvent?.type, 'needs-input');
        assert.strictEqual(questionEvent?.lifecycleState, 'needs-input');

        adapter.dispose();
    });
});
