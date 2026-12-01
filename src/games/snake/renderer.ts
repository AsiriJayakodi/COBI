import { DEFAULT_GRID_HEIGHT, DEFAULT_GRID_WIDTH, MIN_GRID_SIZE } from './engine';
import { GridPoint, SnakeGameState } from './types';

export interface TerminalDimensionsLike {
    readonly columns: number;
    readonly rows: number;
}

export interface SnakeRenderOptions {
    readonly dimensions?: TerminalDimensionsLike;
    readonly clearScreen?: boolean;
    readonly pauseLabel?: string;
    readonly bestScore?: number;
}

interface RgbColor {
    readonly r: number;
    readonly g: number;
    readonly b: number;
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
    enterAltScreen: '\x1b[?1049h',
    clearScrollback: '\x1b[3J',
    cursorHome: '\x1b[H',
    clearToLineEnd: '\x1b[K',
    clearBelow: '\x1b[J',
    hideCursor: '\x1b[?25l',
} as const;

const HEAD_COLOR = '\x1b[1m\x1b[38;2;185;255;70m';
const FOOD_COLOR = '\x1b[1m\x1b[38;2;158;255;76m';

const BODY_START_RGB: RgbColor = { r: 74, g: 222, b: 128 };
const BODY_MID_RGB: RgbColor = { r: 34, g: 211, b: 238 };
const BODY_TAIL_RGB: RgbColor = { r: 67, g: 56, b: 202 };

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

function lerpChannel(start: number, end: number, t: number): number {
    return Math.round(start + (end - start) * t);
}

function interpolateColor(start: RgbColor, end: RgbColor, t: number): string {
    const r = lerpChannel(start.r, end.r, t);
    const g = lerpChannel(start.g, end.g, t);
    const b = lerpChannel(start.b, end.b, t);
    return `\x1b[38;2;${r};${g};${b}m`;
}

function getBodySegmentColor(bodyIndex: number, totalBodySegments: number): string {
    if (totalBodySegments <= 1) {
        return interpolateColor(BODY_START_RGB, BODY_MID_RGB, 0);
    }

    const progress = bodyIndex / (totalBodySegments - 1);
    if (progress <= 0.5) {
        return interpolateColor(BODY_START_RGB, BODY_MID_RGB, progress * 2);
    }
    return interpolateColor(BODY_MID_RGB, BODY_TAIL_RGB, (progress - 0.5) * 2);
}

function formatStatusBadge(state: SnakeGameState): string {
    if (state.status === 'running') {
        return `${ANSI.brightGreen}▶ PLAYING${ANSI.reset}`;
    }
    if (state.status === 'paused') {
        return `${ANSI.brightYellow}⏸ PAUSED${ANSI.reset}`;
    }
    if (state.status === 'gameOver') {
        return state.won
            ? `${ANSI.brightGreen}${ANSI.bold}🏆 YOU WIN!${ANSI.reset}`
            : `${ANSI.brightRed}${ANSI.bold}💀 GAME OVER${ANSI.reset}`;
    }
    return `${ANSI.white}🎮 READY${ANSI.reset}`;
}

function formatFooterText(state: SnakeGameState, pauseLabel?: string): string {
    if (state.status === 'ready') {
        return 'Enter: Start | Arrows/WASD: Move | Space: Pause | Q/Esc: Exit';
    }
    if (state.status === 'paused') {
        const prefix = pauseLabel ? `${pauseLabel} | ` : '';
        return `${prefix}Space: Resume | Enter: Restart | Q/Esc: Exit`;
    }
    if (state.status === 'gameOver') {
        return `Final Score: ${state.score} | Enter: Play Again | Q/Esc: Exit`;
    }
    return 'Arrows/WASD: Move | Space: Pause | Q/Esc: Exit';
}

function clipText(text: string, maxLength?: number): string {
    if (maxLength === undefined || maxLength <= 0 || text.length <= maxLength) {
        return text;
    }
    return text.slice(0, maxLength);
}

