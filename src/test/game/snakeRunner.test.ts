import * as assert from 'assert';
import { SnakeGameRunner, SnakeTerminalSurface } from '../../games/snake/runner';

suite('SnakeGameRunner Test Suite', () => {
    test('Runs game loop, handles input, pauses/resumes, restarts on game over, and stops cleanly', () => {
        const writes: string[] = [];
        let scheduledCallback: (() => void) | undefined;
        let clearedCount = 0;
        let stopCount = 0;

        const invokeScheduledTick = (): void => {
            if (!scheduledCallback) {
                throw new Error('Expected scheduled tick callback to be registered');
            }
            scheduledCallback();
        };

        const surface: SnakeTerminalSurface = {
            write: (output: string) => {
                writes.push(output);
            },
            getDimensions: () => ({ columns: 24, rows: 10 }),
        };

        const runner = new SnakeGameRunner(surface, {
            speed: 'fast',
            initialLength: 5,
            random: () => 0,
            onStop: () => {
                stopCount += 1;
            },
            setIntervalFn: (callback) => {
                scheduledCallback = callback;
                return 1 as unknown as ReturnType<typeof setInterval>;
            },
            clearIntervalFn: () => {
                clearedCount += 1;
                scheduledCallback = undefined;
            },
        });

        runner.start();
        assert.strictEqual(runner.getState()?.status, 'running');
        assert.strictEqual(runner.getState()?.width, 10);
        assert.strictEqual(runner.getState()?.height, 6);
        assert.ok(scheduledCallback !== undefined);
        assert.strictEqual(writes.length, 1);

        // Space pauses and clears timer.
        runner.handleInput(' ');
        assert.strictEqual(runner.getState()?.status, 'paused');
        assert.strictEqual(scheduledCallback, undefined);
        assert.ok(clearedCount >= 1);

        // Space resumes and restarts timer.
        runner.handleInput(' ');
        assert.strictEqual(runner.getState()?.status, 'running');
        assert.ok(scheduledCallback !== undefined);

        // Turn up, left, then down into the snake's own body to trigger game over.
        runner.handleInput('\x1b[A');
        invokeScheduledTick();
        runner.handleInput('\x1b[D');
        invokeScheduledTick();
        runner.handleInput('\x1b[B');
        invokeScheduledTick();
        assert.strictEqual(runner.getState()?.status, 'gameOver');
        assert.strictEqual(scheduledCallback, undefined);

        // Enter restarts from game over.
        runner.handleInput('\r');
        assert.strictEqual(runner.getState()?.status, 'running');
        assert.ok(scheduledCallback !== undefined);

        // Q stops the runner and invokes onStop once.
        runner.handleInput('q');
        runner.handleInput('q');
        assert.strictEqual(runner.getIsDisposed(), true);
        assert.strictEqual(scheduledCallback, undefined);
        assert.strictEqual(stopCount, 1);
    });
});
