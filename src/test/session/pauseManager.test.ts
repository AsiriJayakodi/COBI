import * as assert from 'assert';
import { PauseManager } from '../../core/pauseManager';

suite('PauseManager Test Suite', () => {
    test('Tracks independent pause reasons without clearing others', () => {
        const manager = new PauseManager();
        assert.strictEqual(manager.hasAnyReason(), false);

        assert.strictEqual(manager.addReason('terminal-switch'), true);
        assert.strictEqual(manager.addReason('terminal-switch'), false);
        assert.strictEqual(manager.addReason('manual'), true);
        assert.strictEqual(manager.addReason('agent-finished'), true);

        assert.strictEqual(manager.hasAnyReason(), true);
        assert.strictEqual(manager.getPrimaryReason(), 'agent-finished');

        // Removing terminal-switch must preserve manual and agent-finished.
        assert.strictEqual(manager.removeReason('terminal-switch'), true);
        assert.strictEqual(manager.hasReason('terminal-switch'), false);
        assert.strictEqual(manager.hasReason('manual'), true);
        assert.strictEqual(manager.hasReason('agent-finished'), true);
        assert.strictEqual(manager.hasAnyReason(), true);

        manager.clearAll();
        assert.strictEqual(manager.hasAnyReason(), false);
        assert.strictEqual(manager.getPrimaryReason(), undefined);
    });
});
