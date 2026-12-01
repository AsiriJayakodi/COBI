import * as assert from 'assert';
import { PauseReason } from '../../core/gameState';
import { SessionManager } from '../../core/sessionManager';

suite('SessionManager Test Suite', () => {
    test('Handles manual start, pause, resume, and stop transitions', () => {
        const events: string[] = [];
        const session = new SessionManager({
            onStartGame: () => events.push('start'),
            onPauseGame: (reason) => events.push(`pause:${reason ?? 'none'}`),
            onResumeGame: () => events.push('resume'),
            onStopGame: () => events.push('stop'),
        });

        assert.strictEqual(session.getSnapshot().state, 'idle');

        session.startManualSession();
        session.onTerminalActiveChanged(true);
        assert.strictEqual(session.getSnapshot().state, 'playing');

        assert.strictEqual(session.pauseManual(), true);
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(session.hasPauseReason('manual'), true);

        assert.strictEqual(session.resumeManual(), true);
        assert.strictEqual(session.getSnapshot().state, 'playing');
        assert.strictEqual(session.hasPauseReason('manual'), false);

        assert.strictEqual(session.stopSession(), true);
        assert.strictEqual(session.getSnapshot().state, 'stopped');
        assert.deepStrictEqual(events, ['start', 'pause:manual', 'resume', 'stop']);
    });

    test('Pauses on terminal switch and stays paused on return until user manually resumes', () => {
        const pauseReasons: Array<PauseReason | undefined> = [];
        let resumeCount = 0;

        const session = new SessionManager({
            onPauseGame: (reason) => pauseReasons.push(reason),
            onResumeGame: () => {
                resumeCount += 1;
            },
        });

        session.startManualSession();
        session.onTerminalActiveChanged(true);
        assert.strictEqual(session.getSnapshot().state, 'playing');

        session.onTerminalActiveChanged(false);
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(session.hasPauseReason('terminal-switch'), true);

        // Returning to COBI stays paused until manual unpause.
        session.onTerminalActiveChanged(true);
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(resumeCount, 0);

        // User manually unpauses with Space / COBI: Resume Game.
        assert.strictEqual(session.toggleManualPause(), true);
        assert.strictEqual(session.getSnapshot().state, 'playing');
        assert.strictEqual(session.hasPauseReason('terminal-switch'), false);
        assert.strictEqual(resumeCount, 1);
        assert.deepStrictEqual(pauseReasons, ['terminal-switch']);
    });

    test('Never overrides manual pause when switching terminals', () => {
        let resumeCount = 0;
        const session = new SessionManager({
            onResumeGame: () => {
                resumeCount += 1;
            },
        });

        session.startManualSession();
        session.onTerminalActiveChanged(true);
        assert.strictEqual(session.pauseManual(), true);

        // Switch away and come back: must stay paused.
        session.onTerminalActiveChanged(false);
        assert.strictEqual(session.hasPauseReason('manual'), true);
        assert.strictEqual(session.hasPauseReason('terminal-switch'), true);

        session.onTerminalActiveChanged(true);
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(session.hasPauseReason('manual'), true);
        assert.strictEqual(resumeCount, 0);

        // Explicit manual resume now succeeds because COBI terminal is active again.
        assert.strictEqual(session.resumeManual(), true);
        assert.strictEqual(session.getSnapshot().state, 'playing');
        assert.strictEqual(resumeCount, 1);
    });

    test('Does not resume on terminal return when agent completed or needs input', () => {
        let resumeCount = 0;
        const session = new SessionManager({
            onResumeGame: () => {
                resumeCount += 1;
            },
        });

        session.startManualSession();
        session.onTerminalActiveChanged(true);

        session.onAgentStateChanged('completed');
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(session.hasPauseReason('agent-finished'), true);

        // Switch away and back: passive return must stay paused because agent completed.
        session.onTerminalActiveChanged(false);
        session.onTerminalActiveChanged(true);
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(resumeCount, 0);

        // Explicit manual resume (Space / COBI: Resume Game) lets user continue playing.
        assert.strictEqual(session.resumeManual(), true);
        assert.strictEqual(session.getSnapshot().state, 'playing');
        assert.strictEqual(resumeCount, 1);

        // Test needs-input blocker on a fresh pause.
        session.onAgentStateChanged('needs-input');
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(session.hasPauseReason('agent-needs-input'), true);

        session.onTerminalActiveChanged(false);
        session.onTerminalActiveChanged(true);
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(resumeCount, 1);

        // User can manually unpause with Space after submitting input.
        assert.strictEqual(session.toggleManualPause(), true);
        assert.strictEqual(session.getSnapshot().state, 'playing');
        assert.strictEqual(resumeCount, 2);
    });

    test('Handles terminal closure, startup errors, and shutdown safely', () => {
        let stopCalls = 0;
        const session = new SessionManager({
            onStopGame: () => {
                stopCalls += 1;
            },
        });

        session.startManualSession();
        session.onTerminalActiveChanged(true);
        session.onTerminalClosed();

        assert.strictEqual(session.getSnapshot().state, 'idle');
        assert.strictEqual(session.getSnapshot().terminalActive, false);
        assert.strictEqual(stopCalls, 1);

        // Errors during onStartGame transition safely to error state.
        const failingSession = new SessionManager({
            onStartGame: () => {
                throw new Error('terminal init failed');
            },
            onStopGame: () => {
                stopCalls += 1;
            },
        });

        const snapshot = failingSession.startManualSession();
        assert.strictEqual(snapshot.state, 'error');
        assert.strictEqual(snapshot.lastError, 'terminal init failed');

        // Dispose prevents further launches after shutdown.
        session.startManualSession();
        session.dispose();
        assert.strictEqual(session.getSnapshot().state, 'stopped');
        assert.strictEqual(session.hasPauseReason('shutdown'), true);
    });
});
