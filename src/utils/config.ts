import * as vscode from 'vscode';
import { CobiMode } from '../core/gameState';
import { GameSpeed } from '../games/snake/types';

export type { CobiMode };
export type AgentProviderName = 'antigravity';
export type GameId = 'snake';

export const DEFAULT_TERMINAL_NAME = 'COBI Arcade';
export const DEFAULT_TERMINAL_AUTO_FOCUS = false;
export const DEFAULT_GAME_SPEED: GameSpeed = 'normal';
export const DEFAULT_COBI_MODE: CobiMode = 'both';
export const DEFAULT_AGENT_PROVIDER: AgentProviderName = 'antigravity';
export const DEFAULT_AGENT_AUTO_START = true;
export const DEFAULT_AGENT_AUTO_PAUSE = true;
export const DEFAULT_GAME_ID: GameId = 'snake';
export const DEFAULT_ACTIVATION_DELAY_MS = 4000;
export const DEFAULT_NOTIFICATIONS_DESKTOP = false;
export const DEFAULT_NOTIFICATIONS_TERMINAL = true;

export interface CobiTerminalConfig {
    readonly name: string;
    readonly autoFocus: boolean;
}

export interface CobiNotificationConfig {
    readonly desktop: boolean;
    readonly terminal: boolean;
}

export interface CobiGameConfig {
    readonly defaultGame: GameId;
    readonly speed: GameSpeed;
    readonly activationDelayMs: number;
}

export interface CobiAutomationConfig {
    readonly mode: CobiMode;
    readonly provider: AgentProviderName;
    readonly autoStart: boolean;
    readonly autoPause: boolean;
    readonly activationDelayMs: number;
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
    const delay = config.get<number>('game.activationDelay', DEFAULT_ACTIVATION_DELAY_MS);
    const normalizedDelay =
        typeof delay === 'number' && Number.isFinite(delay) && delay >= 0
            ? Math.min(60000, Math.floor(delay))
            : DEFAULT_ACTIVATION_DELAY_MS;

    return {
        defaultGame: DEFAULT_GAME_ID,
        speed: speed === 'slow' || speed === 'normal' || speed === 'fast' ? speed : DEFAULT_GAME_SPEED,
        activationDelayMs: normalizedDelay,
    };
}

/**
 * Reads COBI automation and agent mode configuration from VS Code workspace settings.
 */
export function getAutomationConfig(): CobiAutomationConfig {
    const config = vscode.workspace.getConfiguration('cobi');
    const rawMode = config.get<string>('mode', DEFAULT_COBI_MODE);
    const mode: CobiMode =
        rawMode === 'both' || rawMode === 'automatic' || rawMode === 'manual'
            ? rawMode
            : DEFAULT_COBI_MODE;

    const autoStart = config.get<boolean>('agent.autoStart', DEFAULT_AGENT_AUTO_START);
    const autoPause = config.get<boolean>('agent.autoPause', DEFAULT_AGENT_AUTO_PAUSE);
    const gameConfig = getGameConfig();

    return {
        mode,
        provider: DEFAULT_AGENT_PROVIDER,
        autoStart: Boolean(autoStart),
        autoPause: Boolean(autoPause),
        activationDelayMs: gameConfig.activationDelayMs,
    };
}

/**
 * Reads COBI notification settings from VS Code workspace settings.
 */
export function getNotificationConfig(): CobiNotificationConfig {
    const config = vscode.workspace.getConfiguration('cobi');
    const desktop = config.get<boolean>('notifications.desktop', DEFAULT_NOTIFICATIONS_DESKTOP);
    const terminal = config.get<boolean>('notifications.terminal', DEFAULT_NOTIFICATIONS_TERMINAL);

    return {
        desktop: Boolean(desktop),
        terminal: Boolean(terminal),
    };
}
