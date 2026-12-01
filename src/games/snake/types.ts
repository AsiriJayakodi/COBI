export type Direction = 'up' | 'down' | 'left' | 'right';

export type GameSpeed = 'slow' | 'normal' | 'fast';

export type SnakeGameStatus = 'ready' | 'running' | 'paused' | 'gameOver';

export interface GridPoint {
    readonly x: number;
    readonly y: number;
}

export interface SnakeEngineConfig {
    readonly width?: number;
    readonly height?: number;
    readonly speed?: GameSpeed;
    readonly initialLength?: number;
    readonly random?: () => number;
}

export interface SnakeGameState {
    readonly width: number;
    readonly height: number;
    readonly snake: readonly GridPoint[];
    readonly direction: Direction;
    readonly nextDirection: Direction;
    readonly food: GridPoint | null;
    readonly score: number;
    readonly speed: GameSpeed;
    readonly tickIntervalMs: number;
    readonly status: SnakeGameStatus;
    readonly won: boolean;
}

export interface SnakeTickResult {
    readonly moved: boolean;
    readonly ateFood: boolean;
    readonly gameOver: boolean;
    readonly won: boolean;
    readonly state: SnakeGameState;
}
