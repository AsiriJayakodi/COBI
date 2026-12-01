import * as vscode from 'vscode';
import { TerminalManager } from '../terminal/terminalManager';

/**
 * Coordinates COBI application lifecycle and command actions for Milestone 1.
 */
export class CobiApp implements vscode.Disposable {
    private readonly terminalManager: TerminalManager;
    private isDisposed = false;

    public constructor(terminalManager: TerminalManager = new TerminalManager()) {
        this.terminalManager = terminalManager;
    }

    public startArcade(): vscode.Terminal {
        return this.terminalManager.openOrRevealTerminal();
    }

    public notifyPauseNotImplemented(): Thenable<string | undefined> {
        return vscode.window.showInformationMessage(
            'COBI: Pause is not available yet. Game functionality has not been implemented.'
        );
    }

    public notifyResumeNotImplemented(): Thenable<string | undefined> {
        return vscode.window.showInformationMessage(
            'COBI: Resume is not available yet. Game functionality has not been implemented.'
        );
    }

    public notifyStopNotImplemented(): Thenable<string | undefined> {
        return vscode.window.showInformationMessage(
            'COBI: Stop is not available yet. Game functionality has not been implemented.'
        );
    }

    public openSettings(): Thenable<unknown> {
        return vscode.commands.executeCommand('workbench.action.openSettings', 'cobi');
    }

    public getTerminalManager(): TerminalManager {
        return this.terminalManager;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }

        this.isDisposed = true;
        this.terminalManager.dispose();
    }
}
