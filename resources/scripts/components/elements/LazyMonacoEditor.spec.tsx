/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
    cleanup();
    vi.resetModules();
    vi.doUnmock('@/components/elements/MonacoEditor');
    vi.doUnmock('@/components/elements/LazyCodemirrorEditor');
});

it('renders Monaco once its chunk loads', async () => {
    vi.doMock('@/components/elements/MonacoEditor', () => ({
        default: (props: { initialContent?: string }) => <div>Monaco: {props.initialContent}</div>,
    }));
    const { default: LazyMonacoEditor } = await import('./LazyMonacoEditor');

    render(<LazyMonacoEditor initialContent='alpha' mode='text/plain' onContentSaved={vi.fn()} />);

    expect(await screen.findByText('Monaco: alpha')).toBeVisible();
});

it('falls back to the Codemirror editor when the Monaco chunk cannot load', async () => {
    vi.doMock('@/components/elements/MonacoEditor', () => {
        throw new Error('chunk failed to load');
    });
    vi.doMock('@/components/elements/LazyCodemirrorEditor', () => ({
        default: (props: { initialContent?: string }) => <div>Codemirror: {props.initialContent}</div>,
    }));
    const { default: LazyMonacoEditor } = await import('./LazyMonacoEditor');

    render(<LazyMonacoEditor initialContent='alpha' mode='text/plain' onContentSaved={vi.fn()} />);

    expect(await screen.findByText('Codemirror: alpha')).toBeVisible();
});

it('falls back to Codemirror when Monaco crashes rendering, not the route error boundary', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.doMock('@/components/elements/MonacoEditor', () => ({
        default: () => {
            throw new Error('monaco render crashed');
        },
    }));
    vi.doMock('@/components/elements/LazyCodemirrorEditor', () => ({
        default: (props: { initialContent?: string }) => <div>Codemirror: {props.initialContent}</div>,
    }));
    const { default: LazyMonacoEditor } = await import('./LazyMonacoEditor');

    render(<LazyMonacoEditor initialContent='motd=hi' mode='text/x-properties' onContentSaved={vi.fn()} />);

    expect(await screen.findByText('Codemirror: motd=hi')).toBeVisible();
});

it('falls back to Codemirror when Monaco reports a startup failure via onError', async () => {
    const { useEffect } = await import('react');

    vi.doMock('@/components/elements/MonacoEditor', () => ({
        default: function BrokenMonaco(props: { onError?: () => void }) {
            useEffect(() => props.onError?.(), [props]);

            return <div>Monaco broken</div>;
        },
    }));
    vi.doMock('@/components/elements/LazyCodemirrorEditor', () => ({
        default: (props: { initialContent?: string }) => <div>Codemirror: {props.initialContent}</div>,
    }));
    const { default: LazyMonacoEditor } = await import('./LazyMonacoEditor');

    render(<LazyMonacoEditor initialContent='motd=hi' mode='text/x-properties' onContentSaved={vi.fn()} />);

    expect(await screen.findByText('Codemirror: motd=hi')).toBeVisible();
});
