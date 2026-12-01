import * as assert from 'assert';
import {
    DEFAULT_GRID_HEIGHT,
    DEFAULT_GRID_WIDTH,
    DEFAULT_INITIAL_LENGTH,
    SPEED_INTERVALS_MS,
    SnakeEngine,
} from '../../games/snake/engine';

suite('SnakeEngine Test Suite', () => {
    test('Initializes with default dimensions, centered snake, ready status, and valid food', () => {
        const engine = new SnakeEngine({ random: () => 0 });
        const state = engine.getState();

        assert.strictEqual(state.width, DEFAULT_GRID_WIDTH);
        assert.strictEqual(state.height, DEFAULT_GRID_HEIGHT);
        assert.strictEqual(state.snake.length, DEFAULT_INITIAL_LENGTH);
        assert.strictEqual(state.direction, 'right');
        assert.strictEqual(state.score, 0);
        assert.strictEqual(state.speed, 'normal');
        assert.strictEqual(state.tickIntervalMs, SPEED_INTERVALS_MS.normal);
        assert.strictEqual(state.status, 'ready');
        assert.strictEqual(state.won, false);
        assert.ok(state.food !== null);

        const foodOnSnake = state.snake.some(
            (segment) => segment.x === state.food?.x && segment.y === state.food?.y
        );
        assert.strictEqual(foodOnSnake, false);
    });

    test('Validates grid dimensions and initial snake length', () => {
        assert.throws(() => new SnakeEngine({ width: 4 }), /Grid width/);
        assert.throws(() => new SnakeEngine({ height: 3 }), /Grid height/);
        assert.throws(() => new SnakeEngine({ width: 6, initialLength: 6 }), /Initial snake length/);
        assert.throws(() => new SnakeEngine({ initialLength: 1 }), /Initial snake length/);
    });

    test('Moves only when running and advances head in current direction', () => {
        const engine = new SnakeEngine({ width: 10, height: 10, random: () => 0 });
        const beforeStart = engine.tick();
        assert.strictEqual(beforeStart.moved, false);

        const started = engine.start();
        assert.strictEqual(started.status, 'running');
        const initialHead = started.snake[0];

        const tickResult = engine.tick();
        assert.strictEqual(tickResult.moved, true);
        assert.strictEqual(tickResult.state.snake[0].x, initialHead.x + 1);
        assert.strictEqual(tickResult.state.snake[0].y, initialHead.y);
        assert.strictEqual(tickResult.state.snake.length, DEFAULT_INITIAL_LENGTH);
    });

    test('Prevents immediate 180-degree reversal and safely buffers perpendicular turns', () => {
        const engine = new SnakeEngine({ width: 10, height: 10, random: () => 0 });
        engine.start();

        // Moving right: direct left reversal must be rejected.
        assert.strictEqual(engine.setDirection('left'), false);
        assert.strictEqual(engine.setDirection('right'), false);

        // Queue up then left across two consecutive ticks (safe U-turn).
        assert.strictEqual(engine.setDirection('up'), true);
        assert.strictEqual(engine.setDirection('down'), false);
        assert.strictEqual(engine.setDirection('left'), true);

        const first = engine.tick();
        assert.strictEqual(first.state.direction, 'up');

        const second = engine.tick();
        assert.strictEqual(second.state.direction, 'left');
        assert.strictEqual(second.gameOver, false);
    });

    test('Grows snake, increments score, and respawns food off the snake when eating', () => {
        // Width 8, height 7, initialLength 3 -> startY=3, headX=4 -> snake at (4,3),(3,3),(2,3)
        // Next head moving right is (5,3). Choose random sequence that places initial food at (5,3).
        // Free cells before (5,3): rows 0..2 (3*8=24) + row 3 cols 0,1 (2) + skip (2,3)(3,3)(4,3) -> index 26.
        // Total free cells = 56 - 3 = 53. 26 / 53 = 0.490566... -> use 0.495.
        let callIndex = 0;
        const randomValues = [0.495, 0.99];
        const engine = new SnakeEngine({
            width: 8,
            height: 7,
            initialLength: 3,
            random: () => {
                const value = randomValues[callIndex] ?? 0;
                callIndex += 1;
                return value;
            },
        });

        engine.start();
        const initial = engine.getState();
        assert.deepStrictEqual(initial.food, { x: 5, y: 3 });

        const ate = engine.tick();
        assert.strictEqual(ate.ateFood, true);
        assert.strictEqual(ate.state.score, 1);
        assert.strictEqual(ate.state.snake.length, 4);
        assert.deepStrictEqual(ate.state.snake[0], { x: 5, y: 3 });
        assert.ok(ate.state.food !== null);
        assert.strictEqual(
            ate.state.snake.some(
                (segment) => segment.x === ate.state.food?.x && segment.y === ate.state.food?.y
            ),
            false
        );
    });

    test('Wraps around all four borders without ending the game', () => {
        const engine = new SnakeEngine({ width: 6, height: 6, initialLength: 2, random: () => 0 });
        engine.start();

        // headX = 3, y = 3 on 6x6 grid: moving right crosses right border -> wraps to x = 0.
        assert.strictEqual(engine.tick().state.snake[0].x, 4);
        assert.strictEqual(engine.tick().state.snake[0].x, 5);
        const wrappedRight = engine.tick();
        assert.strictEqual(wrappedRight.moved, true);
        assert.strictEqual(wrappedRight.gameOver, false);
        assert.strictEqual(wrappedRight.state.snake[0].x, 0);
        assert.strictEqual(wrappedRight.state.snake[0].y, 3);

        // Turn down and cross bottom border -> wraps to y = 0.
        engine.setDirection('down');
        assert.strictEqual(engine.tick().state.snake[0].y, 4);
        assert.strictEqual(engine.tick().state.snake[0].y, 5);
        const wrappedBottom = engine.tick();
        assert.strictEqual(wrappedBottom.gameOver, false);
        assert.strictEqual(wrappedBottom.state.snake[0].y, 0);

        // Turn left from x = 0 -> wraps immediately to x = 5.
        engine.setDirection('left');
        const wrappedLeft = engine.tick();
        assert.strictEqual(wrappedLeft.gameOver, false);
        assert.strictEqual(wrappedLeft.state.snake[0].x, 5);

        // Turn up from y = 0 -> wraps immediately to y = 5.
        engine.setDirection('up');
        const wrappedTop = engine.tick();
        assert.strictEqual(wrappedTop.gameOver, false);
        assert.strictEqual(wrappedTop.state.snake[0].y, 5);
    });

    test('Detects self collision while allowing movement into a vacating tail', () => {
        // Start with length 5 on width 10.
        const longEngine = new SnakeEngine({
            width: 10,
            height: 10,
            initialLength: 5,
            random: () => 0,
        });
        longEngine.start();

        // Snake starts at (5,5), (4,5), (3,5), (2,5), (1,5) facing right.
        // Turn up -> (5,4), left -> (4,4), down -> (4,5) which is still occupied by segment (4,5) -> self-collision!
        longEngine.setDirection('up');
        assert.strictEqual(longEngine.tick().gameOver, false);
        longEngine.setDirection('left');
        assert.strictEqual(longEngine.tick().gameOver, false);
        longEngine.setDirection('down');
        const selfHit = longEngine.tick();

        assert.strictEqual(selfHit.moved, false);
        assert.strictEqual(selfHit.gameOver, true);
        assert.strictEqual(selfHit.state.status, 'gameOver');

        // Verify a length-4 snake does NOT collide when chasing its own vacating tail in a 2x2 loop.
        const tailEngine = new SnakeEngine({
            width: 10,
            height: 10,
            initialLength: 4,
            random: () => 0,
        });
        tailEngine.start();
        // (5,5),(4,5),(3,5),(2,5) -> up (5,4) -> left (4,4) -> down (4,5) (tail vacated!)
        tailEngine.setDirection('up');
        tailEngine.tick();
        tailEngine.setDirection('left');
        tailEngine.tick();
        tailEngine.setDirection('down');
        const safeMove = tailEngine.tick();
        assert.strictEqual(safeMove.gameOver, false);
        assert.strictEqual(safeMove.moved, true);
    });

    test('Supports pause, resume, speed changes, and restart', () => {
        const engine = new SnakeEngine({ width: 10, height: 10, speed: 'slow', random: () => 0 });
        assert.strictEqual(engine.getTickIntervalMs(), SPEED_INTERVALS_MS.slow);

        engine.start();
        const beforePause = engine.tick().state;
        const paused = engine.pause();
        assert.strictEqual(paused.status, 'paused');

        const pausedTick = engine.tick();
        assert.strictEqual(pausedTick.moved, false);
        assert.deepStrictEqual(pausedTick.state.snake, beforePause.snake);

        engine.setSpeed('fast');
        assert.strictEqual(engine.getTickIntervalMs(), SPEED_INTERVALS_MS.fast);

        const resumed = engine.resume();
        assert.strictEqual(resumed.status, 'running');
        assert.strictEqual(resumed.speed, 'fast');
        assert.strictEqual(engine.tick().moved, true);

        const restartedReady = engine.restart(false);
        assert.strictEqual(restartedReady.status, 'ready');
        assert.strictEqual(restartedReady.score, 0);
        assert.strictEqual(restartedReady.snake.length, DEFAULT_INITIAL_LENGTH);

        const restartedRunning = engine.restart(true);
        assert.strictEqual(restartedRunning.status, 'running');
    });

    test('Returns immutable state snapshots', () => {
        const engine = new SnakeEngine({ random: () => 0 });
        const snapshot = engine.getState();

        (snapshot.snake[0] as { x: number }).x = 999;
        assert.notStrictEqual(engine.getState().snake[0].x, 999);
    });
});
