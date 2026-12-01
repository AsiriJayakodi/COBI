import * as vscode from 'vscode';
import { registerCommands } from './commands/registerCommands';
import { CobiApp } from './core/cobiApp';

let activeApp: CobiApp | undefined;

export function activate(context: vscode.ExtensionContext): void {
    activeApp?.dispose();

    const app = new CobiApp(undefined, {
        storage: context.globalState,
    });
    activeApp = app;

    const commandDisposables = registerCommands(app);
    context.subscriptions.push(app, ...commandDisposables);
}

export function deactivate(): void {
    activeApp?.dispose();
    activeApp = undefined;
}
