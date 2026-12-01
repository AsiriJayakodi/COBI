import {
    Direction,
    GameSpeed,
    GridPoint,
    SnakeEngineConfig,
    SnakeGameState,
    SnakeGameStatus,
    SnakeTickResult,
} from './types';

export const DEFAULT_GRID_WIDTH = 30;
export const DEFAULT_GRID_HEIGHT = 18;
export const DEFAULT_INITIAL_LENGTH = 3;
export const MIN_GRID_SIZE = 5;
export const MIN_INITIAL_LENGTH = 2;

export const SPEED_INTERVALS_MS: Readonly<Record<GameSpeed, number>> = {
    slow: 280,
    normal: 190,
    fast: 120,
};

const OPPOSITE_DIRECTION: Readonly<Record<Direction, Direction>> = {
    up: 'down',
    down: 'up',
    left: 'right',
    right: 'left',
};

const DIRECTION_DELTA: Readonly<Record<Direction, GridPoint>> = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
};

function pointsEqual(a: GridPoint, b: GridPoint): boolean {
    return a.x === b.x && a.y === b.y;
}

function clampUnitRandom(value: number): number {
    if (!Number.isFinite(value) || value < 0) {
        return 0;
    }
    if (value >= 1) {
        return 0.999999999999;
    }
    return value;
}

/**
 * Pure TypeScript Snake game engine independent of VS Code and terminal rendering.
 */
export class SnakeEngine {
    private readonly width: number;
    private readonly height: number;
    private readonly initialLength: number;
    private readonly random: () => number;

    private snake: GridPoint[] = [];
    private direction: Direction = 'right';
    private directionQueue: Direction[] = [];
    private food: GridPoint | null = null;
    private score = 0;
    private speed: GameSpeed;
    private status: SnakeGameStatus = 'ready';
    private won = false;

    public constructor(config: SnakeEngineConfig = {}) {
        const width = config.width ?? DEFAULT_GRID_WIDTH;
        const height = config.height ?? DEFAULT_GRID_HEIGHT;
        const initialLength = config.initialLength ?? DEFAULT_INITIAL_LENGTH;

        if (!Number.isInteger(width) || width < MIN_GRID_SIZE) {
            throw new Error(`Grid width must be an integer >= ${MIN_GRID_SIZE}.`);
        }
        if (!Number.isInteger(height) || height < MIN_GRID_SIZE) {
            throw new Error(`Grid height must be an integer >= ${MIN_GRID_SIZE}.`);
        }
        if (!Number.isInteger(initialLength) || initialLength < MIN_INITIAL_LENGTH || initialLength >= width) {
            throw new Error(
                `Initial snake length must be an integer between ${MIN_INITIAL_LENGTH} and ${width - 1}.`
            );
        }

        this.width = width;
        this.height = height;
        this.initialLength = initialLength;
        this.speed = config.speed ?? 'normal';
        this.random = config.random ?? Math.random;

        this.resetState('ready');
    }

    public start(): SnakeGameState {
        if (this.status === 'ready') {
            this.status = 'running';
        }
        return this.getState();
    }

    public pause(): SnakeGameState {
        if (this.status === 'running') {
            this.status = 'paused';
        }
        return this.getState();
    }

    public resume(): SnakeGameState {
        if (this.status === 'paused') {
            this.status = 'running';
        }
        return this.getState();
    }

    public restart(autoStart = true): SnakeGameState {
        this.resetState(autoStart ? 'running' : 'ready');
        return this.getState();
    }

    public setSpeed(speed: GameSpeed): void {
        this.speed = speed;
    }

    public getTickIntervalMs(): number {
        return SPEED_INTERVALS_MS[this.speed];
    }

