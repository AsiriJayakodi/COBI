# COBI – Terminal Arcade

**Your little break while AI builds.**

COBI is a lightweight, local-first VS Code-compatible terminal arcade extension. It creates a dedicated integrated terminal (`COBI Arcade`) so developers can play retro terminal games like Snake inside their IDE without interfering with any other terminals.

## Features

- **Dedicated `COBI Arcade` Terminal:** Runs in its own isolated `Pseudoterminal` without modifying, splitting, or closing existing terminals.
- **Playable Terminal Snake:** Retro ANSI block-and-gradient Snake with configurable speeds (`slow`, `normal`, `fast`), adaptive board sizing, and alternate-screen rendering.
- **Smart Session Management:** Pauses automatically when you switch to another terminal and resumes when you return—unless you paused manually (`Space` or `COBI: Pause Game`).
- **Local-First:** Runs completely locally inside the extension host with no cloud backend or external processes.

## Controls

- **Move:** `Arrow keys` or `W` / `A` / `S` / `D`
- **Pause / Resume:** `Space`
- **Start / Play Again:** `Enter`
- **Exit to Welcome Screen:** `Q` or `Esc`

## Commands

- `COBI: Start Game` (`cobi.startGame`)
- `COBI: Pause Game` (`cobi.pauseGame`)
- `COBI: Resume Game` (`cobi.resumeGame`)
- `COBI: Stop Game` (`cobi.stopGame`)
- `COBI: Open Settings` (`cobi.openSettings`)

## Extension Settings

- `cobi.terminal.name` (default: `"COBI Arcade"`): Name of the dedicated COBI integrated terminal.
- `cobi.terminal.autoFocus` (default: `false`): Automatically move focus to the COBI terminal when opened or revealed.
- `cobi.game.speed` (default: `"normal"`): Movement speed for Snake (`"slow"`, `"normal"`, `"fast"`).
