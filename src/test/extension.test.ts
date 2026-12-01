import * as assert from 'assert';
import * as vscode from 'vscode';
import { COMMAND_IDS } from '../commands/registerCommands';
import { CobiApp } from '../core/cobiApp';
import { TerminalManager } from '../terminal/terminalManager';
import {
    DEFAULT_ACTIVATION_DELAY_MS,
    DEFAULT_AGENT_AUTO_PAUSE,
    DEFAULT_AGENT_AUTO_START,
    DEFAULT_COBI_MODE,
    DEFAULT_GAME_SPEED,
    DEFAULT_NOTIFICATIONS_DESKTOP,
    DEFAULT_NOTIFICATIONS_TERMINAL,
    DEFAULT_TERMINAL_AUTO_FOCUS,
    DEFAULT_TERMINAL_NAME,
    getAutomationConfig,
    getGameConfig,
    getNotificationConfig,
    getTerminalConfig,
} from '../utils/config';

suite('Extension Test Suite', () => {
    test('Sample test', () => {
        assert.strictEqual(-1, [1, 2, 3].indexOf(5));
        assert.strictEqual(-1, [1, 2, 3].indexOf(0));
    });

    test('All COBI commands are registered', async () => {
        const extension = vscode.extensions.all.find(
            (ext) => ext.packageJSON?.name === 'cobi-terminal-arcade'
        );
        assert.ok(extension, 'COBI extension should be discoverable');
        await extension.activate();

        const registeredCommands = await vscode.commands.getCommands(true);
        for (const commandId of Object.values(COMMAND_IDS)) {
            assert.ok(
                registeredCommands.includes(commandId),
                `Expected command "${commandId}" to be registered`
            );
        }
    });

    test('Default terminal and game configurations match expected values', () => {
        const config = getTerminalConfig();
        assert.strictEqual(config.name, DEFAULT_TERMINAL_NAME);
        assert.strictEqual(config.name, 'COBI Arcade');
        assert.strictEqual(config.autoFocus, DEFAULT_TERMINAL_AUTO_FOCUS);
        assert.strictEqual(config.autoFocus, false);

        const gameConfig = getGameConfig();
        assert.strictEqual(gameConfig.speed, DEFAULT_GAME_SPEED);
        assert.strictEqual(gameConfig.speed, 'normal');
        assert.strictEqual(gameConfig.activationDelayMs, DEFAULT_ACTIVATION_DELAY_MS);
        assert.strictEqual(gameConfig.activationDelayMs, 4000);

        const autoConfig = getAutomationConfig();
        assert.strictEqual(autoConfig.mode, DEFAULT_COBI_MODE);
        assert.strictEqual(autoConfig.mode, 'both');
        assert.strictEqual(autoConfig.autoStart, DEFAULT_AGENT_AUTO_START);
        assert.strictEqual(autoConfig.autoPause, DEFAULT_AGENT_AUTO_PAUSE);

        const notificationConfig = getNotificationConfig();
        assert.strictEqual(notificationConfig.desktop, DEFAULT_NOTIFICATIONS_DESKTOP);
        assert.strictEqual(notificationConfig.terminal, DEFAULT_NOTIFICATIONS_TERMINAL);
    });

    test('COBI: Start Game opens a single dedicated terminal and Stop Game cleans up', async () => {
        await vscode.commands.executeCommand(COMMAND_IDS.startGame);
        await vscode.commands.executeCommand(COMMAND_IDS.startGame);

        const cobiTerminals = vscode.window.terminals.filter(
            (terminal) => terminal.name === DEFAULT_TERMINAL_NAME
        );
        assert.strictEqual(cobiTerminals.length, 1);

        await vscode.commands.executeCommand(COMMAND_IDS.stopGame);
        cobiTerminals[0].dispose();
    });

    test('CobiApp starts, pauses, resumes, and stops Snake in the pseudoterminal', () => {
        const fakeTerminal = {
            name: 'COBI Arcade',
            processId: Promise.resolve(undefined),
            creationOptions: { name: 'COBI Arcade' },
            exitStatus: undefined,
            state: { isInteractedWith: false, shell: undefined },
            sendText: () => {},
            show: () => {},
            hide: () => {},
            dispose: () => {},
        } as unknown as vscode.Terminal;

        let appRef: CobiApp | undefined;
        const manager = new TerminalManager({
            getConfig: () => ({ name: 'COBI Arcade', autoFocus: false }),
            createTerminal: () => fakeTerminal,
            onTerminalClosed: () => {
                appRef?.getActiveRunner()?.dispose();
            },
        });
        const app = new CobiApp(manager, { enableHookWatcher: false, showStatusBar: false });
        appRef = app;

        try {
            app.startGame();
            const pty = manager.getPseudoterminal();
            assert.ok(pty, 'Pseudoterminal should be created');

            // Simulate VS Code opening and activating the pseudoterminal.
            pty.open({ columns: 80, rows: 24 });
            app.getSessionManager().onTerminalActiveChanged(true);

            const runner = app.getActiveRunner();
            assert.ok(runner, 'SnakeGameRunner should be active');
            assert.strictEqual(runner.getState()?.status, 'running');

            // Switching away from COBI Arcade pauses Snake and preserves state.
            app.getSessionManager().onTerminalActiveChanged(false);
            assert.strictEqual(runner.getState()?.status, 'paused');
            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'paused');

            // Returning to COBI Arcade stays paused until the user manually unpauses.
            app.getSessionManager().onTerminalActiveChanged(true);
            assert.strictEqual(runner.getState()?.status, 'paused');
            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'paused');

            assert.strictEqual(app.resumeGame(), true);
            assert.strictEqual(runner.getState()?.status, 'running');
            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'playing');

            // Manual pause survives terminal switching.
            assert.strictEqual(app.pauseGame(), true);
            assert.strictEqual(runner.getState()?.status, 'paused');
            app.getSessionManager().onTerminalActiveChanged(false);
            app.getSessionManager().onTerminalActiveChanged(true);
            assert.strictEqual(runner.getState()?.status, 'paused');

            assert.strictEqual(app.resumeGame(), true);
            assert.strictEqual(runner.getState()?.status, 'running');

            assert.strictEqual(app.stopGame(), true);
            assert.strictEqual(app.getActiveRunner(), undefined);
            assert.strictEqual(runner.getIsDisposed(), true);
            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'stopped');

            // Pressing Enter on the welcome screen restarts Snake.
            pty.handleInput('\r');
            const restartedRunner = app.getActiveRunner();
            assert.ok(restartedRunner, 'Pressing Enter on welcome screen should restart Snake');
            assert.strictEqual(restartedRunner.getState()?.status, 'running');
            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'playing');
        } finally {
            app.dispose();
        }
    });

    test('CobiApp auto-starts after activation delay and auto-pauses on Antigravity Stop without stealing focus', async () => {
        const showCalls: Array<boolean | undefined> = [];
        const fakeTerminal = {
            name: 'COBI Arcade',
            processId: Promise.resolve(undefined),
            creationOptions: { name: 'COBI Arcade' },
            exitStatus: undefined,
            state: { isInteractedWith: false, shell: undefined },
            sendText: () => {},
            show: (preserveFocus?: boolean) => {
                showCalls.push(preserveFocus);
            },
            hide: () => {},
            dispose: () => {},
        } as unknown as vscode.Terminal;

        const manager = new TerminalManager({
            getConfig: () => ({ name: 'COBI Arcade', autoFocus: false }),
            createTerminal: () => fakeTerminal,
        });
        const app = new CobiApp(manager, {
            enableHookWatcher: false,
            showStatusBar: false,
            getNotificationSettings: () => ({ desktop: false, terminal: true }),
            getAutomationSettings: () => ({
                mode: 'both',
                autoStart: true,
                autoPause: true,
                activationDelayMs: 25,
            }),
        });

        try {
            app.getAntigravityAdapter().ingestRawPayload({
                hookEventName: 'PreInvocation',
                conversationId: 'conv-e2e-1',
                invocationNum: 0,
                initialNumSteps: 1,
            });

            // Immediately after working event, game has not launched yet.
            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'idle');

            await new Promise((resolve) => setTimeout(resolve, 60));

            const pty = manager.getPseudoterminal();
            assert.ok(pty, 'COBI Arcade pseudoterminal should be created after delay');
            pty.open({ columns: 80, rows: 24 });
            app.getSessionManager().onTerminalActiveChanged(true);

            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'playing');
            assert.strictEqual(app.getActiveRunner()?.getState()?.status, 'running');
            assert.deepStrictEqual(showCalls, [true]);

            app.getAntigravityAdapter().ingestRawPayload({
                hookEventName: 'Stop',
                conversationId: 'conv-e2e-1',
                executionNum: 0,
                terminationReason: 'NO_TOOL_CALL',
                fullyIdle: true,
                continuationActive: false,
            });

            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'paused');
            assert.strictEqual(app.getActiveRunner()?.getState()?.status, 'paused');
            assert.strictEqual(app.getSessionManager().hasPauseReason('agent-finished'), true);

            // User can manually unpause and keep playing after agent finishes.
            assert.strictEqual(app.resumeGame(), true);
            assert.strictEqual(app.getSessionManager().getSnapshot().state, 'playing');
            assert.strictEqual(app.getActiveRunner()?.getState()?.status, 'running');
        } finally {
            app.dispose();
        }
    });
});
