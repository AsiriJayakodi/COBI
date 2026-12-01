import * as vscode from 'vscode';
import { NormalizedAgentEvent } from '../agents/agentAdapter';
import { AntigravityAdapter } from '../agents/antigravity/adapter';
import { AntigravityHookHandler } from '../agents/antigravity/hookHandler';
import { SnakeGameRunner } from '../games/snake/runner';
import { NotificationManager } from '../notifications/notificationManager';
import { KeyValueStore, ScoreStorage } from '../storage/scoreStorage';
import { CobiPseudoterminal } from '../terminal/cobiPseudoterminal';
import { TerminalManager } from '../terminal/terminalManager';
import {
    CobiNotificationConfig,
    getAutomationConfig,
    getGameConfig,
    getNotificationConfig,
} from '../utils/config';
import { AgentAutomationSettings, AgentCoordinator } from './agentCoordinator';
import { formatPauseReason, PauseReason } from './gameState';
import { SessionManager } from './sessionManager';

export interface CobiAppOptions {
    readonly hookEventFilePath?: string;
    readonly enableHookWatcher?: boolean;
    readonly getAutomationSettings?: () => AgentAutomationSettings;
    readonly getNotificationSettings?: () => CobiNotificationConfig;
    readonly storage?: KeyValueStore;
    readonly showStatusBar?: boolean;
}

/**
 * Coordinates COBI application lifecycle, terminal ownership, session state,
 * Antigravity automation, score storage, notifications, and game runner.
 */
export class CobiApp implements vscode.Disposable {
    private readonly terminalManager: TerminalManager;
    private readonly sessionManager: SessionManager;
    private readonly antigravityAdapter: AntigravityAdapter;
    private readonly hookHandler: AntigravityHookHandler;
    private readonly agentCoordinator: AgentCoordinator;
    private readonly scoreStorage: ScoreStorage;
    private readonly notificationManager: NotificationManager;
    private readonly getAutomationSettings: () => AgentAutomationSettings;
    private readonly getNotificationSettings: () => CobiNotificationConfig;
    private readonly disposables: vscode.Disposable[] = [];

    private activeRunner: SnakeGameRunner | undefined;
    private activePty: CobiPseudoterminal | undefined;
    private lastAgentEvent: NormalizedAgentEvent | undefined;
    private lastNotifiedPauseReason: PauseReason | undefined;
    private isDisposed = false;

    public constructor(terminalManager?: TerminalManager, options: CobiAppOptions = {}) {
        this.terminalManager = terminalManager ?? new TerminalManager();
        this.getAutomationSettings = options.getAutomationSettings ?? getAutomationConfig;
        this.getNotificationSettings = options.getNotificationSettings ?? getNotificationConfig;
        this.scoreStorage = new ScoreStorage(options.storage);
        this.notificationManager = new NotificationManager({
            getNotificationConfig: this.getNotificationSettings,
            showStatusBar: options.showStatusBar,
        });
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
            onStateChange: () => {
                this.refreshStatusBar();
            },
        });
        this.agentCoordinator = new AgentCoordinator(this.sessionManager, {
            getSettings: this.getAutomationSettings,
        });

        this.disposables.push(
            this.antigravityAdapter.onDidEmitEvent((event) => {
                this.lastAgentEvent = event;
                this.agentCoordinator.handleAgentEvent(event);
            }),
            this.terminalManager.onDidCloseCobiTerminal(() => {
                this.agentCoordinator.notifyUserStopped();
                this.sessionManager.onTerminalClosed();
            }),
            this.terminalManager.onDidChangeActiveState((isActive) => {
                this.sessionManager.onTerminalActiveChanged(isActive);
            }),
            vscode.workspace.onDidChangeConfiguration((event) => {
                if (event.affectsConfiguration('cobi')) {
                    this.agentCoordinator.onSettingsChanged();
                    this.refreshStatusBar();
                }
            })
        );

        this.refreshStatusBar();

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
        this.agentCoordinator.notifyUserStopped();
        if (this.sessionManager.stopSession()) {
            return true;
        }

        void vscode.window.showInformationMessage('COBI: No active game to stop.');
        return false;
    }

    public async toggleAutomaticMode(): Promise<void> {
        const currentMode = this.getAutomationSettings().mode;
        const nextMode = currentMode === 'manual' ? 'both' : 'manual';

        await vscode.workspace
            .getConfiguration('cobi')
            .update('mode', nextMode, vscode.ConfigurationTarget.Global);
        this.agentCoordinator.onSettingsChanged();
        this.refreshStatusBar();

        if (nextMode === 'manual') {
            void vscode.window.showInformationMessage(
                'COBI: Automatic mode disabled (Manual mode active).'
            );
        } else {
            void vscode.window.showInformationMessage('COBI: Automatic mode enabled.');
        }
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

    public getAgentCoordinator(): AgentCoordinator {
        return this.agentCoordinator;
    }

    public getScoreStorage(): ScoreStorage {
        return this.scoreStorage;
    }

    public getLastAgentEvent(): NormalizedAgentEvent | undefined {
        return this.lastAgentEvent;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }

        this.isDisposed = true;
        this.agentCoordinator.dispose();
        this.hookHandler.dispose();
        this.antigravityAdapter.dispose();
        this.sessionManager.dispose();
        this.disposeActiveRunner();
        this.notificationManager.dispose();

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
        const bestScore = this.scoreStorage.getBestScore('snake');
        this.lastNotifiedPauseReason = undefined;

        const runner = new SnakeGameRunner(pty, {
            speed: gameConfig.speed,
            bestScore,
            onTogglePause: () => {
                this.sessionManager.toggleManualPause();
            },
            onStateChange: (state) => {
                const record = this.scoreStorage.recordScore(state.score, 'snake');
                runner.setBestScore(record.bestScore);
                this.refreshStatusBar();
            },
            onStop: () => {
                if (this.activeRunner === runner) {
                    this.agentCoordinator.notifyUserStopped();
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

        const showTerminalNotice = this.getNotificationSettings().terminal;
        const label = showTerminalNotice && reason ? formatPauseReason(reason) : undefined;
        this.activeRunner.pause(label);

        if (
            (reason === 'agent-finished' ||
                reason === 'agent-needs-input' ||
                reason === 'agent-error') &&
            this.lastNotifiedPauseReason !== reason
        ) {
            this.lastNotifiedPauseReason = reason;
            this.notificationManager.notifyAgentPause(reason, () => {
                this.resumeGame();
            });
        }
    }

    private resumeActiveRunner(): void {
        this.lastNotifiedPauseReason = undefined;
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
        this.lastNotifiedPauseReason = undefined;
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

    private refreshStatusBar(): void {
        const snapshot = this.sessionManager.getSnapshot();
        const mode = this.getAutomationSettings().mode;
        const score = this.activeRunner?.getState()?.score;
        const bestScore = this.scoreStorage.getBestScore('snake');

        this.notificationManager.updateStatusBar(snapshot, {
            score,
            bestScore,
            mode,
            primaryPauseReason: this.sessionManager.getPrimaryPauseReason(),
        });
    }
}
