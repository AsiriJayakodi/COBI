import * as vscode from 'vscode';
import { CobiMode, formatPauseReason, PauseReason, SessionSnapshot } from '../core/gameState';
import { CobiNotificationConfig, getNotificationConfig } from '../utils/config';

export interface StatusBarDetails {
    readonly score?: number;
    readonly bestScore: number;
    readonly mode: CobiMode;
    readonly primaryPauseReason?: PauseReason;
}

export interface NotificationManagerDependencies {
    readonly getNotificationConfig?: () => CobiNotificationConfig;
    readonly showStatusBar?: boolean;
}

/**
 * Manages the COBI status bar indicator and optional VS Code desktop notifications.
 */
export class NotificationManager implements vscode.Disposable {
    private readonly getConfig: () => CobiNotificationConfig;
    private readonly statusBarItem: vscode.StatusBarItem | undefined;
    private isDisposed = false;

    public constructor(dependencies: NotificationManagerDependencies = {}) {
        this.getConfig = dependencies.getNotificationConfig ?? getNotificationConfig;

        if (dependencies.showStatusBar !== false) {
            this.statusBarItem = vscode.window.createStatusBarItem(
                vscode.StatusBarAlignment.Right,
                100
            );
            this.statusBarItem.command = 'cobi.startGame';
            this.statusBarItem.text = '$(game) COBI';
            this.statusBarItem.tooltip = 'COBI – Terminal Arcade (Click to open Snake)';
            this.statusBarItem.show();
        }
    }

    public updateStatusBar(snapshot: SessionSnapshot, details: StatusBarDetails): void {
        if (this.isDisposed || !this.statusBarItem) {
            return;
        }

        const modeLabel = details.mode.charAt(0).toUpperCase() + details.mode.slice(1);
        const bestText = `Best: ${details.bestScore}`;

        if (snapshot.state === 'playing') {
            const score = details.score ?? 0;
            this.statusBarItem.text = `$(game) COBI: ${score}`;
            this.statusBarItem.command = 'cobi.startGame';
            this.statusBarItem.tooltip = `COBI Playing (Score: ${score} | ${bestText} | Mode: ${modeLabel})`;
            return;
        }

        if (snapshot.state === 'paused') {
            const reason = details.primaryPauseReason;
            if (reason === 'agent-finished') {
                this.statusBarItem.text = '$(check) COBI: Response Ready';
                this.statusBarItem.command = 'cobi.resumeGame';
                this.statusBarItem.tooltip = `Antigravity response is ready. Click or press Space in COBI Arcade to resume (${bestText}).`;
                return;
            }
            if (reason === 'agent-needs-input') {
                this.statusBarItem.text = '$(bell-dot) COBI: Input Needed';
                this.statusBarItem.command = 'cobi.resumeGame';
                this.statusBarItem.tooltip = `Antigravity needs your input. Click or press Space in COBI Arcade to resume (${bestText}).`;
                return;
            }
            if (reason === 'agent-error') {
                this.statusBarItem.text = '$(warning) COBI: Agent Error';
                this.statusBarItem.command = 'cobi.resumeGame';
                this.statusBarItem.tooltip = `Antigravity encountered an error. Click or press Space in COBI Arcade to resume (${bestText}).`;
                return;
            }

            const reasonText = reason ? formatPauseReason(reason) : 'Paused';
            this.statusBarItem.text = '$(debug-pause) COBI: Paused';
            this.statusBarItem.command = 'cobi.resumeGame';
            this.statusBarItem.tooltip = `COBI ${reasonText} (${bestText} | Mode: ${modeLabel})`;
            return;
        }

        this.statusBarItem.text = '$(game) COBI';
        this.statusBarItem.command = 'cobi.startGame';
        this.statusBarItem.tooltip = `COBI – Terminal Arcade (${bestText} | Mode: ${modeLabel} | Click to start Snake)`;
    }

    public notifyAgentPause(
        reason: 'agent-finished' | 'agent-needs-input' | 'agent-error',
        onResume?: () => void
    ): void {
        if (this.isDisposed || !this.getConfig().desktop) {
            return;
        }

        const resumeAction = 'Resume Snake';

        if (reason === 'agent-finished') {
            void vscode.window
                .showInformationMessage(
                    'COBI: Antigravity response is ready! Snake has been paused.',
                    resumeAction
                )
                .then((selected) => {
                    if (selected === resumeAction) {
                        onResume?.();
                    }
                });
            return;
        }

        if (reason === 'agent-needs-input') {
            void vscode.window
                .showInformationMessage(
                    'COBI: Antigravity needs your input! Snake has been paused.',
                    resumeAction
                )
                .then((selected) => {
                    if (selected === resumeAction) {
                        onResume?.();
                    }
                });
            return;
        }

        void vscode.window
            .showWarningMessage(
                'COBI: Antigravity encountered an error. Snake has been paused.',
                resumeAction
            )
            .then((selected) => {
                if (selected === resumeAction) {
                    onResume?.();
                }
            });
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }
        this.isDisposed = true;
        this.statusBarItem?.dispose();
    }
}
