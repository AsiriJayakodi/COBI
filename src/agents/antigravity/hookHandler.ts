import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AntigravityAdapter } from './adapter';

export const DEFAULT_ANTIGRAVITY_EVENTS_DIR = path.join(os.tmpdir(), 'cobi-terminal-arcade');
export const DEFAULT_ANTIGRAVITY_EVENTS_FILE = path.join(
    DEFAULT_ANTIGRAVITY_EVENTS_DIR,
    'antigravity-events.jsonl'
);

export interface AntigravityHookHandlerOptions {
    readonly eventFilePath?: string;
    readonly pollIntervalMs?: number;
    readonly startFromEnd?: boolean;
}

const DEFAULT_POLL_INTERVAL_MS = 250;

/**
 * Watches the local Antigravity hook event stream file and feeds new lines
 * into the AntigravityAdapter without blocking Antigravity.
 */
export class AntigravityHookHandler {
    private readonly eventFilePath: string;
    private readonly pollIntervalMs: number;
    private readonly startFromEnd: boolean;

    private watcher: fs.FSWatcher | undefined;
    private pollTimer: ReturnType<typeof setInterval> | undefined;
    private readOffset = 0;
    private partialLineBuffer = '';
    private isStarted = false;
    private isDisposed = false;

    public constructor(
        private readonly adapter: AntigravityAdapter,
        options: AntigravityHookHandlerOptions = {}
    ) {
        this.eventFilePath = options.eventFilePath ?? DEFAULT_ANTIGRAVITY_EVENTS_FILE;
        this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
        this.startFromEnd = options.startFromEnd ?? true;
    }

    public start(): void {
        if (this.isDisposed || this.isStarted) {
            return;
        }
        this.isStarted = true;

        this.ensureDirectoryExists();
        if (this.startFromEnd) {
            this.readOffset = this.getExistingFileSize();
        }

        this.startWatching();
    }

    public pollNow(): void {
        if (this.isDisposed) {
            return;
        }

        try {
            if (!fs.existsSync(this.eventFilePath)) {
                return;
            }

            const stats = fs.statSync(this.eventFilePath);
            if (stats.size < this.readOffset) {
                // File was truncated or recreated; reset cursor.
                this.readOffset = 0;
                this.partialLineBuffer = '';
            }

            if (stats.size === this.readOffset) {
                return;
            }

            const bytesToRead = stats.size - this.readOffset;
            const buffer = Buffer.alloc(bytesToRead);
            const fd = fs.openSync(this.eventFilePath, 'r');
            try {
                fs.readSync(fd, buffer, 0, bytesToRead, this.readOffset);
            } finally {
                fs.closeSync(fd);
            }

            this.readOffset = stats.size;
            this.processChunk(buffer.toString('utf8'));
        } catch {
            // Hook ingestion failures must remain non-fatal.
        }
    }

    public processLine(line: string): void {
        if (this.isDisposed) {
            return;
        }

        const trimmed = line.trim();
        if (trimmed.length === 0) {
            return;
        }

        this.adapter.ingestRawPayload(trimmed);
    }

    public getEventFilePath(): string {
        return this.eventFilePath;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.isStarted = false;

        if (this.watcher) {
            try {
                this.watcher.close();
            } catch {
                // Ignore close errors.
            }
            this.watcher = undefined;
        }

        if (this.pollTimer !== undefined) {
            clearInterval(this.pollTimer);
            this.pollTimer = undefined;
        }
    }

    private ensureDirectoryExists(): void {
        try {
            fs.mkdirSync(path.dirname(this.eventFilePath), { recursive: true });
        } catch {
            // Keep initialization non-fatal.
        }
    }

    private getExistingFileSize(): number {
        try {
            if (!fs.existsSync(this.eventFilePath)) {
                return 0;
            }
            return fs.statSync(this.eventFilePath).size;
        } catch {
            return 0;
        }
    }

    private startWatching(): void {
        try {
            const dir = path.dirname(this.eventFilePath);
            const targetName = path.basename(this.eventFilePath);
            this.watcher = fs.watch(dir, (_eventType, filename) => {
                if (!filename || filename === targetName) {
                    this.pollNow();
                }
            });
            this.watcher.on('error', () => {
                // Keep watcher errors non-fatal; polling fallback remains active.
            });
        } catch {
            // Fallback polling handles environments where fs.watch is unavailable.
        }

        if (this.pollIntervalMs > 0) {
            this.pollTimer = setInterval(() => {
                this.pollNow();
            }, this.pollIntervalMs);
        }
    }

    private processChunk(chunk: string): void {
        const combined = this.partialLineBuffer + chunk;
        const lines = combined.split(/\r?\n/);
        this.partialLineBuffer = lines.pop() ?? '';

        for (const line of lines) {
            this.processLine(line);
        }
    }
}
