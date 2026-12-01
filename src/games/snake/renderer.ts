import { DEFAULT_GRID_HEIGHT, DEFAULT_GRID_WIDTH, MIN_GRID_SIZE } from './engine';
import { GridPoint, SnakeGameState } from './types';

export interface TerminalDimensionsLike {
    readonly columns: number;
    readonly rows: number;
}

export interface SnakeRenderOptions {
    readonly dimensions?: TerminalDimensionsLike;
    readonly clearScreen?: boolean;
}

const ANSI = {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    green: '\x1b[32m',
    brightGreen: '\x1b[92m',
    brightYellow: '\x1b[93m',
    brightRed: '\x1b[91m',
    white: '\x1b[97m',
    gray: '\x1b[90m',
    clearScreen: '\x1b[2J',
    cursorHome: '\x1b[H',
    clearToLineEnd: '\x1b[K',
    clearBelow: '\x1b[J',
    hideCursor: '\x1b[?25l',
} as const;

const CELL_WIDTH = 2;
const BOARD_CHROME_ROWS = 4;
const BOARD_CHROME_COLS = 4;

/**
 * Computes a Snake grid size that fits comfortably inside the current terminal dimensions.
 */
export function computeSnakeGridSize(dimensions?: TerminalDimensionsLike): {
    readonly width: number;
    readonly height: number;
} {
    if (!dimensions) {
        return {
            width: DEFAULT_GRID_WIDTH,
            height: DEFAULT_GRID_HEIGHT,
        };
    }

    const columns = Number.isFinite(dimensions.columns)
        ? Math.floor(dimensions.columns)
        : DEFAULT_GRID_WIDTH * CELL_WIDTH + BOARD_CHROME_COLS;
    const rows = Number.isFinite(dimensions.rows)
        ? Math.floor(dimensions.rows)
        : DEFAULT_GRID_HEIGHT + BOARD_CHROME_ROWS;

    const maxFitWidth = Math.floor((columns - BOARD_CHROME_COLS) / CELL_WIDTH);
    const maxFitHeight = rows - BOARD_CHROME_ROWS;

    return {
        width: Math.max(MIN_GRID_SIZE, Math.min(DEFAULT_GRID_WIDTH, maxFitWidth)),
        height: Math.max(MIN_GRID_SIZE, Math.min(DEFAULT_GRID_HEIGHT, maxFitHeight)),
    };
}

function formatStatusBadge(state: SnakeGameState): string {
    if (state.status === 'running') {
        return `${ANSI.brightGreen}PLAYING${ANSI.reset}`;
    }
    if (state.status === 'paused') {
        return `${ANSI.brightYellow}PAUSED${ANSI.reset}`;
    }
    if (state.status === 'gameOver') {
        return state.won
            ? `${ANSI.brightGreen}${ANSI.bold}YOU WIN!${ANSI.reset}`
            : `${ANSI.brightRed}${ANSI.bold}GAME OVER${ANSI.reset}`;
    }
    return `${ANSI.white}READY${ANSI.reset}`;
}

function formatFooterText(state: SnakeGameState): string {
    if (state.status === 'ready') {
        return 'Enter: Start | Arrows/WASD: Move | Space: Pause | Q/Esc: Exit';
    }
    if (state.status === 'paused') {
        return 'Space: Resume | Enter: Restart | Q/Esc: Exit';
    }
    if (state.status === 'gameOver') {
        return `Final Score: ${state.score} | Enter: Play Again | Q/Esc: Exit`;
    }
    return 'Arrows/WASD: Move | Space: Pause | Q/Esc: Exit';
}

function buildCellLookup(points: readonly GridPoint[]): Set<string> {
    const set = new Set<string>();
    for (const point of points) {
        set.add(`${point.x},${point.y}`);
    }
    return set;
}

/**
 * Renders the current Snake game state as ANSI escape sequences for a Pseudoterminal.
 */
export function renderSnakeFrame(
    state: SnakeGameState,
    options: SnakeRenderOptions = {}
): string {
    const prefix = options.clearScreen
        ? `${ANSI.reset}${ANSI.clearScreen}${ANSI.cursorHome}${ANSI.hideCursor}`
        : `${ANSI.reset}${ANSI.cursorHome}${ANSI.hideCursor}`;

    const requiredWidth = state.width * CELL_WIDTH + 2;
    const requiredHeight = state.height + BOARD_CHROME_ROWS;

    if (
        options.dimensions &&
        (options.dimensions.columns < requiredWidth || options.dimensions.rows < requiredHeight)
    ) {
        const noticeLines = [
            `${ANSI.bold}${ANSI.brightGreen}COBI Snake${ANSI.reset}  Score: ${state.score}  ${formatStatusBadge(state)}${ANSI.clearToLineEnd}`,
            `${ANSI.brightYellow}Terminal too small (${options.dimensions.columns}x${options.dimensions.rows}). Need ${requiredWidth}x${requiredHeight}.${ANSI.reset}${ANSI.clearToLineEnd}`,
            `${ANSI.gray}Resize the terminal panel to continue. Press Q or Esc to exit.${ANSI.reset}${ANSI.clearToLineEnd}`,
        ];
        return `${prefix}${noticeLines.join('\r\n')}${ANSI.clearBelow}`;
    }

    const horizontalBorder = `${ANSI.green}+${'-'.repeat(state.width * CELL_WIDTH)}+${ANSI.reset}`;
    const header = `${ANSI.bold}${ANSI.brightGreen}COBI${ANSI.reset}  ${ANSI.white}Score: ${ANSI.bold}${state.score}${ANSI.reset}  ${ANSI.gray}Speed: ${state.speed.toUpperCase()}${ANSI.reset}  ${formatStatusBadge(state)}`;

    const head = state.snake[0];
    const bodyLookup = buildCellLookup(state.snake.slice(1));

    const lines: string[] = [
        `${header}${ANSI.clearToLineEnd}`,
        `${horizontalBorder}${ANSI.clearToLineEnd}`,
    ];

    for (let y = 0; y < state.height; y += 1) {
        let rowCells = '';
        for (let x = 0; x < state.width; x += 1) {
            if (head && head.x === x && head.y === y) {
                rowCells += `${ANSI.bold}${ANSI.brightGreen}[]${ANSI.reset}`;
            } else if (bodyLookup.has(`${x},${y}`)) {
                rowCells += `${ANSI.green}oo${ANSI.reset}`;
            } else if (state.food && state.food.x === x && state.food.y === y) {
                rowCells += `${ANSI.bold}${ANSI.brightYellow}()${ANSI.reset}`;
            } else {
                rowCells += '  ';
            }
        }
        lines.push(`${ANSI.green}|${ANSI.reset}${rowCells}${ANSI.green}|${ANSI.reset}${ANSI.clearToLineEnd}`);
    }

    lines.push(`${horizontalBorder}${ANSI.clearToLineEnd}`);
    lines.push(`${ANSI.gray}${formatFooterText(state)}${ANSI.reset}${ANSI.clearToLineEnd}`);

    return `${prefix}${lines.join('\r\n')}${ANSI.clearBelow}`;
}
