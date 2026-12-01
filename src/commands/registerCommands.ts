import * as vscode from 'vscode';
import { CobiApp } from '../core/cobiApp';

export const COMMAND_IDS = {
    startGame: 'cobi.startGame',
    pauseGame: 'cobi.pauseGame',
    resumeGame: 'cobi.resumeGame',
    stopGame: 'cobi.stopGame',
    toggleAutomaticMode: 'cobi.toggleAutomaticMode',
    openSettings: 'cobi.openSettings',
} as const;

/**
 * Registers all COBI commands with VS Code.
 */
export function registerCommands(app: CobiApp): vscode.Disposable[] {
    return [
        vscode.commands.registerCommand(COMMAND_IDS.startGame, () => {
            app.startGame();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.pauseGame, () => {
            app.pauseGame();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.resumeGame, () => {
            app.resumeGame();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.stopGame, () => {
            app.stopGame();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.toggleAutomaticMode, () => {
            return app.toggleAutomaticMode();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.openSettings, () => {
            return app.openSettings();
        }),
    ];
}
