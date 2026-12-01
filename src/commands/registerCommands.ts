import * as vscode from 'vscode';
import { CobiApp } from '../core/cobiApp';

export const COMMAND_IDS = {
    startGame: 'cobi.startGame',
    pauseGame: 'cobi.pauseGame',
    resumeGame: 'cobi.resumeGame',
    stopGame: 'cobi.stopGame',
    openSettings: 'cobi.openSettings',
} as const;

/**
 * Registers all COBI commands with VS Code.
 */
export function registerCommands(app: CobiApp): vscode.Disposable[] {
    return [
        vscode.commands.registerCommand(COMMAND_IDS.startGame, () => {
            app.startArcade();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.pauseGame, () => {
            return app.notifyPauseNotImplemented();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.resumeGame, () => {
            return app.notifyResumeNotImplemented();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.stopGame, () => {
            return app.notifyStopNotImplemented();
        }),
        vscode.commands.registerCommand(COMMAND_IDS.openSettings, () => {
            return app.openSettings();
        }),
    ];
}
