import * as vscode from 'vscode';
import { CobiTerminalConfig, getTerminalConfig } from '../utils/config';
import { CobiPseudoterminal } from './cobiPseudoterminal';

export interface TerminalManagerDependencies {
    readonly getConfig?: () => CobiTerminalConfig;
    readonly createTerminal?: (options: vscode.ExtensionTerminalOptions) => vscode.Terminal;
    readonly onTerminalClosed?: () => void;
    readonly onDidChangeActiveTerminal?: (isActive: boolean) => void;
}

/**
 * Manages the single dedicated COBI Arcade terminal without interfering with other terminals.
 */
export class TerminalManager implements vscode.Disposable {
    private readonly getConfig: () => CobiTerminalConfig;
    private readonly createTerminalFn: (options: vscode.ExtensionTerminalOptions) => vscode.Terminal;
    private readonly onTerminalClosed: (() => void) | undefined;
    private readonly onDidChangeActiveTerminalCallback: ((isActive: boolean) => void) | undefined;
    private readonly closeTerminalEmitter = new vscode.EventEmitter<void>();
    private readonly activeStateEmitter = new vscode.EventEmitter<boolean>();
    private readonly disposables: vscode.Disposable[] = [];

    public readonly onDidCloseCobiTerminal: vscode.Event<void> = this.closeTerminalEmitter.event;
    public readonly onDidChangeActiveState: vscode.Event<boolean> = this.activeStateEmitter.event;

    private terminal: vscode.Terminal | undefined;
    private pty: CobiPseudoterminal | undefined;
    private activeTerminal = false;
    private isDisposed = false;

    public constructor(dependencies: TerminalManagerDependencies = {}) {
        this.getConfig = dependencies.getConfig ?? getTerminalConfig;
        this.createTerminalFn =
            dependencies.createTerminal ??
            ((options: vscode.ExtensionTerminalOptions) => vscode.window.createTerminal(options));
        this.onTerminalClosed = dependencies.onTerminalClosed;
        this.onDidChangeActiveTerminalCallback = dependencies.onDidChangeActiveTerminal;

        this.disposables.push(
            vscode.window.onDidCloseTerminal((closedTerminal) => {
                if (this.terminal && closedTerminal === this.terminal) {
                    this.clearTerminalReference();
                }
            }),
            vscode.window.onDidChangeActiveTerminal((active) => {
                const nextActive = this.terminal !== undefined && active === this.terminal;
                if (nextActive !== this.activeTerminal) {
                    this.activeTerminal = nextActive;
                    this.activeStateEmitter.fire(nextActive);
                    try {
                        this.onDidChangeActiveTerminalCallback?.(nextActive);
                    } catch {
                        // Keep active-terminal change notifications non-fatal.
                    }
                }
            })
        );
    }

    /**
     * Opens the dedicated COBI terminal or reveals the existing instance without creating duplicates.
     */
    public openOrRevealTerminal(forceFocus?: boolean): vscode.Terminal {
        if (this.isDisposed) {
            throw new Error('Cannot open COBI terminal after TerminalManager has been disposed.');
        }

        const config = this.getConfig();

        if (!this.terminal || this.terminal.exitStatus !== undefined) {
            this.clearTerminalReference();

            const createdPty = new CobiPseudoterminal({
                onClose: () => {
                    if (this.pty === createdPty) {
                        this.clearTerminalReference();
                    }
                },
            });

            const createdTerminal = this.createTerminalFn({
                name: config.name,
                pty: createdPty,
                iconPath: new vscode.ThemeIcon('game'),
                color: new vscode.ThemeColor('terminal.ansiGreen'),
                isTransient: true,
            });

            this.pty = createdPty;
            this.terminal = createdTerminal;
            this.activeTerminal = vscode.window.activeTerminal === createdTerminal;
        }

        const shouldFocus = forceFocus ?? config.autoFocus;
        const preserveFocus = !shouldFocus;
        this.terminal.show(preserveFocus);

        return this.terminal;
    }

    public hasTerminal(): boolean {
        return this.terminal !== undefined && this.terminal.exitStatus === undefined;
    }

    public getTerminal(): vscode.Terminal | undefined {
        return this.terminal;
    }

    public getPseudoterminal(): CobiPseudoterminal | undefined {
        return this.pty;
    }

    public getTerminalName(): string | undefined {
        return this.terminal?.name;
    }

    public isTerminalActive(): boolean {
        return this.activeTerminal && this.hasTerminal();
    }

    /**
     * Safely closes only the dedicated COBI terminal if it exists.
     */
    public closeTerminal(): void {
        const currentTerminal = this.terminal;
        const currentPty = this.pty;

        this.clearTerminalReference();

        currentPty?.dispose();
        currentTerminal?.dispose();
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }

        this.isDisposed = true;
        this.closeTerminal();

        while (this.disposables.length > 0) {
            const disposable = this.disposables.pop();
            disposable?.dispose();
        }
        this.closeTerminalEmitter.dispose();
        this.activeStateEmitter.dispose();
    }

    private clearTerminalReference(): void {
        const hadTerminal = this.terminal !== undefined || this.pty !== undefined;
        this.terminal = undefined;
        this.pty = undefined;
        this.activeTerminal = false;

        if (hadTerminal) {
            this.closeTerminalEmitter.fire();
            try {
                this.onTerminalClosed?.();
            } catch {
                // Keep close notifications non-fatal.
            }
        }
    }
}
