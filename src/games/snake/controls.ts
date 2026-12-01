import { Direction } from './types';

export type SnakeControlAction =
    | { readonly type: 'direction'; readonly direction: Direction }
    | { readonly type: 'togglePause' }
    | { readonly type: 'startOrRestart' }
    | { readonly type: 'stop' };

const INPUT_TO_DIRECTION: Readonly<Record<string, Direction>> = {
    '\x1b[A': 'up',
    '\x1bOA': 'up',
    w: 'up',
    W: 'up',
    '\x1b[B': 'down',
    '\x1bOB': 'down',
    s: 'down',
    S: 'down',
    '\x1b[D': 'left',
    '\x1bOD': 'left',
    a: 'left',
    A: 'left',
    '\x1b[C': 'right',
    '\x1bOC': 'right',
    d: 'right',
    D: 'right',
};

/**
 * Parses raw terminal keystroke data into a Snake control action.
 */
export function parseSnakeInput(data: string): SnakeControlAction | null {
    if (typeof data !== 'string' || data.length === 0) {
        return null;
    }

    const direction = INPUT_TO_DIRECTION[data];
    if (direction !== undefined) {
        return { type: 'direction', direction };
    }

    if (data === ' ') {
        return { type: 'togglePause' };
    }

    if (data === '\r' || data === '\n' || data === '\r\n') {
        return { type: 'startOrRestart' };
    }

    if (data === 'q' || data === 'Q' || data === '\x1b' || data === '\x03') {
        return { type: 'stop' };
    }

    return null;
}
