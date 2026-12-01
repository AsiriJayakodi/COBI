import * as assert from 'assert';
import * as vscode from 'vscode';
import { COMMAND_IDS } from '../commands/registerCommands';
import { CobiApp } from '../core/cobiApp';
import { TerminalManager } from '../terminal/terminalManager';
import {
    DEFAULT_GAME_SPEED,
    DEFAULT_TERMINAL_AUTO_FOCUS,
    DEFAULT_TERMINAL_NAME,
    getGameConfig,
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
        const app = new CobiApp(manager);
        appRef = app;

        try {
            app.startGame();
            const pty = manager.getPseudoterminal();
            assert.ok(pty, 'Pseudoterminal should be created');

            // Simulate VS Code opening the pseudoterminal.
            pty.open({ columns: 80, rows: 24 });

            const runner = app.getActiveRunner();
            assert.ok(runner, 'SnakeGameRunner should be active');
            assert.strictEqual(runner.getState()?.status, 'running');

            assert.strictEqual(app.pauseGame(), true);
            assert.strictEqual(runner.getState()?.status, 'paused');

            assert.strictEqual(app.resumeGame(), true);
            assert.strictEqual(runner.getState()?.status, 'running');

            assert.strictEqual(app.stopGame(), true);
            assert.strictEqual(app.getActiveRunner(), undefined);
            assert.strictEqual(runner.getIsDisposed(), true);
        } finally {
            app.dispose();
        }
    });
});
