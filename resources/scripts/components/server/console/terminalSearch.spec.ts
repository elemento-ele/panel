import { describe, expect, it, vi } from 'vitest';
import { findTerminalMatches, revealTerminalMatch, terminalPlainText } from './terminalSearch';

/** A fake terminal whose buffer is `scrollback` history lines above `screen` lines. */
const fakeTerminal = (scrollback: string[], screen: string[], cols = 20) => {
    const lines = [...scrollback, ...screen];
    const selection = {
        selectionStart: null as { col: number; absoluteRow: number } | null,
        selectionEnd: null as { col: number; absoluteRow: number } | null,
        selectionChangedEmitter: { fire: vi.fn() },
        markCurrentSelectionDirty: vi.fn(),
        requestRender: vi.fn(),
    };
    const terminal = {
        cols,
        rows: screen.length,
        viewportY: 0,
        selectionManager: selection,
        getScrollbackLength: () => scrollback.length,
        getViewportY() {
            return this.viewportY;
        },
        scrollLines(amount: number) {
            this.viewportY = Math.max(0, Math.min(scrollback.length, this.viewportY - amount));
        },
        buffer: {
            active: {
                getLine: (row: number) => {
                    const text = lines[row];

                    if (text === undefined) {
                        return;
                    }

                    return {
                        length: cols,
                        isWrapped: false,
                        getCell: (col: number) => ({
                            getWidth: () => 1,
                            getChars: () => text[col] ?? '',
                            getCodepoint: () => text.codePointAt(col) ?? 0,
                        }),
                    };
                },
            },
        },
    };

    return { terminal, selection };
};

describe('findTerminalMatches', () => {
    it('finds matches in scrollback and screen, case-insensitively, with real columns', () => {
        const { terminal } = fakeTerminal(['[INFO] Done (1s)', 'nothing here'], ['done again, DONE!']);

        expect(findTerminalMatches(terminal, 'done')).toEqual([
            { row: 0, col: 7, length: 4 },
            { row: 2, col: 0, length: 4 },
            { row: 2, col: 12, length: 4 },
        ]);
    });

    it('keeps columns aligned across blank cells', () => {
        const { terminal } = fakeTerminal([], ['a    b target']);

        expect(findTerminalMatches(terminal, 'target')).toEqual([{ row: 0, col: 7, length: 6 }]);
    });

    it('returns nothing for an empty query', () => {
        const { terminal } = fakeTerminal(['x'], ['y']);

        expect(findTerminalMatches(terminal, '')).toEqual([]);
    });
});

describe('revealTerminalMatch', () => {
    it('scrolls a scrollback match into view and highlights it', () => {
        const history = Array.from({ length: 90 }, (_, i) => `line ${i}`);
        const { terminal, selection } = fakeTerminal(
            history,
            Array.from({ length: 30 }, () => '')
        );

        revealTerminalMatch(terminal, { row: 10, col: 5, length: 4 });

        // Top drawn row is scrollback - viewportY; the match sits rows/3 below it.
        expect(90 - terminal.viewportY).toBe(0);
        expect(selection.selectionStart).toEqual({ col: 5, absoluteRow: 10 });
        expect(selection.selectionEnd).toEqual({ col: 8, absoluteRow: 10 });
    });

    it('does not scroll past the bottom for a match on screen', () => {
        const { terminal } = fakeTerminal(['old'], ['a', 'match here', 'b']);

        revealTerminalMatch(terminal, { row: 2, col: 0, length: 5 });

        expect(terminal.viewportY).toBe(0);
    });
});

describe('terminalPlainText', () => {
    it('joins history and screen, trims trailing blanks, drops empty tail lines', () => {
        const { terminal } = fakeTerminal(['first', 'second   '], ['third', '', '']);

        expect(terminalPlainText(terminal)).toBe('first\nsecond\nthird');
    });
});