function centerAscii(text: string, width: number): string {
    const clipped = text.length > width ? text.slice(0, width) : text;
    const leftPad = Math.floor((width - clipped.length) / 2);
    const rightPad = width - clipped.length - leftPad;
    return `${' '.repeat(leftPad)}${clipped}${' '.repeat(rightPad)}`;
}

function buildPauseOverlayLines(
    boardInnerCols: number,
    boardHeight: number,
    pauseLabel: string
): Map<number, string> {
    const overlay = new Map<number, string>();
    if (boardInnerCols < 26 || boardHeight < 5) {
        return overlay;
    }

    const subtitle = 'Space: Resume  |  Q: Exit';
    const maxInner = boardInnerCols - 4;
    const title = clipText(pauseLabel, maxInner);
    const sub = clipText(subtitle, maxInner);
    const boxInnerWidth = Math.min(maxInner, Math.max(title.length + 4, sub.length + 4, 22));
    const totalBoxCols = boxInnerWidth + 2;
    const leftMargin = ' '.repeat(Math.floor((boardInnerCols - totalBoxCols) / 2));
    const rightMargin = ' '.repeat(boardInnerCols - totalBoxCols - leftMargin.length);

    const isError = pauseLabel.toLowerCase().includes('error');
    const accent = isError ? ANSI.brightRed : ANSI.brightYellow;

    const topRow = `${leftMargin}${accent}┌${'─'.repeat(boxInnerWidth)}┐${ANSI.reset}${rightMargin}`;
    const titleRow = `${leftMargin}${accent}│${ANSI.bold}${ANSI.white}${centerAscii(title, boxInnerWidth)}${ANSI.reset}${accent}│${ANSI.reset}${rightMargin}`;
    const subRow = `${leftMargin}${accent}│${ANSI.gray}${centerAscii(sub, boxInnerWidth)}${ANSI.reset}${accent}│${ANSI.reset}${rightMargin}`;
    const bottomRow = `${leftMargin}${accent}└${'─'.repeat(boxInnerWidth)}┘${ANSI.reset}${rightMargin}`;

    if (boardHeight >= 6) {
        const startY = Math.floor((boardHeight - 4) / 2);
        overlay.set(startY, topRow);
        overlay.set(startY + 1, titleRow);
        overlay.set(startY + 2, subRow);
        overlay.set(startY + 3, bottomRow);
    } else {
        const startY = Math.floor((boardHeight - 3) / 2);
        overlay.set(startY, topRow);
        overlay.set(startY + 1, titleRow);
        overlay.set(startY + 2, bottomRow);
    }

    return overlay;
}

function buildBodyIndexLookup(points: readonly GridPoint[]): Map<string, number> {
    const map = new Map<string, number>();
    for (let index = 0; index < points.length; index += 1) {
        const point = points[index];
        map.set(`${point.x},${point.y}`, index);
    }
    return map;
}

/**
 * Renders the current Snake game state as ANSI escape sequences for a Pseudoterminal.
 */
