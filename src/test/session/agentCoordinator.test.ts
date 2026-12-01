import * as assert from 'assert';
import { NormalizedAgentEvent } from '../../agents/agentAdapter';
import { AgentAutomationSettings, AgentCoordinator } from '../../core/agentCoordinator';
import { SessionManager } from '../../core/sessionManager';

function makeEvent(
    lifecycleState: NormalizedAgentEvent['lifecycleState'],
    type: NormalizedAgentEvent['type']
): NormalizedAgentEvent {
    return {
        provider: 'antigravity',
        type,
        lifecycleState,
        sessionId: 'conv-auto-1',
        timestampMs: Date.now(),
    };
}

suite('AgentCoordinator Test Suite', () => {
    test('Waits for activation delay and starts Snake only if agent is still working', () => {
        let scheduledCallback: (() => void) | undefined;
        let scheduledDelay: number | undefined;
        let startCalls = 0;

        const session = new SessionManager({
            onStartGame: () => {
                startCalls += 1;
            },
        });
        session.onTerminalActiveChanged(true);

        const settings: AgentAutomationSettings = {
            mode: 'both',
            autoStart: true,
            autoPause: true,
            activationDelayMs: 4000,
        };

        const coordinator = new AgentCoordinator(session, {
            getSettings: () => settings,
            setTimeoutFn: (callback, ms) => {
                scheduledCallback = callback;
                scheduledDelay = ms;
                return 1 as unknown as ReturnType<typeof setTimeout>;
            },
            clearTimeoutFn: () => {
                scheduledCallback = undefined;
            },
        });

        coordinator.handleAgentEvent(makeEvent('working', 'session-started'));
        assert.strictEqual(scheduledDelay, 4000);
        assert.strictEqual(startCalls, 0);

        // Intermediate activity must not restart or duplicate the pending timer.
        const firstCallback = scheduledCallback;
        coordinator.handleAgentEvent(makeEvent('working', 'tool-started'));
        assert.strictEqual(scheduledCallback, firstCallback);
        assert.strictEqual(startCalls, 0);

        // Delay elapses while agent is still working -> starts game.
        scheduledCallback?.();
        assert.strictEqual(startCalls, 1);
        assert.strictEqual(session.getSnapshot().state, 'playing');

        coordinator.dispose();
    });

    test('Cancels pending activation when agent finishes before delay (short operation)', () => {
        let scheduledCallback: (() => void) | undefined;
        let startCalls = 0;

        const session = new SessionManager({
            onStartGame: () => {
                startCalls += 1;
            },
        });

        const coordinator = new AgentCoordinator(session, {
            getSettings: () => ({
                mode: 'both',
                autoStart: true,
                autoPause: true,
                activationDelayMs: 4000,
            }),
            setTimeoutFn: (callback) => {
                scheduledCallback = callback;
                return 1 as unknown as ReturnType<typeof setTimeout>;
            },
            clearTimeoutFn: () => {
                scheduledCallback = undefined;
            },
        });

        coordinator.handleAgentEvent(makeEvent('working', 'preInvocation' as never));
        assert.strictEqual(coordinator.hasPendingActivation(), true);

        coordinator.handleAgentEvent(makeEvent('completed', 'completed'));
        assert.strictEqual(coordinator.hasPendingActivation(), false);
        assert.strictEqual(scheduledCallback, undefined);
        assert.strictEqual(startCalls, 0);

        coordinator.dispose();
    });

    test('Pauses active game on completion, needs-input, or error when autoPause is enabled', () => {
        let scheduledCallback: (() => void) | undefined;

        const session = new SessionManager();
        session.onTerminalActiveChanged(true);

        const coordinator = new AgentCoordinator(session, {
            getSettings: () => ({
                mode: 'automatic',
                autoStart: true,
                autoPause: true,
                activationDelayMs: 4000,
            }),
            setTimeoutFn: (callback) => {
                scheduledCallback = callback;
                return 1 as unknown as ReturnType<typeof setTimeout>;
            },
            clearTimeoutFn: () => {
                scheduledCallback = undefined;
            },
        });

        coordinator.handleAgentEvent(makeEvent('working', 'working'));
        scheduledCallback?.();
        assert.strictEqual(session.getSnapshot().state, 'playing');

        coordinator.handleAgentEvent(makeEvent('completed', 'completed'));
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(session.hasPauseReason('agent-finished'), true);

        // Next working window resumes after delay if still working and terminal active.
        coordinator.handleAgentEvent(makeEvent('working', 'working'));
        assert.strictEqual(session.getSnapshot().state, 'paused');
        scheduledCallback?.();
        assert.strictEqual(session.getSnapshot().state, 'playing');

        coordinator.handleAgentEvent(makeEvent('error', 'error'));
        assert.strictEqual(session.getSnapshot().state, 'paused');
        assert.strictEqual(session.hasPauseReason('agent-error'), true);

        coordinator.dispose();
    });

    test('Respects manual mode and prevents re-launch if user stops mid-build', () => {
        let scheduledCallback: (() => void) | undefined;
        let currentSettings: AgentAutomationSettings = {
            mode: 'manual',
            autoStart: true,
            autoPause: true,
            activationDelayMs: 4000,
        };

        const session = new SessionManager();
        session.onTerminalActiveChanged(true);

        const coordinator = new AgentCoordinator(session, {
            getSettings: () => currentSettings,
            setTimeoutFn: (callback) => {
                scheduledCallback = callback;
                return 1 as unknown as ReturnType<typeof setTimeout>;
            },
            clearTimeoutFn: () => {
                scheduledCallback = undefined;
            },
        });

        // In manual mode, agent events must not schedule auto-start.
        coordinator.handleAgentEvent(makeEvent('working', 'working'));
        assert.strictEqual(coordinator.hasPendingActivation(), false);

        // Enable automatic mode -> starts after delay.
        currentSettings = { ...currentSettings, mode: 'both' };
        coordinator.handleAgentEvent(makeEvent('working', 'working'));
        assert.strictEqual(coordinator.hasPendingActivation(), true);
        scheduledCallback?.();
        assert.strictEqual(session.getSnapshot().state, 'playing');

        // User stops game manually mid-build -> further tool events in same build must not re-launch.
        session.stopSession();
        coordinator.notifyUserStopped();
        coordinator.handleAgentEvent(makeEvent('working', 'tool-ended'));
        assert.strictEqual(coordinator.hasPendingActivation(), false);

        // After agent finishes and a brand-new task begins, auto-start works again.
        coordinator.handleAgentEvent(makeEvent('completed', 'completed'));
        coordinator.handleAgentEvent(makeEvent('working', 'working'));
        assert.strictEqual(coordinator.hasPendingActivation(), true);

        // Switching to manual mode cancels pending timer immediately.
        currentSettings = { ...currentSettings, mode: 'manual' };
        coordinator.onSettingsChanged();
        assert.strictEqual(coordinator.hasPendingActivation(), false);

        coordinator.dispose();
    });
});
