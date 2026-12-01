import { PauseReason } from './gameState';

const PAUSE_PRIORITY: readonly PauseReason[] = [
    'shutdown',
    'agent-error',
    'agent-needs-input',
    'agent-finished',
    'manual',
    'terminal-switch',
];

/**
 * Tracks independent pause reasons so clearing one reason never clears another.
 */
export class PauseManager {
    private readonly reasons = new Set<PauseReason>();

    public addReason(reason: PauseReason): boolean {
        if (this.reasons.has(reason)) {
            return false;
        }
        this.reasons.add(reason);
        return true;
    }

    public removeReason(reason: PauseReason): boolean {
        return this.reasons.delete(reason);
    }

    public hasReason(reason: PauseReason): boolean {
        return this.reasons.has(reason);
    }

    public hasAnyReason(): boolean {
        return this.reasons.size > 0;
    }

    public getReasons(): PauseReason[] {
        return Array.from(this.reasons);
    }

    public getPrimaryReason(): PauseReason | undefined {
        for (const reason of PAUSE_PRIORITY) {
            if (this.reasons.has(reason)) {
                return reason;
            }
        }
        return undefined;
    }

    public clearAll(): void {
        this.reasons.clear();
    }
}
