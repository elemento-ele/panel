/** @vitest-environment jsdom */
import { act, cleanup, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import MonacoEditor, { type MonacoEditorHandle } from './MonacoEditor';

const fake = vi.hoisted(() => {
    const state = {
        value: '',
        language: '',
        options: null as { wordWrap?: string; minimap?: { enabled?: boolean } } | null,
        saveCommand: null as (() => void) | null,
        saveKeybinding: 0,
        onChange: null as (() => void) | null,
        setModelLanguage: vi.fn(),
        disposed: false,
    };
    const model = {
        getValue: () => state.value,
        onDidChangeContent: (callback: () => void) => {
            state.onChange = callback;

            return { dispose: vi.fn() };
        },
        dispose: vi.fn(),
    };
    const monaco = {
        KeyMod: { CtrlCmd: 2048 },
        KeyCode: { KeyS: 49 },
        editor: {
            createModel: (value: string, language: string) => {
                state.value = value;
                state.language = language;

                return model;
            },
            create: (_mount: HTMLElement, options: { wordWrap?: string; minimap?: { enabled?: boolean } }) => {
                state.options = options;

                return {
                    getModel: () => model,
                    addCommand: (keybinding: number, handler: () => void) => {
                        state.saveKeybinding = keybinding;
                        state.saveCommand = handler;
                    },
                    dispose: () => {
                        state.disposed = true;
                    },
                };
            },
            setModelLanguage: state.setModelLanguage,
        },
    };

    return { state, monaco };
});

vi.mock('@/components/elements/monaco/setup', () => ({
    HOSTIMET_MONACO_THEME: 'hostimet',
    defineHostimetTheme: vi.fn(),
    monaco: fake.monaco,
}));

afterEach(cleanup);

it('opens the initial content in the mapped language with word wrap and no minimap', () => {
    const ref = createRef<MonacoEditorHandle>();

    render(<MonacoEditor ref={ref} initialContent='alpha: 1' mode='text/x-yaml' onContentSaved={vi.fn()} />);

    expect(fake.state.value).toBe('alpha: 1');
    expect(fake.state.language).toBe('yaml');
    expect(fake.state.options).toMatchObject({
        theme: 'hostimet',
        wordWrap: 'on',
        tabSize: 4,
        minimap: { enabled: false },
    });
    expect(ref.current?.getValue()).toBe('alpha: 1');
});

it('reports edits, keeps the buffer when initialContent changes, and follows mode changes', () => {
    const onContentChanged = vi.fn();
    const props = { mode: 'text/plain', onContentSaved: vi.fn(), onContentChanged };
    const { rerender } = render(<MonacoEditor {...props} initialContent='alpha' />);

    act(() => {
        fake.state.value = 'alpha beta';
        fake.state.onChange?.();
    });
    expect(onContentChanged).toHaveBeenLastCalledWith('alpha beta');

    rerender(<MonacoEditor {...props} initialContent='saved on the server' mode='application/json' />);

    expect(fake.state.value).toBe('alpha beta');
    expect(fake.state.setModelLanguage).toHaveBeenCalledWith(expect.anything(), 'json');
});

it('runs the latest save handler for Mod-S', () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = render(<MonacoEditor mode='text/plain' onContentSaved={first} />);

    rerender(<MonacoEditor mode='text/plain' onContentSaved={latest} />);

    expect(fake.state.saveKeybinding).toBe(fake.monaco.KeyMod.CtrlCmd | fake.monaco.KeyCode.KeyS);
    act(() => fake.state.saveCommand?.());
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledOnce();
});

it('disposes the editor on unmount', () => {
    const { unmount } = render(<MonacoEditor mode='text/plain' onContentSaved={vi.fn()} />);

    unmount();

    expect(fake.state.disposed).toBe(true);
});
