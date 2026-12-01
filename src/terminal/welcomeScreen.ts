export interface TerminalSize {
    readonly columns: number;
    readonly rows: number;
}

export const COBI_BRAND_NAME = 'COBI';
export const COBI_DISPLAY_NAME = 'COBI – Terminal Arcade';
export const COBI_TAGLINE = 'Your little break while AI builds.';
export const COBI_WELCOME_MESSAGE = 'The arcade is being prepared. Stay tuned for upcoming games.';

const ANSI = {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    green: '\x1b[32m',
    brightGreen: '\x1b[92m',
    white: '\x1b[97m',
    gray: '\x1b[90m',
    clearScrollback: '\x1b[3J',
    clearScreen: '\x1b[2J',
    cursorHome: '\x1b[H',
    hideCursor: '\x1b[?25l',
    showCursor: '\x1b[?25h',
    exitAltScreen: '\x1b[?1049l',
} as const;

const DEFAULT_SIZE: TerminalSize = {
    columns: 80,
    rows: 24,
};

function sanitizeSize(size?: TerminalSize): TerminalSize {
    if (!size) {
        return DEFAULT_SIZE;
    }

    const columns = Number.isFinite(size.columns) && size.columns > 0 ? Math.floor(size.columns) : DEFAULT_SIZE.columns;
    const rows = Number.isFinite(size.rows) && size.rows > 0 ? Math.floor(size.rows) : DEFAULT_SIZE.rows;
    return { columns, rows };
}

function centerText(text: string, width: number): string {
    if (text.length >= width) {
        return text.slice(0, width);
    }
    const leftPad = Math.floor((width - text.length) / 2);
    const rightPad = width - text.length - leftPad;
    return `${' '.repeat(leftPad)}${text}${' '.repeat(rightPad)}`;
}

function formatBoxLine(content: string, innerWidth: number, stylePrefix: string): string {
    const centered = centerText(content, innerWidth);
    return `${ANSI.green}│${ANSI.reset}${stylePrefix}${centered}${ANSI.reset}${ANSI.green}│${ANSI.reset}`;
}

function renderFullWelcome(size: TerminalSize): string {
    const innerWidth = Math.min(62, Math.max(46, size.columns - 6));
    const totalBoxWidth = innerWidth + 2;
    const leftMargin = ' '.repeat(Math.max(0, Math.floor((size.columns - totalBoxWidth) / 2)));

    const topBorder = `${leftMargin}${ANSI.green}┌${'─'.repeat(innerWidth)}┐${ANSI.reset}`;
    const bottomBorder = `${leftMargin}${ANSI.green}└${'─'.repeat(innerWidth)}┘${ANSI.reset}`;
    const emptyLine = `${leftMargin}${formatBoxLine('', innerWidth, '')}`;

    const lines: string[] = [
        topBorder,
        emptyLine,
        `${leftMargin}${formatBoxLine('   ____ ___  ____ ___ ', innerWidth, `${ANSI.bold}${ANSI.brightGreen}`)}`,
        `${leftMargin}${formatBoxLine('  / ___/ _ \\| __ )_ _|', innerWidth, `${ANSI.bold}${ANSI.brightGreen}`)}`,
        `${leftMargin}${formatBoxLine(' | |  | | | |  _ \\| | ', innerWidth, `${ANSI.bold}${ANSI.brightGreen}`)}`,
        `${leftMargin}${formatBoxLine(' | |__| |_| | |_) | | ', innerWidth, `${ANSI.bold}${ANSI.brightGreen}`)}`,
        `${leftMargin}${formatBoxLine('  \\____\\___/|____/___|', innerWidth, `${ANSI.bold}${ANSI.brightGreen}`)}`,
        emptyLine,
        `${leftMargin}${formatBoxLine(`🎮 ${COBI_DISPLAY_NAME}`, innerWidth, `${ANSI.bold}${ANSI.white}`)}`,
        `${leftMargin}${formatBoxLine(COBI_TAGLINE, innerWidth, ANSI.brightGreen)}`,
        emptyLine,
        `${leftMargin}${formatBoxLine('The arcade is being prepared.', innerWidth, ANSI.white)}`,
        `${leftMargin}${formatBoxLine('More games and agent features are coming soon.', innerWidth, ANSI.gray)}`,
        emptyLine,
        `${leftMargin}${formatBoxLine('🐍 Press Enter to start Snake', innerWidth, `${ANSI.bold}${ANSI.brightGreen}`)}`,
        emptyLine,
        bottomBorder,
    ];

    const topPaddingCount = Math.max(0, Math.floor((size.rows - lines.length) / 2));
    const topPadding = '\r\n'.repeat(topPaddingCount);

    return `${ANSI.reset}${ANSI.clearScrollback}${ANSI.clearScreen}${ANSI.cursorHome}${ANSI.hideCursor}${topPadding}${lines.join('\r\n')}`;
}

function renderCompactWelcome(size: TerminalSize): string {
    const maxWidth = Math.max(20, size.columns - 2);
    const clip = (value: string): string => (value.length > maxWidth ? value.slice(0, maxWidth) : value);

    const lines = [
        `${ANSI.bold}${ANSI.brightGreen}${clip(`🎮 ${COBI_DISPLAY_NAME}`)}${ANSI.reset}`,
        `${ANSI.green}${clip(COBI_TAGLINE)}${ANSI.reset}`,
        '',
        `${ANSI.white}${clip(COBI_WELCOME_MESSAGE)}${ANSI.reset}`,
        `${ANSI.brightGreen}${clip('🐍 Press Enter to start Snake (or run COBI: Start Game)')}${ANSI.reset}`,
    ];

    return `${ANSI.reset}${ANSI.clearScrollback}${ANSI.clearScreen}${ANSI.cursorHome}${ANSI.hideCursor}${lines.join('\r\n')}`;
}

/**
 * Renders the COBI welcome screen using ANSI escape sequences adapted to terminal dimensions.
 */
export function renderWelcomeScreen(size?: TerminalSize): string {
    const normalized = sanitizeSize(size);
    if (normalized.columns >= 52 && normalized.rows >= 18) {
        return renderFullWelcome(normalized);
    }
    return renderCompactWelcome(normalized);
}

/**
 * Returns ANSI sequences to restore terminal formatting and cursor visibility.
 */
export function renderTerminalReset(): string {
    return `${ANSI.reset}${ANSI.showCursor}${ANSI.exitAltScreen}`;
}
