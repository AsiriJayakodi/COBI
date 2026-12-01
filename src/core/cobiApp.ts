import * as vscode from 'vscode';
import { NormalizedAgentEvent } from '../agents/agentAdapter';
import { AntigravityAdapter } from '../agents/antigravity/adapter';
import { AntigravityHookHandler } from '../agents/antigravity/hookHandler';
import { SnakeGameRunner } from '../games/snake/runner';
import { CobiPseudoterminal } from '../terminal/cobiPseudoterminal';
import { TerminalManager } from '../terminal/terminalManager';
import { getGameConfig } from '../utils/config';
import { formatPauseReason, PauseReason } from './gameState';
import { SessionManager } from './sessionManager';

export interface CobiAppOptions {
    readonly hookEventFilePath?: string;
    readonly enableHookWatcher?: boolean;
}

/**
 * Coordinates COBI application lifecycle, terminal ownership, session state, and game runner.
 */
export class CobiApp implements vscode.Disposable {
    private readonly terminalManager: TerminalManager;
    private readonly sessionManager: SessionManager;
    private readonly antigravityAdapter: AntigravityAdapter;
    private readonly hookHandler: AntigravityHookHandler;
    private readonly disposables: vscode.Disposable[] = [];

    private activeRunner: SnakeGameRunner | undefined;
    private activePty: CobiPseudoterminal | undefined;
    private lastAgentEvent: NormalizedAgentEvent | undefined;
    private isDisposed = false;

    public constructor(terminalManager?: TerminalManager, options: CobiAppOptions = {}) {
        this.terminalManager = terminalManager ?? new TerminalManager();
        this.antigravityAdapter = new AntigravityAdapter();
        this.hookHandler = new AntigravityHookHandler(this.antigravityAdapter, {
            eventFilePath: options.hookEventFilePath,
        });
        this.sessionManager = new SessionManager({
            onStartGame: () => {
                this.launchSnakeInTerminal();
            },
            onPauseGame: (reason) => {
                this.pauseActiveRunner(reason);
            },
            onResumeGame: () => {
                this.resumeActiveRunner();
            },
            onStopGame: () => {
                this.stopAndRestoreRunner();
            },
        });

        this.disposables.push(
            this.antigravityAdapter.onDidEmitEvent((event) => {
                this.lastAgentEvent = event;
            }),
            this.terminalManager.onDidCloseCobiTerminal(() => {
                this.sessionManager.onTerminalClosed();
            }),
            this.terminalManager.onDidChangeActiveState((isActive) => {
                this.sessionManager.onTerminalActiveChanged(isActive);
            })
        );

        if (options.enableHookWatcher !== false) {
            this.hookHandler.start();
        }
    }

    public startGame(): vscode.Terminal {
        if (this.isDisposed) {
            throw new Error('Cannot start game after CobiApp has been disposed.');
        }

        const snapshot = this.sessionManager.getSnapshot();
        if (
            snapshot.state === 'playing' ||
            snapshot.state === 'paused' ||
            snapshot.state === 'starting'
        ) {
            return this.terminalManager.openOrRevealTerminal();
        }

        this.sessionManager.startManualSession();
        return this.terminalManager.getTerminal() ?? this.terminalManager.openOrRevealTerminal();
    }

    public pauseGame(): boolean {
        if (this.sessionManager.pauseManual()) {
            return true;
        }

        void vscode.window.showInformationMessage('COBI: No running game to pause.');
        return false;
    }

    public resumeGame(): boolean {
        const snapshot = this.sessionManager.getSnapshot();
        if (snapshot.state !== 'paused' && snapshot.state !== 'playing') {
            void vscode.window.showInformationMessage('COBI: No paused game to resume.');
            return false;
        }

        if (this.terminalManager.hasTerminal()) {
            this.terminalManager.openOrRevealTerminal();
        }

        const resumed = this.sessionManager.resumeManual();
        if (!resumed && this.sessionManager.getSnapshot().state === 'paused') {
            const primaryReason = this.sessionManager.getPrimaryPauseReason();
            if (primaryReason && primaryReason !== 'terminal-switch') {
                void vscode.window.showInformationMessage(
                    `COBI: Game remains paused (${formatPauseReason(primaryReason)}).`
                );
            }
        }

        return resumed;
    }

    public stopGame(): boolean {
        if (this.sessionManager.stopSession()) {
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

    public getSessionManager(): SessionManager {
        return this.sessionManager;
    }

    public getActiveRunner(): SnakeGameRunner | undefined {
        return this.activeRunner;
    }

    public getAntigravityAdapter(): AntigravityAdapter {
        return this.antigravityAdapter;
    }

    public getLastAgentEvent(): NormalizedAgentEvent | undefined {
        return this.lastAgentEvent;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }

        this.isDisposed = true;
        this.hookHandler.dispose();
        this.antigravityAdapter.dispose();
        this.sessionManager.dispose();
        this.disposeActiveRunner();

        while (this.disposables.length > 0) {
            this.disposables.pop()?.dispose();
        }

        this.terminalManager.dispose();
    }

    private launchSnakeInTerminal(): void {
        this.terminalManager.openOrRevealTerminal();
        const pty = this.terminalManager.getPseudoterminal();

        if (!pty || pty.getIsDisposed()) {
            throw new Error('COBI terminal could not be initialized.');
        }

        if (this.activeRunner && !this.activeRunner.getIsDisposed()) {
            if (pty.getIsOpen()) {
                this.activeRunner.renderCurrentScreen(true);
            }
            return;
        }

        const gameConfig = getGameConfig();
        const runner = new SnakeGameRunner(pty, {
            speed: gameConfig.speed,
            onTogglePause: () => {
                this.sessionManager.toggleManualPause();
            },
            onStop: () => {
                if (this.activeRunner === runner) {
                    this.sessionManager.stopSession();
                }
            },
        });

        this.activeRunner = runner;
        this.activePty = pty;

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
    }

    private pauseActiveRunner(reason: PauseReason | undefined): void {
        if (!this.activeRunner || this.activeRunner.getIsDisposed()) {
            return;
        }

        const label = reason ? formatPauseReason(reason) : undefined;
        this.activeRunner.pause(label);
    }

    private resumeActiveRunner(): void {
        if (!this.activeRunner || this.activeRunner.getIsDisposed()) {
            return;
        }

        this.activeRunner.resume();
    }

    private stopAndRestoreRunner(): void {
        const runner = this.activeRunner;
        const pty = this.activePty;

        this.activeRunner = undefined;
        this.activePty = undefined;
        runner?.dispose();

        if (pty && !pty.getIsDisposed()) {
            pty.setInputHandler((data) => {
                if (data === '\r' || data === '\n' || data === '\r\n') {
                    this.startGame();
                }
            });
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
        this.activePty = undefined;
        runner?.dispose();
    }
}
