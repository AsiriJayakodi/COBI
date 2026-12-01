import * as assert from 'assert';
import * as vscode from 'vscode';
import { CobiPseudoterminal } from '../terminal/cobiPseudoterminal';
import { TerminalManager } from '../terminal/terminalManager';
import {
    COBI_BRAND_NAME,
    COBI_DISPLAY_NAME,
    COBI_TAGLINE,
    renderTerminalReset,
    renderWelcomeScreen,
} from '../terminal/welcomeScreen';

function createFakeTerminal(
    name: string,
    showCalls: Array<boolean | undefined>,
    onDispose?: () => void
): vscode.Terminal {
    const fakeTerminal = {
        name,
        processId: Promise.resolve(undefined),
        creationOptions: { name },
        exitStatus: undefined,
        state: { isInteractedWith: false, shell: undefined },
        sendText: () => {},
        show: (preserveFocus?: boolean) => {
            showCalls.push(preserveFocus);
        },
        hide: () => {},
        dispose: () => {
            onDispose?.();
        },
    };

    return fakeTerminal as unknown as vscode.Terminal;
}

suite('COBI Terminal Foundation Test Suite', () => {
    const managersToDispose: TerminalManager[] = [];
    const terminalsToDispose: vscode.Terminal[] = [];

    teardown(() => {
        while (managersToDispose.length > 0) {
            managersToDispose.pop()?.dispose();
        }
        while (terminalsToDispose.length > 0) {
            terminalsToDispose.pop()?.dispose();
        }
    });

    test('Welcome screen renders COBI brand, tagline, ANSI sequences, and CRLF line endings', () => {
        const fullOutput = renderWelcomeScreen({ columns: 80, rows: 24 });
        assert.ok(fullOutput.includes('\x1b['), 'Expected ANSI escape sequences');
        assert.ok(fullOutput.includes(COBI_BRAND_NAME), 'Expected COBI brand name');
        assert.ok(fullOutput.includes(COBI_DISPLAY_NAME), 'Expected COBI display name');
        assert.ok(fullOutput.includes(COBI_TAGLINE), 'Expected COBI tagline');
        assert.ok(
            fullOutput.includes('being prepared'),
            'Expected welcome message explaining arcade preparation'
        );
        assert.ok(fullOutput.includes('\r\n'), 'Expected CRLF line endings for Pseudoterminal');

        const compactOutput = renderWelcomeScreen({ columns: 36, rows: 10 });
        assert.ok(compactOutput.includes(COBI_BRAND_NAME), 'Compact layout should include COBI brand');
        assert.ok(compactOutput.includes(COBI_TAGLINE), 'Compact layout should include tagline');
    });

    test('CobiPseudoterminal handles open, resize, input, close, and disposal safely', () => {
        const writtenChunks: string[] = [];
        let closeCount = 0;
        const inputs: string[] = [];
        const dimensionUpdates: vscode.TerminalDimensions[] = [];

        const pty = new CobiPseudoterminal({
            onClose: () => {
                closeCount += 1;
            },
            onInput: (data) => {
                inputs.push(data);
            },
            onDimensionsChange: (dims) => {
                dimensionUpdates.push(dims);
            },
        });

        const writeSub = pty.onDidWrite((chunk) => writtenChunks.push(chunk));

        // Writes before open are ignored safely.
        pty.write('ignored');
        assert.strictEqual(writtenChunks.length, 0);

        pty.open({ columns: 80, rows: 24 });
        assert.strictEqual(pty.getIsOpen(), true);
        assert.strictEqual(writtenChunks.length, 1);
        assert.ok(writtenChunks[0].includes(COBI_DISPLAY_NAME));

        pty.handleInput('a');
        assert.deepStrictEqual(inputs, ['a']);

        pty.setDimensions({ columns: 40, rows: 12 });
        assert.deepStrictEqual(dimensionUpdates, [{ columns: 40, rows: 12 }]);
        assert.strictEqual(writtenChunks.length, 2);

        pty.dispose();
        // Calling dispose twice must be safe and idempotent.
        pty.dispose();

        assert.strictEqual(pty.getIsOpen(), false);
        assert.strictEqual(pty.getIsDisposed(), true);
        assert.strictEqual(closeCount, 1);
        assert.ok(writtenChunks.some((chunk) => chunk.includes(renderTerminalReset())));

        // Input and resize after disposal must be safe no-ops.
        pty.handleInput('b');
        pty.setDimensions({ columns: 100, rows: 30 });
        assert.deepStrictEqual(inputs, ['a']);

        writeSub.dispose();
    });

    test('TerminalManager initializes cleanly and uses configured terminal name and autoFocus', () => {
        const createdOptions: vscode.ExtensionTerminalOptions[] = [];
        const showCalls: Array<boolean | undefined> = [];

        const manager = new TerminalManager({
            getConfig: () => ({ name: 'My Custom COBI', autoFocus: false }),
            createTerminal: (options) => {
                createdOptions.push(options);
                return createFakeTerminal(options.name, showCalls);
            },
        });
        managersToDispose.push(manager);

        assert.strictEqual(manager.hasTerminal(), false);

        const terminal = manager.openOrRevealTerminal();
        assert.strictEqual(manager.hasTerminal(), true);
        assert.strictEqual(createdOptions.length, 1);
        assert.strictEqual(createdOptions[0].name, 'My Custom COBI');
        assert.strictEqual(terminal.name, 'My Custom COBI');
        // autoFocus: false => preserveFocus: true
        assert.deepStrictEqual(showCalls, [true]);
    });

    test('TerminalManager respects autoFocus when enabled', () => {
        const showCalls: Array<boolean | undefined> = [];

        const manager = new TerminalManager({
            getConfig: () => ({ name: 'COBI Arcade', autoFocus: true }),
            createTerminal: (options) => createFakeTerminal(options.name, showCalls),
        });
        managersToDispose.push(manager);

        manager.openOrRevealTerminal();
        // autoFocus: true => preserveFocus: false
        assert.deepStrictEqual(showCalls, [false]);
    });

    test('TerminalManager prevents duplicate terminal creation', () => {
        let createCount = 0;
        const showCalls: Array<boolean | undefined> = [];

        const manager = new TerminalManager({
            getConfig: () => ({ name: 'COBI Arcade', autoFocus: false }),
            createTerminal: (options) => {
                createCount += 1;
                return createFakeTerminal(options.name, showCalls);
            },
        });
        managersToDispose.push(manager);

        const first = manager.openOrRevealTerminal();
        const second = manager.openOrRevealTerminal();

        assert.strictEqual(createCount, 1);
        assert.strictEqual(first, second);
        assert.strictEqual(showCalls.length, 2);
    });

    test('TerminalManager creates a real VS Code terminal without interfering with existing terminals', () => {
        const existingTerminal = vscode.window.createTerminal({
            name: 'Existing User Terminal',
            pty: new CobiPseudoterminal(),
            isTransient: true,
        });
        terminalsToDispose.push(existingTerminal);

        const manager = new TerminalManager();
        managersToDispose.push(manager);

        const cobiTerminal = manager.openOrRevealTerminal();
        assert.strictEqual(cobiTerminal.name, 'COBI Arcade');
        assert.notStrictEqual(cobiTerminal, existingTerminal);
        assert.ok(
            vscode.window.terminals.includes(existingTerminal),
            'Existing terminal must remain untouched'
        );
        assert.ok(
            vscode.window.terminals.includes(cobiTerminal),
            'COBI terminal should be registered in VS Code terminals'
        );

        // Reveal again and ensure the same instance is reused.
        const revealed = manager.openOrRevealTerminal();
        assert.strictEqual(revealed, cobiTerminal);

        // Safe disposal cleans up COBI terminal only.
        manager.dispose();
        manager.dispose();

        assert.strictEqual(manager.hasTerminal(), false);
        assert.strictEqual(existingTerminal.exitStatus, undefined);
    });

    test('CobiPseudoterminal delegates custom screen rendering and input handlers', () => {
        const writtenChunks: string[] = [];
        const receivedInputs: string[] = [];
        let renderCalls = 0;

        const pty = new CobiPseudoterminal();
        const sub = pty.onDidWrite((chunk) => writtenChunks.push(chunk));

        pty.setScreenRenderer(() => {
            renderCalls += 1;
            pty.write(`CUSTOM_FRAME_${renderCalls}`);
        });
        pty.setInputHandler((data) => {
            receivedInputs.push(data);
        });

        pty.open({ columns: 60, rows: 20 });
        pty.handleInput('w');
        pty.setDimensions({ columns: 80, rows: 24 });

        assert.deepStrictEqual(writtenChunks, ['CUSTOM_FRAME_1', 'CUSTOM_FRAME_2']);
        assert.deepStrictEqual(receivedInputs, ['w']);

        // Detaching handlers falls back cleanly to welcome screen on resize.
        pty.setScreenRenderer(undefined);
        pty.setInputHandler(undefined);
        pty.setDimensions({ columns: 80, rows: 24 });
        assert.ok(writtenChunks[2].includes(COBI_DISPLAY_NAME));

        pty.dispose();
        sub.dispose();
    });
});
