import { parseSnakeInput } from './controls';
import { SnakeEngine } from './engine';
import { computeSnakeGridSize, renderSnakeFrame, TerminalDimensionsLike } from './renderer';
import { GameSpeed, SnakeGameState } from './types';

export interface SnakeTerminalSurface {
    write(output: string): void;
    getDimensions(): TerminalDimensionsLike | undefined;
}

export interface SnakeGameRunnerOptions {
    readonly speed?: GameSpeed;
    readonly bestScore?: number;
    readonly initialLength?: number;
    readonly random?: () => number;
    readonly onStop?: () => void;
    readonly onTogglePause?: () => void;
    readonly onStateChange?: (state: SnakeGameState) => void;
    readonly setIntervalFn?: (callback: () => void, ms: number) => ReturnType<typeof setInterval>;
    readonly clearIntervalFn?: (handle: ReturnType<typeof setInterval>) => void;
}

/**
 * Connects SnakeEngine, keyboard controls, and ANSI rendering to a terminal surface.
 */
export class SnakeGameRunner {
    private readonly speed: GameSpeed;
    private readonly initialLength: number | undefined;
    private readonly random: (() => number) | undefined;
    private readonly onStop: (() => void) | undefined;
    private readonly onTogglePause: (() => void) | undefined;
    private readonly onStateChange: ((state: SnakeGameState) => void) | undefined;
    private readonly setIntervalFn: (
        callback: () => void,
        ms: number
    ) => ReturnType<typeof setInterval>;
    private readonly clearIntervalFn: (handle: ReturnType<typeof setInterval>) => void;

    private engine: SnakeEngine | undefined;
    private tickTimer: ReturnType<typeof setInterval> | undefined;
    private pauseLabel: string | undefined;
    private bestScore: number | undefined;
    private isDisposed = false;

    public constructor(
        private readonly surface: SnakeTerminalSurface,
        options: SnakeGameRunnerOptions = {}
    ) {
        this.speed = options.speed ?? 'normal';
        this.bestScore = options.bestScore;
        this.initialLength = options.initialLength;
        this.random = options.random;
        this.onStop = options.onStop;
        this.onTogglePause = options.onTogglePause;
        this.onStateChange = options.onStateChange;
        this.setIntervalFn = options.setIntervalFn ?? setInterval;
        this.clearIntervalFn = options.clearIntervalFn ?? clearInterval;
    }

    /**
     * Initializes a new Snake game sized to the terminal and starts the loop.
     */
    public start(): void {
        if (this.isDisposed) {
            return;
        }

        if (!this.engine) {
            const gridSize = computeSnakeGridSize(this.surface.getDimensions());
            this.engine = new SnakeEngine({
                width: gridSize.width,
                height: gridSize.height,
                speed: this.speed,
                initialLength: this.initialLength,
                random: this.random,
            });
        }

        const state = this.engine.start();
        this.render(true);
        this.startTickLoop();
        this.emitStateChange(state);
    }

    public pause(pauseLabel?: string): boolean {
        if (this.isDisposed || !this.engine) {
            return false;
        }

        this.pauseLabel = pauseLabel;
        const current = this.engine.getState();
        if (current.status === 'paused') {
            this.render(false);
            return true;
        }
        if (current.status !== 'running') {
            return false;
        }

        this.stopTickLoop();
        const next = this.engine.pause();
        this.render(false);
        this.emitStateChange(next);
        return true;
    }

    public resume(): boolean {
        if (this.isDisposed || !this.engine) {
            return false;
        }

        const current = this.engine.getState();
        if (current.status !== 'paused') {
            return false;
        }

        this.pauseLabel = undefined;
        const next = this.engine.resume();
        this.render(false);
        this.startTickLoop();
        this.emitStateChange(next);
        return true;
    }

    public stop(): void {
        if (this.isDisposed) {
            return;
        }

        this.dispose();

        try {
            this.onStop?.();
        } catch {
            // Keep stop notification non-fatal.
        }
    }

    public handleInput(data: string): void {
        if (this.isDisposed) {
            return;
        }

        const action = parseSnakeInput(data);
        if (!action) {
            return;
        }

        if (action.type === 'stop') {
            this.stop();
            return;
        }

        if (!this.engine) {
            return;
        }

        if (action.type === 'direction') {
            this.engine.setDirection(action.direction);
            return;
        }

        if (action.type === 'togglePause') {
            if (this.onTogglePause) {
                this.onTogglePause();
                return;
            }
            const status = this.engine.getState().status;
            if (status === 'running') {
                this.pause();
            } else if (status === 'paused') {
                this.resume();
            }
            return;
        }

        if (action.type === 'startOrRestart') {
            const status = this.engine.getState().status;
            if (status === 'ready') {
                this.start();
            } else if (status === 'gameOver' || (status === 'paused' && !this.onTogglePause)) {
                this.pauseLabel = undefined;
                const state = this.engine.restart(true);
                this.render(true);
                this.startTickLoop();
                this.emitStateChange(state);
            }
        }
    }

    public renderCurrentScreen(clearScreen = true): void {
        if (this.isDisposed || !this.engine) {
            return;
        }
        this.render(clearScreen);
    }

    public setBestScore(bestScore: number): void {
        this.bestScore = bestScore;
    }

    public getState(): SnakeGameState | undefined {
        return this.engine?.getState();
    }

    public getIsDisposed(): boolean {
        return this.isDisposed;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }

        this.isDisposed = true;
        this.stopTickLoop();
    }

    private onTick(): void {
        if (this.isDisposed || !this.engine) {
            this.stopTickLoop();
            return;
        }

        const result = this.engine.tick();
        if (result.gameOver) {
            this.stopTickLoop();
        }

        this.render(false);
        this.emitStateChange(result.state);
    }

    private render(clearScreen: boolean): void {
        if (this.isDisposed || !this.engine) {
            return;
        }

        const frame = renderSnakeFrame(this.engine.getState(), {
            dimensions: this.surface.getDimensions(),
            clearScreen,
            pauseLabel: this.pauseLabel,
            bestScore: this.bestScore,
        });
        this.surface.write(frame);
    }

    private startTickLoop(): void {
        this.stopTickLoop();
        if (!this.engine || this.isDisposed) {
            return;
        }

        const intervalMs = this.engine.getTickIntervalMs();
        this.tickTimer = this.setIntervalFn(() => {
            this.onTick();
        }, intervalMs);
    }

    private stopTickLoop(): void {
        if (this.tickTimer !== undefined) {
            this.clearIntervalFn(this.tickTimer);
            this.tickTimer = undefined;
        }
    }

    private emitStateChange(state: SnakeGameState): void {
        try {
            this.onStateChange?.(state);
        } catch {
            // Keep state listeners non-fatal.
        }
    }
}
