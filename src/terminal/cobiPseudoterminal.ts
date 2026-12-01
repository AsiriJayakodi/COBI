import * as vscode from 'vscode';
import { renderTerminalReset, renderWelcomeScreen } from './welcomeScreen';

export interface CobiPseudoterminalOptions {
    readonly onOpen?: (dimensions: vscode.TerminalDimensions | undefined) => void;
    readonly onClose?: () => void;
    readonly onInput?: (data: string) => void;
    readonly onDimensionsChange?: (dimensions: vscode.TerminalDimensions) => void;
}

/**
 * Dedicated VS Code Pseudoterminal for COBI – Terminal Arcade.
 * Manages ANSI screen output, resize events, input forwarding, and safe lifecycle cleanup.
 */
export class CobiPseudoterminal implements vscode.Pseudoterminal {
    private readonly writeEmitter = new vscode.EventEmitter<string>();
    private readonly closeEmitter = new vscode.EventEmitter<void | number>();

    public readonly onDidWrite: vscode.Event<string> = this.writeEmitter.event;
    public readonly onDidClose: vscode.Event<void | number> = this.closeEmitter.event;

    private isOpen = false;
    private isDisposed = false;
    private dimensions: vscode.TerminalDimensions | undefined;
    private closeNotified = false;
    private openHandler: ((dimensions: vscode.TerminalDimensions | undefined) => void) | undefined;
    private inputHandler: ((data: string) => void) | undefined;
    private screenRenderer: (() => void) | undefined;

    public constructor(private readonly options: CobiPseudoterminalOptions = {}) {
        this.openHandler = options.onOpen;
        this.inputHandler = options.onInput;
    }

    public open(initialDimensions: vscode.TerminalDimensions | undefined): void {
        if (this.isDisposed) {
            return;
        }

        this.isOpen = true;
        this.dimensions = initialDimensions;

        try {
            this.openHandler?.(initialDimensions);
        } catch {
            // Keep open handler errors non-fatal.
        }

        this.renderActiveScreen();
    }

    public close(): void {
        if (this.isDisposed) {
            this.notifyClose();
            return;
        }

        this.isOpen = false;
        this.isDisposed = true;
        this.notifyClose();
        this.disposeEmitters();
    }

    public handleInput(data: string): void {
        if (this.isDisposed || !this.isOpen || typeof data !== 'string' || data.length === 0) {
            return;
        }

        try {
            this.inputHandler?.(data);
        } catch {
            // Keep terminal input handling non-fatal.
        }
    }

    public setDimensions(dimensions: vscode.TerminalDimensions): void {
        if (this.isDisposed) {
            return;
        }

        this.dimensions = dimensions;

        try {
            this.options.onDimensionsChange?.(dimensions);
        } catch {
            // Keep dimension notifications non-fatal.
        }

        if (this.isOpen) {
            this.renderActiveScreen();
        }
    }

    public setOpenHandler(
        handler: ((dimensions: vscode.TerminalDimensions | undefined) => void) | undefined
    ): void {
        this.openHandler = handler ?? this.options.onOpen;
    }

    public setInputHandler(handler: ((data: string) => void) | undefined): void {
        this.inputHandler = handler ?? this.options.onInput;
    }

    public setScreenRenderer(renderer: (() => void) | undefined): void {
        this.screenRenderer = renderer;
    }

    public write(output: string): void {
        if (this.isDisposed || !this.isOpen) {
            return;
        }

        this.writeEmitter.fire(output);
    }

    public renderWelcome(): void {
        this.write(renderWelcomeScreen(this.dimensions));
    }

    public restoreTerminal(): void {
        this.write(renderTerminalReset());
    }

    public getDimensions(): vscode.TerminalDimensions | undefined {
        return this.dimensions;
    }

    public getIsOpen(): boolean {
        return this.isOpen;
    }

    public getIsDisposed(): boolean {
        return this.isDisposed;
    }

    public dispose(): void {
        if (this.isDisposed) {
            return;
        }

        const wasOpen = this.isOpen;
        this.isOpen = false;
        this.isDisposed = true;

        if (wasOpen) {
            this.writeEmitter.fire(renderTerminalReset());
            this.closeEmitter.fire();
        }

        this.notifyClose();
        this.disposeEmitters();
    }

    private renderActiveScreen(): void {
        if (this.screenRenderer) {
            try {
                this.screenRenderer();
                return;
            } catch {
                // Fall back to welcome screen if custom screen rendering fails.
            }
        }

        this.renderWelcome();
    }

    private notifyClose(): void {
        if (this.closeNotified) {
            return;
        }
        this.closeNotified = true;

        try {
            this.options.onClose?.();
        } catch {
            // Ignore errors from close listeners during teardown.
        }
    }

    private disposeEmitters(): void {
        this.writeEmitter.dispose();
        this.closeEmitter.dispose();
    }
}
