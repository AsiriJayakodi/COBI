import * as assert from 'assert';
import { parseSnakeInput } from '../../games/snake/controls';

suite('Snake Controls Test Suite', () => {
    test('Parses ANSI arrow keys and SS3 sequences', () => {
        assert.deepStrictEqual(parseSnakeInput('\x1b[A'), { type: 'direction', direction: 'up' });
        assert.deepStrictEqual(parseSnakeInput('\x1b[B'), { type: 'direction', direction: 'down' });
        assert.deepStrictEqual(parseSnakeInput('\x1b[C'), { type: 'direction', direction: 'right' });
        assert.deepStrictEqual(parseSnakeInput('\x1b[D'), { type: 'direction', direction: 'left' });
        assert.deepStrictEqual(parseSnakeInput('\x1bOA'), { type: 'direction', direction: 'up' });
        assert.deepStrictEqual(parseSnakeInput('\x1bOB'), { type: 'direction', direction: 'down' });
        assert.deepStrictEqual(parseSnakeInput('\x1bOC'), { type: 'direction', direction: 'right' });
        assert.deepStrictEqual(parseSnakeInput('\x1bOD'), { type: 'direction', direction: 'left' });
    });

    test('Parses WASD keys case-insensitively', () => {
        assert.deepStrictEqual(parseSnakeInput('w'), { type: 'direction', direction: 'up' });
        assert.deepStrictEqual(parseSnakeInput('W'), { type: 'direction', direction: 'up' });
        assert.deepStrictEqual(parseSnakeInput('s'), { type: 'direction', direction: 'down' });
        assert.deepStrictEqual(parseSnakeInput('S'), { type: 'direction', direction: 'down' });
        assert.deepStrictEqual(parseSnakeInput('a'), { type: 'direction', direction: 'left' });
        assert.deepStrictEqual(parseSnakeInput('A'), { type: 'direction', direction: 'left' });
        assert.deepStrictEqual(parseSnakeInput('d'), { type: 'direction', direction: 'right' });
        assert.deepStrictEqual(parseSnakeInput('D'), { type: 'direction', direction: 'right' });
    });

    test('Parses Space, Enter, Q, Esc, Ctrl+C, and ignores unknown keys', () => {
        assert.deepStrictEqual(parseSnakeInput(' '), { type: 'togglePause' });
        assert.deepStrictEqual(parseSnakeInput('\r'), { type: 'startOrRestart' });
        assert.deepStrictEqual(parseSnakeInput('\n'), { type: 'startOrRestart' });
        assert.deepStrictEqual(parseSnakeInput('q'), { type: 'stop' });
        assert.deepStrictEqual(parseSnakeInput('Q'), { type: 'stop' });
        assert.deepStrictEqual(parseSnakeInput('\x1b'), { type: 'stop' });
        assert.deepStrictEqual(parseSnakeInput('\x03'), { type: 'stop' });

        assert.strictEqual(parseSnakeInput('x'), null);
        assert.strictEqual(parseSnakeInput(''), null);
    });
});
