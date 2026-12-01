import * as vscode from 'vscode';
import { SnakeGameRunner } from '../games/snake/runner';
import { CobiPseudoterminal } from '../terminal/cobiPseudoterminal';
import { TerminalManager } from '../terminal/terminalManager';
import { getGameConfig } from '../utils/config';

/**
 * Coordinates COBI application lifecycle, terminal ownership, and active game runner.
 */
export class CobiApp implements vscode.Disposable {
    private readonly terminalManager: TerminalManager;
    private activeRunner: SnakeGameRunner | undefined;
    private isDisposed = false;

    public constructor(terminalManager?: TerminalManager) {
        this.terminalManager =
            terminalManager ??
            new TerminalManager({
                onTerminalClosed: () => {
                    this.disposeActiveRunner();
                },
            });
    }

    public startGame(): vscode.Terminal {
        if (this.isDisposed) {
            throw new Error('Cannot start game after CobiApp has been disposed.');
        }

        const terminal = this.terminalManager.openOrRevealTerminal();
        const pty = this.terminalManager.getPseudoterminal();

        if (!pty || pty.getIsDisposed()) {
            return terminal;
        }

        if (this.activeRunner && !this.activeRunner.getIsDisposed()) {
            if (pty.getIsOpen()) {
                this.activeRunner.renderCurrentScreen(true);
            }
            return terminal;
        }

        const gameConfig = getGameConfig();
        const runner = new SnakeGameRunner(pty, {
            speed: gameConfig.speed,
            onStop: () => {
                this.handleRunnerStopped(runner, pty);
            },
        });

        this.activeRunner = runner;
        pty.setInputHandler((data) => {
            runner.handleInput(data);
        });
        pty.setScreenRenderer(() => {
            if (!runner.getState()) {
                runner.start();
            } else {
                runner.renderCurrentScreen(true);
            }
        });

        if (pty.getIsOpen()) {
            runner.start();
        }

        return terminal;
    }

    public pauseGame(): boolean {
        if (this.activeRunner && !this.activeRunner.getIsDisposed()) {
            const paused = this.activeRunner.pause();
            if (paused) {
                return true;
            }
        }

        void vscode.window.showInformationMessage('COBI: No running game to pause.');
        return false;
    }

    public resumeGame(): boolean {
        if (this.activeRunner && !this.activeRunner.getIsDisposed()) {
            const resumed = this.activeRunner.resume();
            if (resumed) {
                if (this.terminalManager.hasTerminal()) {
                    this.terminalManager.openOrRevealTerminal();
                }
                return true;
            }
        }

        void vscode.window.showInformationMessage('COBI: No paused game to resume.');
        return false;
    }

    public stopGame(): boolean {
        if (this.activeRunner && !this.activeRunner.getIsDisposed()) {
            this.activeRunner.stop();
            return true;
        }

        void vscode.window.showInformationMessage('COBI: No active game to stop.');
        return false;
    }

    public openSettings(): Thenable<unknown> {
        return vscode.commands.executeCommand('workbench.action.openSettings', 'cobi');
    }

    public getTerminalManager(): TerminalManager {
        return this.terminalManager;
    }

    public getActiveRunner(): SnakeGameRunner | undefined {
        return this.activeRunner;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }

        this.isDisposed = true;
        this.disposeActiveRunner();
        this.terminalManager.dispose();
    }

    private handleRunnerStopped(runner: SnakeGameRunner, pty: CobiPseudoterminal): void {
        if (this.activeRunner === runner) {
            this.activeRunner = undefined;
        }

        if (!pty.getIsDisposed()) {
            pty.setInputHandler(undefined);
            pty.setScreenRenderer(undefined);
            if (pty.getIsOpen()) {
                pty.restoreTerminal();
                pty.renderWelcome();
            }
        }
    }

    private disposeActiveRunner(): void {
        const runner = this.activeRunner;
        this.activeRunner = undefined;
        runner?.dispose();
    }
}
