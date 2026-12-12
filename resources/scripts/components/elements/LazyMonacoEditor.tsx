import React, { useCallback, useEffect, useState } from 'react';
import type * as EditorChunk from '@/components/elements/MonacoEditor';
import type { MonacoEditorHandle, Props as MonacoEditorProps } from '@/components/elements/MonacoEditor';
import Spinner from '@/components/elements/Spinner';
import { editorContainerClass } from '@/components/elements/codemirror/layout';
import { cn } from '@/lib/cn';

export type { MonacoEditorHandle };

type EditorModule = typeof EditorChunk;

let editor: Promise<EditorModule> | undefined;

type FallbackEditor = React.ComponentType<MonacoEditorProps>;

/**
 * The fallback is its own lazy chunk too, so Codemirror's code is only fetched
 * when Monaco actually cannot load.
 */
async function loadFallback(): Promise<FallbackEditor> {
    const module = await import('@/components/elements/LazyCodemirrorEditor');

    return module.default as FallbackEditor;
}

/** Loads Monaco's chunk once; it stays out of the main bundle until a file opens. */
export function loadMonacoEditor(): Promise<EditorModule> {
    if (!editor) {
        editor = import('@/components/elements/MonacoEditor');
        // A failed load may succeed on a later open, so do not cache the rejection.
        editor.catch(() => {
            editor = undefined;
        });
    }

    return editor;
}

interface BoundaryProps {
    onError: () => void;
    children: React.ReactNode;
}

/** A Monaco render crash swaps in the fallback instead of the route error page. */
class MonacoBoundary extends React.Component<BoundaryProps, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch() {
        this.props.onError();
    }

    render() {
        return this.state.failed ? null : this.props.children;
    }
}

/**
 * Monaco, code-split behind a dynamic import. If its chunk cannot load, or it
 * crashes starting/rendering (offline, a stale deploy, a worker failure), the
 * Codemirror editor takes over with the same props instead of leaving the file
 * uneditable or landing on the route error boundary.
 */
const LazyMonacoEditor = (props: MonacoEditorProps) => {
    const [loaded, setLoaded] = useState<EditorModule | null>(null);
    const [fallback, setFallback] = useState<{ component: FallbackEditor } | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    const loadFallbackEditor = useCallback(() => {
        void loadFallback().then(
            (component) => setFallback({ component }),
            () => setFailed(true)
        );
    }, []);

    useEffect(() => {
        let live = true;

        loadMonacoEditor().then(
            (module) => {
                if (live) {
                    setLoaded(module);
                }
            },
            () => {
                if (live) {
                    loadFallbackEditor();
                }
            }
        );

        return () => {
            live = false;
        };
    }, [attempt, loadFallbackEditor]);

    if (fallback) {
        const Fallback = fallback.component;

        return <Fallback {...props} />;
    }

    if (failed) {
        return (
            <div className={cn(editorContainerClass, props.className, 'flex items-center justify-center gap-3 p-6')}>
                <p className='text-sm text-muted-foreground'>The editor could not be loaded.</p>
                <button
                    type='button'
                    className='rounded-sm border border-border px-3 py-1.5 text-sm text-foreground'
                    onClick={() => {
                        setFailed(false);
                        setLoaded(null);
                        setAttempt((value) => value + 1);
                    }}
                >
                    Retry
                </button>
            </div>
        );
    }

    if (!loaded) {
        return (
            <div className={cn(editorContainerClass, props.className)}>
                <Spinner centered size='large' />
            </div>
        );
    }

    const { default: Editor } = loaded;

    return (
        <MonacoBoundary onError={loadFallbackEditor}>
            <Editor {...props} onError={loadFallbackEditor} />
        </MonacoBoundary>
    );
};

export default LazyMonacoEditor;
