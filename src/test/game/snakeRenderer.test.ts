import * as assert from 'assert';
import { SnakeEngine } from '../../games/snake/engine';
import { computeSnakeGridSize, renderSnakeFrame } from '../../games/snake/renderer';

suite('Snake Renderer Test Suite', () => {
    test('Computes grid size within bounds for large and compact terminals', () => {
        assert.deepStrictEqual(computeSnakeGridSize(undefined), { width: 30, height: 18 });
        assert.deepStrictEqual(computeSnakeGridSize({ columns: 100, rows: 30 }), {
            width: 30,
            height: 18,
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

        assert.ok(readyFrame.includes('\x1b[?1049h'), 'Initial frame should enter alternate screen');
        assert.ok(readyFrame.includes('\x1b[H'), 'Frame should move cursor home');
        assert.ok(readyFrame.includes('\x1b[J'), 'Frame should clear below cursor');
        assert.ok(readyFrame.includes('COBI'));
        assert.ok(readyFrame.includes('Score:'));
        assert.ok(readyFrame.includes('READY'));
        assert.ok(readyFrame.includes('■ '), 'Snake blocks should be rendered');
        assert.ok(readyFrame.includes('▲ '), 'Food triangle should be rendered');
        assert.ok(readyFrame.includes('\r\n'), 'Frame should use CRLF line endings');

        engine.start();
        const playingFrame = renderSnakeFrame(engine.getState(), { clearScreen: false });
        assert.ok(!playingFrame.includes('\x1b[?1049h'), 'Incremental frame should avoid re-entering alt screen');
        assert.ok(playingFrame.includes('PLAYING'));

        engine.pause();
        const pausedFrame = renderSnakeFrame(engine.getState(), {
            pauseLabel: 'Antigravity response is ready!',
        });
        assert.ok(pausedFrame.includes('PAUSED'));
        assert.ok(pausedFrame.includes('Antigravity response is ready!'));

        const wideEngine = new SnakeEngine({ width: 20, height: 10, random: () => 0 });
        wideEngine.start();
        wideEngine.pause();
        const overlayFrame = renderSnakeFrame(wideEngine.getState(), {
            pauseLabel: 'Antigravity response is ready!',
        });
        assert.ok(overlayFrame.includes('Antigravity response is ready!'));
        assert.ok(overlayFrame.includes('Space: Resume  |  Q: Exit'));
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
