import * as vscode from 'vscode';
import { renderTerminalReset, renderWelcomeScreen } from './welcomeScreen';

export interface CobiPseudoterminalOptions {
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

    public constructor(private readonly options: CobiPseudoterminalOptions = {}) {}

    public open(initialDimensions: vscode.TerminalDimensions | undefined): void {
        if (this.isDisposed) {
            return;
        }

        this.isOpen = true;
        this.dimensions = initialDimensions;
        this.renderWelcome();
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
            this.options.onInput?.(data);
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
            this.renderWelcome();
        }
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
