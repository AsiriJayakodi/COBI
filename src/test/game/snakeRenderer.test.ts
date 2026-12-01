import * as assert from 'assert';
import { SnakeEngine } from '../../games/snake/engine';
import { computeSnakeGridSize, renderSnakeFrame } from '../../games/snake/renderer';

suite('Snake Renderer Test Suite', () => {
    test('Computes grid size within bounds for large and compact terminals', () => {
        assert.deepStrictEqual(computeSnakeGridSize(undefined), { width: 20, height: 14 });
        assert.deepStrictEqual(computeSnakeGridSize({ columns: 100, rows: 30 }), {
            width: 20,
            height: 14,
        });
        assert.deepStrictEqual(computeSnakeGridSize({ columns: 30, rows: 12 }), {
            width: 13,
            height: 8,
        });
        assert.deepStrictEqual(computeSnakeGridSize({ columns: 10, rows: 6 }), {
            width: 5,
            height: 5,
        });
    });

    test('Renders ANSI board, score, snake head/body, food, and status badges', () => {
        const engine = new SnakeEngine({ width: 10, height: 8, random: () => 0 });
        const readyFrame = renderSnakeFrame(engine.getState(), { clearScreen: true });

        assert.ok(readyFrame.includes('\x1b[2J'), 'Initial frame should clear screen');
        assert.ok(readyFrame.includes('COBI'));
        assert.ok(readyFrame.includes('Score:'));
        assert.ok(readyFrame.includes('READY'));
        assert.ok(readyFrame.includes('[]'), 'Snake head should be rendered');
        assert.ok(readyFrame.includes('oo'), 'Snake body should be rendered');
        assert.ok(readyFrame.includes('()'), 'Food should be rendered');
        assert.ok(readyFrame.includes('\r\n'), 'Frame should use CRLF line endings');

        engine.start();
        const playingFrame = renderSnakeFrame(engine.getState(), { clearScreen: false });
        assert.ok(!playingFrame.includes('\x1b[2J'), 'Incremental frame should avoid full clear');
        assert.ok(playingFrame.includes('PLAYING'));

        engine.pause();
        const pausedFrame = renderSnakeFrame(engine.getState());
        assert.ok(pausedFrame.includes('PAUSED'));
    });

    test('Renders safe resize notice when terminal shrinks below board size', () => {
        const engine = new SnakeEngine({ width: 20, height: 14, random: () => 0 });
        engine.start();

        const smallFrame = renderSnakeFrame(engine.getState(), {
            dimensions: { columns: 25, rows: 8 },
            clearScreen: true,
        });

        assert.ok(smallFrame.includes('Terminal too small'));
        assert.ok(smallFrame.includes('Need 42x18'));
    });
});