export function renderSnakeFrame(
    state: SnakeGameState,
    options: SnakeRenderOptions = {}
): string {
    const prefix = options.clearScreen
        ? `${ANSI.reset}${ANSI.enterAltScreen}${ANSI.clearScrollback}${ANSI.cursorHome}${ANSI.hideCursor}`
        : `${ANSI.reset}${ANSI.cursorHome}${ANSI.hideCursor}`;

    const requiredWidth = state.width * CELL_WIDTH + 2;
    const requiredHeight = state.height + BOARD_CHROME_ROWS;

    if (
        options.dimensions &&
        (options.dimensions.columns < requiredWidth || options.dimensions.rows < requiredHeight)
    ) {
        const noticeLines = [
            `${ANSI.bold}${ANSI.brightGreen}🐍 COBI Snake${ANSI.reset}  Score: ${state.score}  ${formatStatusBadge(state)}${ANSI.clearToLineEnd}`,
            `${ANSI.brightYellow}Terminal too small (${options.dimensions.columns}x${options.dimensions.rows}). Need ${requiredWidth}x${requiredHeight}.${ANSI.reset}${ANSI.clearToLineEnd}`,
            `${ANSI.gray}Resize the terminal panel to continue. Press Q or Esc to exit.${ANSI.reset}${ANSI.clearToLineEnd}`,
        ];
        return `${prefix}${noticeLines.join('\r\n')}${ANSI.clearBelow}`;
    }

    const topBorder = `${ANSI.green}┌${'─'.repeat(state.width * CELL_WIDTH)}┐${ANSI.reset}`;
    const bottomBorder = `${ANSI.green}└${'─'.repeat(state.width * CELL_WIDTH)}┘${ANSI.reset}`;
    const bestPart =
        options.bestScore !== undefined
            ? `  ${ANSI.brightYellow}🏆 Best: ${ANSI.bold}${Math.max(options.bestScore, state.score)}${ANSI.reset}`
            : '';
    const header = `${ANSI.bold}${ANSI.brightGreen}🐍 COBI${ANSI.reset}  ${ANSI.white}▲ Score: ${ANSI.bold}${state.score}${ANSI.reset}${bestPart}  ${ANSI.gray}Speed: ${state.speed.toUpperCase()}${ANSI.reset}  ${formatStatusBadge(state)}`;

    const head = state.snake[0];
    const bodySegments = state.snake.slice(1);
    const bodyLookup = buildBodyIndexLookup(bodySegments);
    const pauseOverlay =
        state.status === 'paused' && options.pauseLabel
            ? buildPauseOverlayLines(state.width * CELL_WIDTH, state.height, options.pauseLabel)
            : new Map<number, string>();

    const lines: string[] = [
        `${header}${ANSI.clearToLineEnd}`,
        `${topBorder}${ANSI.clearToLineEnd}`,
    ];

    for (let y = 0; y < state.height; y += 1) {
        const overlayRow = pauseOverlay.get(y);
        if (overlayRow !== undefined) {
            lines.push(
                `${ANSI.green}│${ANSI.reset}${overlayRow}${ANSI.green}│${ANSI.reset}${ANSI.clearToLineEnd}`
            );
            continue;
        }

        let rowCells = '';
        for (let x = 0; x < state.width; x += 1) {
            const bodyIndex = bodyLookup.get(`${x},${y}`);
            if (head && head.x === x && head.y === y) {
                rowCells += `${HEAD_COLOR}■ ${ANSI.reset}`;
            } else if (bodyIndex !== undefined) {
                const color = getBodySegmentColor(bodyIndex, bodySegments.length);
                rowCells += `${color}■ ${ANSI.reset}`;
            } else if (state.food && state.food.x === x && state.food.y === y) {
                rowCells += `${FOOD_COLOR}▲ ${ANSI.reset}`;
            } else {
                rowCells += '  ';
            }
        }
        lines.push(`${ANSI.green}│${ANSI.reset}${rowCells}${ANSI.green}│${ANSI.reset}${ANSI.clearToLineEnd}`);
    }

    const maxTextWidth = options.dimensions
        ? Math.max(20, options.dimensions.columns - 1)
        : undefined;
    const footerText = clipText(formatFooterText(state, options.pauseLabel), maxTextWidth);
    const footerColor = state.status === 'paused' && options.pauseLabel ? ANSI.brightYellow : ANSI.gray;

    lines.push(`${bottomBorder}${ANSI.clearToLineEnd}`);
    lines.push(`${footerColor}${footerText}${ANSI.reset}${ANSI.clearToLineEnd}`);

    return `${prefix}${lines.join('\r\n')}${ANSI.clearBelow}`;
}
