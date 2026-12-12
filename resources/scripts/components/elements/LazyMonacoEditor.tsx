import React, { useEffect, useState } from 'react';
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

/**
 * Monaco, code-split behind a dynamic import. If its chunk cannot load (offline,
 * a stale deploy), the Codemirror editor takes over with the same props instead
 * of leaving the file uneditable.
 */
const LazyMonacoEditor = (props: MonacoEditorProps) => {
    const [loaded, setLoaded] = useState<EditorModule | null>(null);
    const [fallback, setFallback] = useState<{ component: FallbackEditor } | null>(null);

    useEffect(() => {
        let live = true;

        loadMonacoEditor().then(
            (module) => {
                if (live) {
                    setLoaded(module);
                }
            },
            () => {
                void loadFallback().then((component) => {
                    if (live) {
                        setFallback({ component });
                    }
                });
            }
        );

        return () => {
            live = false;
        };
    }, []);

    if (fallback) {
        const Fallback = fallback.component;

        return <Fallback {...props} />;
    }

    if (!loaded) {
        return (
            <div className={cn(editorContainerClass, props.className)}>
                <Spinner centered size='large' />
            </div>
        );
    }

    const { default: Editor } = loaded;

    return <Editor {...props} />;
};

export default LazyMonacoEditor;
