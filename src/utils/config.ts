import * as vscode from 'vscode';
import { GameSpeed } from '../games/snake/types';

export const DEFAULT_TERMINAL_NAME = 'COBI Arcade';
export const DEFAULT_TERMINAL_AUTO_FOCUS = false;
export const DEFAULT_GAME_SPEED: GameSpeed = 'normal';

export interface CobiTerminalConfig {
    readonly name: string;
    readonly autoFocus: boolean;
}

export interface CobiGameConfig {
    readonly speed: GameSpeed;
}

/**
 * Reads COBI terminal configuration from VS Code workspace settings with safe defaults.
 */
export function getTerminalConfig(): CobiTerminalConfig {
    const config = vscode.workspace.getConfiguration('cobi');
    const configuredName = config.get<string>('terminal.name', DEFAULT_TERMINAL_NAME);
    const trimmedName = typeof configuredName === 'string' ? configuredName.trim() : '';
    const autoFocus = config.get<boolean>('terminal.autoFocus', DEFAULT_TERMINAL_AUTO_FOCUS);

    return {
        name: trimmedName.length > 0 ? trimmedName : DEFAULT_TERMINAL_NAME,
        autoFocus: Boolean(autoFocus),
    };
}

/**
 * Reads COBI game configuration from VS Code workspace settings with safe defaults.
 */
export function getGameConfig(): CobiGameConfig {
    const config = vscode.workspace.getConfiguration('cobi');
    const speed = config.get<string>('game.speed', DEFAULT_GAME_SPEED);

    if (speed === 'slow' || speed === 'normal' || speed === 'fast') {
        return { speed };
    }

    return { speed: DEFAULT_GAME_SPEED };
}
