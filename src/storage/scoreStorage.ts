export interface KeyValueStore {
    get<T>(key: string, defaultValue: T): T;
    update(key: string, value: unknown): Thenable<void> | Promise<void> | void;
}

class InMemoryKeyValueStore implements KeyValueStore {
    private readonly values = new Map<string, unknown>();

    public get<T>(key: string, defaultValue: T): T {
        if (!this.values.has(key)) {
            return defaultValue;
        }
        return this.values.get(key) as T;
    }

    public update(key: string, value: unknown): void {
        this.values.set(key, value);
    }
}

export interface ScoreRecordResult {
    readonly bestScore: number;
    readonly isNewBest: boolean;
}

const BEST_SCORE_KEY_PREFIX = 'cobi.bestScore.';

/**
 * Persists local best scores using VS Code globalState (or an in-memory fallback for tests).
 */
export class ScoreStorage {
    private readonly store: KeyValueStore;

    public constructor(store?: KeyValueStore) {
        this.store = store ?? new InMemoryKeyValueStore();
    }

    public getBestScore(gameId = 'snake'): number {
        const raw = this.store.get<unknown>(`${BEST_SCORE_KEY_PREFIX}${gameId}`, 0);
        if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
            return 0;
        }
        return Math.floor(raw);
    }

    public recordScore(score: number, gameId = 'snake'): ScoreRecordResult {
        const normalizedScore =
            typeof score === 'number' && Number.isFinite(score) && score > 0
                ? Math.floor(score)
                : 0;
        const currentBest = this.getBestScore(gameId);

        if (normalizedScore <= currentBest) {
            return { bestScore: currentBest, isNewBest: false };
        }

        try {
            const result = this.store.update(`${BEST_SCORE_KEY_PREFIX}${gameId}`, normalizedScore);
            if (result && typeof (result as Promise<void>).then === 'function') {
                void Promise.resolve(result).catch(() => {
                    // Keep storage write failures non-fatal.
                });
            }
        } catch {
            // Keep storage write failures non-fatal.
        }

        return { bestScore: normalizedScore, isNewBest: true };
    }
}
