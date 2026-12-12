import type { Terminal } from 'ghostty-web';
import { continuesPreviousRow, type WrappedRowSource } from './wrappedRows';

/**
 * Search and plain-text extraction over the console buffer.
 *
 * ghostty-web has no search addon, and its xterm-compatible helpers cannot be
 * used for this: `translateToString()` drops blank cells (so string offsets
 * stop matching columns), `select()` computes the absolute row from
 * `viewportY` instead of the scrollback length, and `scrollToLine()` treats
 * its argument as lines-from-the-bottom despite documenting the opposite.
 * Everything here therefore reads cells directly and scrolls by delta.
 */

export interface TerminalMatch {
    /** Absolute buffer row: 0 is the oldest scrollback line. */
    readonly row: number;
    /** First column of the match. */
    readonly col: number;
    /** Length of the match in columns. */
    readonly length: number;
}

type ReadableTerminal = WrappedRowSource & Pick<Terminal, 'cols' | 'rows'>;
type RevealableTerminal = ReadableTerminal & Pick<Terminal, 'getViewportY' | 'scrollLines'>;

/** One buffer row as text, plus the column each character came from. */
interface RowText {
    text: string;
    cols: number[];
}

const rowText = (terminal: ReadableTerminal, row: number): RowText => {
    const line = terminal.buffer.active.getLine(row);
    const cols: number[] = [];
    let text = '';

    if (!line) {
        return { text, cols };
    }

    for (let col = 0; col < line.length; col++) {
        const cell = line.getCell(col);

        // Width 0 is the spacer half of a wide character; it holds no text.
        if (!cell || cell.getWidth() === 0) {
            continue;
        }

        const chars = cell.getChars() || ' ';

        for (const char of chars) {
            text += char;
            cols.push(col);
        }
    }

    return { text, cols };
};

/** Every case-insensitive occurrence of `query` in scrollback and screen, oldest first. */
export const findTerminalMatches = (terminal: ReadableTerminal, query: string): TerminalMatch[] => {
    const needle = query.toLowerCase();

    if (!needle) {
        return [];
    }

    const matches: TerminalMatch[] = [];
    const totalRows = terminal.getScrollbackLength() + terminal.rows;

    for (let row = 0; row < totalRows; row++) {
        const { text, cols } = rowText(terminal, row);
        const haystack = text.toLowerCase();
        let from = 0;

        for (;;) {
            const at = haystack.indexOf(needle, from);

            if (at === -1) {
                break;
            }

            const col = cols[at];
            const lastCol = cols[at + needle.length - 1];

            matches.push({ row, col, length: lastCol - col + 1 });
            from = at + Math.max(1, needle.length);
        }
    }

    return matches;
};

type SelectionManager = {
    selectionStart: { col: number; absoluteRow: number } | null;
    selectionEnd: { col: number; absoluteRow: number } | null;
    selectionChangedEmitter: { fire: () => void };
    markCurrentSelectionDirty: () => void;
    requestRender: () => void;
};

/** Scrolls `match` into view (a third of the way down) and highlights it as the selection. */
export const revealTerminalMatch = (terminal: RevealableTerminal, match: TerminalMatch) => {
    const scrollback = terminal.getScrollbackLength();
    // viewportY counts lines up from the bottom; the top drawn row is
    // scrollback - viewportY, so park the match a third below the top.
    const target = Math.max(0, Math.min(scrollback, scrollback - match.row + Math.floor(terminal.rows / 3)));
    const delta = Math.floor(terminal.getViewportY()) - target;

    if (delta !== 0) {
        terminal.scrollLines(delta);
    }

    // Terminal.select() would land on the wrong row (see the note above), so
    // the selection is set on the manager directly, as ConsoleSelectionAddon does.
    const selection = Reflect.get(terminal, 'selectionManager') as SelectionManager | undefined;

    if (!selection) {
        return;
    }

    selection.markCurrentSelectionDirty();
    selection.selectionStart = { col: match.col, absoluteRow: match.row };
    selection.selectionEnd = { col: match.col + match.length - 1, absoluteRow: match.row };
    selection.markCurrentSelectionDirty();
    selection.requestRender();
    selection.selectionChangedEmitter.fire();
};

/** The whole buffer as plain text: wrapped rows rejoined, trailing blank lines dropped. */
export const terminalPlainText = (terminal: ReadableTerminal): string => {
    const totalRows = terminal.getScrollbackLength() + terminal.rows;
    const lines: string[] = [];

    for (let row = 0; row < totalRows; row++) {
        const text = rowText(terminal, row).text.replace(/\s+$/, '');

        if (lines.length > 0 && continuesPreviousRow(terminal, row)) {
            lines[lines.length - 1] += text;
        } else {
            lines.push(text);
        }
    }

    while (lines.length > 0 && lines.at(-1) === '') {
        lines.pop();
    }

    return lines.join('\n');
};
