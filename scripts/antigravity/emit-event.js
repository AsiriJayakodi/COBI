'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_EVENTS_FILE = path.join(
    os.tmpdir(),
    'cobi-terminal-arcade',
    'antigravity-events.jsonl'
);

const MAX_EVENT_FILE_BYTES = 512 * 1024;
const STDIN_TIMEOUT_MS = 300;

function sanitizePayload(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }

    if (typeof raw.hookEventName !== 'string' || typeof raw.conversationId !== 'string') {
        return null;
    }

    const sanitized = {
        hookEventName: raw.hookEventName,
        conversationId: raw.conversationId,
        timestampMs: Date.now(),
    };

    if (typeof raw.cwd === 'string') {
        sanitized.cwd = raw.cwd;
    }
    if (Array.isArray(raw.workspacePaths)) {
        sanitized.workspacePaths = raw.workspacePaths.filter((item) => typeof item === 'string');
    }
    if (typeof raw.invocationNum === 'number') {
        sanitized.invocationNum = raw.invocationNum;
    }
    if (typeof raw.initialNumSteps === 'number') {
        sanitized.initialNumSteps = raw.initialNumSteps;
    }
    if (typeof raw.stepIdx === 'number') {
        sanitized.stepIdx = raw.stepIdx;
    }
    if (raw.toolCall && typeof raw.toolCall === 'object' && !Array.isArray(raw.toolCall)) {
        const summary = {};
        if (typeof raw.toolCall.id === 'string') {
            summary.id = raw.toolCall.id;
        }
        if (typeof raw.toolCall.name === 'string') {
            summary.name = raw.toolCall.name;
        }
        sanitized.toolCall = summary;
    }
    if (typeof raw.executionNum === 'number') {
        sanitized.executionNum = raw.executionNum;
    }
    if (typeof raw.terminationReason === 'string') {
        sanitized.terminationReason = raw.terminationReason;
    }
    if (typeof raw.error === 'string' && raw.error.trim().length > 0) {
        sanitized.error = raw.error.trim().slice(0, 200);
    }
    if (typeof raw.fullyIdle === 'boolean') {
        sanitized.fullyIdle = raw.fullyIdle;
    }
    if (typeof raw.continuationActive === 'boolean') {
        sanitized.continuationActive = raw.continuationActive;
    }

    return sanitized;
}

function appendEvent(sanitized, targetFile) {
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });

    try {
        if (fs.existsSync(targetFile) && fs.statSync(targetFile).size > MAX_EVENT_FILE_BYTES) {
            fs.truncateSync(targetFile, 0);
        }
    } catch {
        // Ignore size-check errors.
    }

    fs.appendFileSync(targetFile, `${JSON.stringify(sanitized)}\n`, 'utf8');
}

function finish(hookEventName) {
    if (hookEventName === 'PreToolUse') {
        process.stdout.write('{"decision":"allow"}\n');
    } else {
        process.stdout.write('{}\n');
    }
    process.exit(0);
}

let input = '';
let finished = false;

const safetyTimer = setTimeout(() => {
    if (!finished) {
        finished = true;
        finish(undefined);
    }
}, STDIN_TIMEOUT_MS);

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
    input += chunk;
});
process.stdin.on('end', () => {
    if (finished) {
        return;
    }
    finished = true;
    clearTimeout(safetyTimer);

    let hookEventName;
    try {
        const trimmed = input.trim();
        if (trimmed.length > 0) {
            const parsed = JSON.parse(trimmed);
            const sanitized = sanitizePayload(parsed);
            if (sanitized) {
                hookEventName = sanitized.hookEventName;
                const targetFile = process.env.COBI_ANTIGRAVITY_EVENTS_FILE || DEFAULT_EVENTS_FILE;
                appendEvent(sanitized, targetFile);
            }
        }
    } catch {
        // Never disrupt Antigravity on malformed input or I/O errors.
    }

    finish(hookEventName);
});
process.stdin.on('error', () => {
    if (!finished) {
        finished = true;
        clearTimeout(safetyTimer);
        finish(undefined);
    }
});
