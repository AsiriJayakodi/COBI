
import * as vscode from 'vscode';

export function activate(context: vscode.ExtensionContext) {
    console.log('COBI Terminal Arcade is now active.');

    const startGame = vscode.commands.registerCommand(
        'cobi.startGame',
        () => {
            vscode.window.showInformationMessage(
                'COBI: Game starting functionality will be added soon!'
            );
        }
    );

    const pauseGame = vscode.commands.registerCommand(
        'cobi.pauseGame',
        () => {
            vscode.window.showInformationMessage(
                'COBI: Pause functionality will be added soon!'
            );
        }
    );

    const resumeGame = vscode.commands.registerCommand(
        'cobi.resumeGame',
        () => {
            vscode.window.showInformationMessage(
                'COBI: Resume functionality will be added soon!'
            );
        }
    );

    const stopGame = vscode.commands.registerCommand(
        'cobi.stopGame',
        () => {
            vscode.window.showInformationMessage(
                'COBI: Stop functionality will be added soon!'
            );
        }
    );

    const openSettings = vscode.commands.registerCommand(
        'cobi.openSettings',
        () => {
            vscode.commands.executeCommand(
                'workbench.action.openSettings',
                'cobi'
            );
        }
    );

    context.subscriptions.push(
        startGame,
        pauseGame,
        resumeGame,
        stopGame,
        openSettings
    );
}

export function deactivate() {}
