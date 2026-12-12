import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { editorContainerClass } from '@/components/elements/codemirror/layout';
import { monacoLanguageForMime } from '@/components/elements/monaco/languages';
import { HOSTIMET_MONACO_THEME, defineHostimetTheme, monaco } from '@/components/elements/monaco/setup';
import { cn } from '@/lib/cn';

/** The same API as CodemirrorEditor, so the file session can swap editors freely. */
export interface Props {
    ref?: React.Ref<MonacoEditorHandle>;
    className?: string;
    /** The document the editor opens with; later changes are ignored until the editor remounts. */
    initialContent?: string;
    mode: string;
    onContentSaved: () => void;
    onContentChanged?: (content: string) => void;
    /** Monaco itself failed to start; the lazy wrapper swaps in the fallback editor. */
    onError?: () => void;
}

export interface MonacoEditorHandle {
    getValue: () => string;
}

export default function MonacoEditor({
    ref,
    className,
    initialContent,
    mode,
    onContentSaved,
    onContentChanged,
    onError,
}: Props) {
    const mount = useRef<HTMLDivElement | null>(null);
    const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
    const onContentSavedRef = useRef(onContentSaved);
    const onContentChangedRef = useRef(onContentChanged);
    const onErrorRef = useRef(onError);
    const modeRef = useRef(mode);
    const [doc] = useState(initialContent ?? '');

    useEffect(() => {
        onContentSavedRef.current = onContentSaved;
        onContentChangedRef.current = onContentChanged;
        onErrorRef.current = onError;
        modeRef.current = mode;
    });

    useImperativeHandle(
        ref,
        () => ({
            getValue: () => editor.current?.getModel()?.getValue() ?? '',
        }),
        []
    );

    useEffect(() => {
        if (!mount.current) {
            return;
        }

        let model: monaco.editor.ITextModel;
        let instance: monaco.editor.IStandaloneCodeEditor;

        try {
            defineHostimetTheme();

            model = monaco.editor.createModel(doc, monacoLanguageForMime(modeRef.current));
            instance = monaco.editor.create(mount.current, {
                model,
                theme: HOSTIMET_MONACO_THEME,
                ariaLabel: 'File editor',
                automaticLayout: true,
                fontFamily: 'var(--font-mono, ui-monospace, monospace)',
                fontSize: 12,
                lineHeight: 20,
                // Codemirror wrapped lines; keep that instead of a horizontal scroll.
                wordWrap: 'on',
                tabSize: 4,
                insertSpaces: true,
                detectIndentation: false,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                renderWhitespace: 'selection',
                bracketPairColorization: { enabled: false },
                guides: { indentation: true, bracketPairs: false },
                padding: { top: 12, bottom: 12 },
                scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
            });
        } catch {
            // A Monaco startup failure (worker, chunk, browser) must not take the
            // whole page to the route error boundary: report it so the wrapper
            // can swap in the Codemirror editor with the same buffer.
            onErrorRef.current?.();

            return;
        }

        editor.current = instance;

        const changed = model.onDidChangeContent(() => {
            onContentChangedRef.current?.(model.getValue());
        });

        // Mod-S saves, exactly as the Codemirror editor bound it.
        instance.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
            onContentSavedRef.current();
        });

        return () => {
            changed.dispose();
            instance.dispose();
            model.dispose();
            if (editor.current === instance) {
                editor.current = null;
            }
        };
    }, [doc]);

    useEffect(() => {
        const model = editor.current?.getModel();

        if (model) {
            monaco.editor.setModelLanguage(model, monacoLanguageForMime(mode));
        }
    }, [mode]);

    return <div ref={mount} className={cn(editorContainerClass, className)} />;
}
