import * as assert from 'assert';
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { NormalizedAgentEvent } from '../../agents/agentAdapter';
import { AntigravityAdapter } from '../../agents/antigravity/adapter';
import { AntigravityHookHandler } from '../../agents/antigravity/hookHandler';

suite('AntigravityHookHandler & Script Test Suite', () => {
    const tempDirs: string[] = [];

    function createTempEventFile(): string {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobi-hook-test-'));
        tempDirs.push(dir);
        return path.join(dir, 'events.jsonl');
    }

    teardown(() => {
        while (tempDirs.length > 0) {
            const dir = tempDirs.pop();
            if (dir) {
                fs.rmSync(dir, { recursive: true, force: true });
            }
        }
    });

    test('Ingests newly appended lines while skipping stale pre-existing lines', () => {
        const eventFile = createTempEventFile();
        fs.writeFileSync(
            eventFile,
            `${JSON.stringify({ hookEventName: 'SessionStart', conversationId: 'old-conv' })}\n`,
            'utf8'
        );

        const adapter = new AntigravityAdapter();
        const events: NormalizedAgentEvent[] = [];
        adapter.onDidEmitEvent((event) => events.push(event));

        const handler = new AntigravityHookHandler(adapter, {
            eventFilePath: eventFile,
            pollIntervalMs: 0,
            startFromEnd: true,
        });
        handler.start();

        assert.strictEqual(events.length, 0);

        fs.appendFileSync(
            eventFile,
            `${JSON.stringify({ hookEventName: 'PreInvocation', conversationId: 'new-conv', invocationNum: 1 })}\n`,
            'utf8'
        );
        handler.pollNow();

        assert.strictEqual(events.length, 1);
        assert.strictEqual(events[0].sessionId, 'new-conv');
        assert.strictEqual(events[0].type, 'working');

        handler.dispose();
        adapter.dispose();
    });

    test('emit-event.js sanitizes payloads, ignores malformed input, and never blocks Antigravity', () => {
        const eventFile = createTempEventFile();
        const scriptPath = path.resolve(__dirname, '../../../scripts/antigravity/emit-event.js');

        // Valid PostToolUse payload with sensitive prompt/args that must be stripped.
        const validResult = spawnSync(process.execPath, [scriptPath], {
            input: JSON.stringify({
                hookEventName: 'PostToolUse',
                conversationId: 'conv-script-1',
                lastUserInput: 'DO NOT STORE THIS PROMPT',
                stepIdx: 1,
                toolCall: {
                    id: 'call-1',
                    name: 'run_command',
                    args: { CommandLine: 'secret' },
                },
            }),
            env: {
                ...process.env,
                COBI_ANTIGRAVITY_EVENTS_FILE: eventFile,
            },
            encoding: 'utf8',
        });

        assert.strictEqual(validResult.status, 0);
        assert.strictEqual(validResult.stdout.trim(), '{}');

        // PreToolUse returns {"decision":"allow"} defensively so it never blocks tool calls.
        const preToolResult = spawnSync(process.execPath, [scriptPath], {
            input: JSON.stringify({
                hookEventName: 'PreToolUse',
                conversationId: 'conv-script-2',
                stepIdx: 1,
                toolCall: { id: 'call-2', name: 'view_file' },
            }),
            env: {
                ...process.env,
                COBI_ANTIGRAVITY_EVENTS_FILE: eventFile,
            },
            encoding: 'utf8',
        });
        assert.strictEqual(preToolResult.status, 0);
        assert.strictEqual(preToolResult.stdout.trim(), '{"decision":"allow"}');

        // Malformed JSON and empty stdin must still return {} with exit code 0.
        const malformedResult = spawnSync(process.execPath, [scriptPath], {
            input: '{bad json',
            env: {
                ...process.env,
                COBI_ANTIGRAVITY_EVENTS_FILE: eventFile,
            },
            encoding: 'utf8',
        });
        assert.strictEqual(malformedResult.status, 0);
        assert.strictEqual(malformedResult.stdout.trim(), '{}');

        const emptyResult = spawnSync(process.execPath, [scriptPath], {
            input: '',
            env: {
                ...process.env,
                COBI_ANTIGRAVITY_EVENTS_FILE: eventFile,
            },
            encoding: 'utf8',
        });
        assert.strictEqual(emptyResult.status, 0);
        assert.strictEqual(emptyResult.stdout.trim(), '{}');

        // Verify the adapter ingests the file produced by emit-event.js.
        const rawFile = fs.readFileSync(eventFile, 'utf8');
        assert.strictEqual(rawFile.includes('DO NOT STORE THIS PROMPT'), false);
        assert.strictEqual(rawFile.includes('secret'), false);

        const adapter = new AntigravityAdapter();
        const events: NormalizedAgentEvent[] = [];
        adapter.onDidEmitEvent((event) => events.push(event));

        const handler = new AntigravityHookHandler(adapter, {
            eventFilePath: eventFile,
            pollIntervalMs: 0,
            startFromEnd: false,
        });
        handler.start();
        handler.pollNow();

        assert.strictEqual(events.length, 2);
        assert.strictEqual(events[0].sessionId, 'conv-script-1');
        assert.strictEqual(events[0].type, 'tool-ended');
        assert.strictEqual(events[0].detail, 'run_command');
        assert.strictEqual(events[1].sessionId, 'conv-script-2');
        assert.strictEqual(events[1].type, 'tool-started');
        assert.strictEqual(events[1].detail, 'view_file');

        handler.dispose();
        adapter.dispose();
    });
});
