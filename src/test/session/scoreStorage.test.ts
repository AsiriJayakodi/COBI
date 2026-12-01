import * as assert from 'assert';
import { ScoreStorage } from '../../storage/scoreStorage';

suite('ScoreStorage Test Suite', () => {
    test('Persists best score and ignores lower or invalid scores', () => {
        const storage = new ScoreStorage();
        assert.strictEqual(storage.getBestScore(), 0);

        const first = storage.recordScore(5);
        assert.deepStrictEqual(first, { bestScore: 5, isNewBest: true });
        assert.strictEqual(storage.getBestScore(), 5);

        const lower = storage.recordScore(3);
        assert.deepStrictEqual(lower, { bestScore: 5, isNewBest: false });
        assert.strictEqual(storage.getBestScore(), 5);

        const invalid = storage.recordScore(-10);
        assert.deepStrictEqual(invalid, { bestScore: 5, isNewBest: false });

        const higher = storage.recordScore(12);
        assert.deepStrictEqual(higher, { bestScore: 12, isNewBest: true });
        assert.strictEqual(storage.getBestScore(), 12);
    });
});
