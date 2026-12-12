/**
 * Monaco, trimmed to what the file editor uses and loaded only with the editor's
 * lazy chunk: the standalone API, the contributions a config editor needs (find,
 * folding, comments, suggestions…), the languages the panel offers, and the
 * language-service workers. Importing `monaco-editor` whole would register every
 * language Monaco ships.
 */
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/base/browser/ui/codicons/codicon/codicon.css';

import 'monaco-editor/editor/browser/coreCommands';
import 'monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching';
import 'monaco-editor/editor/contrib/caretOperations/browser/caretOperations';
import 'monaco-editor/editor/contrib/clipboard/browser/clipboard';
import 'monaco-editor/editor/contrib/comment/browser/comment';
import 'monaco-editor/editor/contrib/contextmenu/browser/contextmenu';
import 'monaco-editor/editor/contrib/cursorUndo/browser/cursorUndo';
import 'monaco-editor/editor/contrib/dropOrPasteInto/browser/copyPasteContribution';
import 'monaco-editor/editor/contrib/folding/browser/folding';
import 'monaco-editor/editor/contrib/format/browser/formatActions';
import 'monaco-editor/editor/contrib/hover/browser/hoverContribution';
import 'monaco-editor/editor/contrib/indentation/browser/indentation';
import 'monaco-editor/editor/contrib/linesOperations/browser/linesOperations';
import 'monaco-editor/editor/contrib/links/browser/links';
import 'monaco-editor/editor/contrib/multicursor/browser/multicursor';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController';
import 'monaco-editor/editor/contrib/tokenization/browser/tokenization';
import 'monaco-editor/editor/contrib/wordOperations/browser/wordOperations';
import 'monaco-editor/features/find/register';

// The languages `@/modes` can hand the editor; see ./languages for the MIME map.
import 'monaco-editor/languages/definitions/cpp/register';
import 'monaco-editor/languages/definitions/csharp/register';
import 'monaco-editor/languages/definitions/css/register';
import 'monaco-editor/languages/definitions/dockerfile/register';
import 'monaco-editor/languages/definitions/go/register';
import 'monaco-editor/languages/definitions/html/register';
import 'monaco-editor/languages/definitions/ini/register';
import 'monaco-editor/languages/definitions/java/register';
import 'monaco-editor/languages/definitions/javascript/register';
import 'monaco-editor/languages/definitions/lua/register';
import 'monaco-editor/languages/definitions/markdown/register';
import 'monaco-editor/languages/definitions/mysql/register';
import 'monaco-editor/languages/definitions/pgsql/register';
import 'monaco-editor/languages/definitions/php/register';
import 'monaco-editor/languages/definitions/pug/register';
import 'monaco-editor/languages/definitions/python/register';
import 'monaco-editor/languages/definitions/ruby/register';
import 'monaco-editor/languages/definitions/rust/register';
import 'monaco-editor/languages/definitions/scss/register';
import 'monaco-editor/languages/definitions/shell/register';
import 'monaco-editor/languages/definitions/sql/register';
import 'monaco-editor/languages/definitions/typescript/register';
import 'monaco-editor/languages/definitions/xml/register';
import 'monaco-editor/languages/definitions/yaml/register';

// Language services (diagnostics, completion) for the formats with a worker.
import 'monaco-editor/languages/features/css/register';
import 'monaco-editor/languages/features/html/register';
import 'monaco-editor/languages/features/json/register';
import 'monaco-editor/languages/features/typescript/register';

import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import CssWorker from 'monaco-editor/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker';

self.MonacoEnvironment = {
    getWorker(_workerId: string, label: string): Worker {
        switch (label) {
            case 'json':
                return new JsonWorker();
            case 'css':
            case 'scss':
            case 'less':
                return new CssWorker();
            case 'html':
            case 'handlebars':
            case 'razor':
                return new HtmlWorker();
            case 'typescript':
            case 'javascript':
                return new TsWorker();
            default:
                return new EditorWorker();
        }
    },
};

export const HOSTIMET_MONACO_THEME = 'hostimet';

/** A panel token as Monaco needs it: a hex colour, or null when the token is not one. */
const token = (name: string): string | null => {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();

    return /^#[0-9a-f]{3,8}$/i.test(value) ? value : null;
};

/**
 * The panel's flat navy/orange editor palette (the `--editor-*` tokens), no glow:
 * thin borders, a muted active line, orange reserved for the caret-side accents.
 * Colours come only from tokens; anything a theme does not define as hex keeps
 * the vs-dark default.
 */
export function defineHostimetTheme(): void {
    const colors: Record<string, string> = {};
    const put = (key: string, value: string | null) => {
        if (value) {
            colors[key] = value;
        }
    };

    const background = token('--editor-background');
    const foreground = token('--editor-foreground');
    const accent = token('--primary');
    const border = token('--editor-border');
    const activeLine = token('--editor-active-line');
    const selection = token('--editor-selection');
    const tooltip = token('--editor-tooltip');
    const muted = token('--muted-foreground');

    put('editor.background', background);
    put('editor.foreground', foreground);
    put('editorCursor.foreground', accent);
    put('editor.lineHighlightBackground', activeLine);
    put('editor.selectionBackground', selection);
    put('editor.inactiveSelectionBackground', selection);
    put('editorLineNumber.foreground', muted);
    put('editorLineNumber.activeForeground', foreground);
    put('editorIndentGuide.background1', border);
    put('editorIndentGuide.activeBackground1', muted);
    put('editorWidget.background', tooltip);
    put('editorWidget.border', border);
    put('editorSuggestWidget.background', tooltip);
    put('editorSuggestWidget.border', border);
    put('editorSuggestWidget.selectedBackground', activeLine);
    put('editorHoverWidget.background', tooltip);
    put('editorHoverWidget.border', border);
    put('editor.findMatchBackground', token('--editor-search-match-selected'));
    put('editor.findMatchHighlightBackground', token('--editor-search-match'));
    put('focusBorder', accent);

    const rule = (name: string, value: string | null, fontStyle?: string) =>
        value ? [{ token: name, foreground: value.slice(1), fontStyle }] : [];

    monaco.editor.defineTheme(HOSTIMET_MONACO_THEME, {
        base: 'vs-dark',
        inherit: true,
        rules: [
            ...rule('keyword', token('--editor-syntax-keyword')),
            ...rule('string', token('--editor-syntax-string')),
            ...rule('number', token('--editor-syntax-type')),
            ...rule('type', token('--editor-syntax-type')),
            ...rule('identifier', foreground),
            ...rule('delimiter', token('--editor-syntax-operator')),
            ...rule('comment', muted, 'italic'),
            ...rule('invalid', token('--editor-syntax-invalid')),
        ],
        colors,
    });
}

export { monaco };
