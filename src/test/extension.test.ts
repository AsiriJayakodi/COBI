import * as assert from 'assert';
import * as vscode from 'vscode';
import { COMMAND_IDS } from '../commands/registerCommands';
import {
    DEFAULT_TERMINAL_AUTO_FOCUS,
    DEFAULT_TERMINAL_NAME,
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

    test('Default terminal configuration matches expected values', () => {
        const config = getTerminalConfig();
        assert.strictEqual(config.name, DEFAULT_TERMINAL_NAME);
        assert.strictEqual(config.name, 'COBI Arcade');
        assert.strictEqual(config.autoFocus, DEFAULT_TERMINAL_AUTO_FOCUS);
        assert.strictEqual(config.autoFocus, false);
    });

    test('COBI: Start Game opens a single dedicated terminal', async () => {
        await vscode.commands.executeCommand(COMMAND_IDS.startGame);
        await vscode.commands.executeCommand(COMMAND_IDS.startGame);

        const cobiTerminals = vscode.window.terminals.filter(
            (terminal) => terminal.name === DEFAULT_TERMINAL_NAME
        );
        assert.strictEqual(cobiTerminals.length, 1);

        cobiTerminals[0].dispose();
    });
});