    /**
     * Queues a direction change when running, rejecting same-direction and 180-degree reversals.
     */
    public setDirection(nextDirection: Direction): boolean {
        if (this.status !== 'running' || this.directionQueue.length >= 2) {
            return false;
        }

        const referenceDirection =
            this.directionQueue.length > 0
                ? this.directionQueue[this.directionQueue.length - 1]
                : this.direction;

        if (
            nextDirection === referenceDirection ||
            OPPOSITE_DIRECTION[referenceDirection] === nextDirection
        ) {
            return false;
        }

        this.directionQueue.push(nextDirection);
        return true;
    }

    /**
     * Advances the simulation by one step when running.
     */
    public tick(): SnakeTickResult {
        if (this.status !== 'running') {
            return {
                moved: false,
                ateFood: false,
                gameOver: this.status === 'gameOver',
                won: this.won,
                state: this.getState(),
            };
        }

        const queuedDirection = this.directionQueue.shift();
        if (queuedDirection !== undefined) {
            this.direction = queuedDirection;
        }

        const delta = DIRECTION_DELTA[this.direction];
        const currentHead = this.snake[0];
        const nextHead: GridPoint = {
            x: currentHead.x + delta.x,
            y: currentHead.y + delta.y,
        };

        if (this.isOutOfBounds(nextHead)) {
            this.status = 'gameOver';
            return {
                moved: false,
                ateFood: false,
                gameOver: true,
                won: false,
                state: this.getState(),
            };
        }

        const ateFood = this.food !== null && pointsEqual(nextHead, this.food);
        const collisionBody = ateFood ? this.snake : this.snake.slice(0, -1);

        if (collisionBody.some((segment) => pointsEqual(segment, nextHead))) {
            this.status = 'gameOver';
            return {
                moved: false,
                ateFood: false,
                gameOver: true,
                won: false,
                state: this.getState(),
            };
        }

        this.snake.unshift(nextHead);
        if (!ateFood) {
            this.snake.pop();
        } else {
            this.score += 1;
            this.food = this.spawnFood();
            if (this.food === null) {
                this.won = true;
                this.status = 'gameOver';
            }
        }

        return {
            moved: true,
            ateFood,
            gameOver: this.status === 'gameOver',
            won: this.won,
            state: this.getState(),
        };
    }

    public getState(): SnakeGameState {
        return {
            width: this.width,
            height: this.height,
            snake: this.snake.map((segment) => ({ x: segment.x, y: segment.y })),
            direction: this.direction,
            nextDirection:
                this.directionQueue.length > 0 ? this.directionQueue[0] : this.direction,
            food: this.food ? { x: this.food.x, y: this.food.y } : null,
            score: this.score,
            speed: this.speed,
            tickIntervalMs: SPEED_INTERVALS_MS[this.speed],
            status: this.status,
            won: this.won,
        };
    }

    private resetState(targetStatus: SnakeGameStatus): void {
        const startY = Math.floor(this.height / 2);
        const headX = Math.min(
            this.width - 2,
            Math.max(this.initialLength - 1, Math.floor(this.width / 2))
        );

        const initialSnake: GridPoint[] = [];
        for (let offset = 0; offset < this.initialLength; offset += 1) {
            initialSnake.push({ x: headX - offset, y: startY });
        }

        this.snake = initialSnake;
        this.direction = 'right';
        this.directionQueue = [];
        this.score = 0;
        this.won = false;
        this.status = targetStatus;
        this.food = this.spawnFood();
    }

    private isOutOfBounds(point: GridPoint): boolean {
        return point.x < 0 || point.x >= this.width || point.y < 0 || point.y >= this.height;
    }

    private spawnFood(): GridPoint | null {
        const freeCells: GridPoint[] = [];

        for (let y = 0; y < this.height; y += 1) {
            for (let x = 0; x < this.width; x += 1) {
                const candidate = { x, y };
                if (!this.snake.some((segment) => pointsEqual(segment, candidate))) {
                    freeCells.push(candidate);
                }
            }
        }

        if (freeCells.length === 0) {
            return null;
        }

        const index = Math.floor(clampUnitRandom(this.random()) * freeCells.length);
        return freeCells[index];
    }
}
