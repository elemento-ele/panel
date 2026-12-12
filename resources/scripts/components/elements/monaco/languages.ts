/**
 * The file editor speaks MIME types (see `@/modes`); Monaco speaks language ids.
 * Only the languages registered in `./setup` are mapped — anything else is plain
 * text rather than a language Monaco has not loaded.
 */
const languageByMime = new Map<string, string>(
    Object.entries({
        'text/x-csrc': 'cpp',
        'text/x-c++src': 'cpp',
        'text/x-csharp': 'csharp',
        'text/css': 'css',
        'text/x-scss': 'scss',
        'text/x-sass': 'scss',
        'text/x-cassandra': 'sql',
        'text/x-dockerfile': 'dockerfile',
        'text/x-gfm': 'markdown',
        'text/x-go': 'go',
        'text/html': 'html',
        'text/x-java': 'java',
        'text/javascript': 'javascript',
        'text/ecmascript': 'javascript',
        'application/javascript': 'javascript',
        'application/x-javascript': 'javascript',
        'application/ecmascript': 'javascript',
        'application/json': 'json',
        'application/x-json': 'json',
        'text/x-lua': 'lua',
        'text/x-markdown': 'markdown',
        'text/x-mariadb': 'mysql',
        'text/x-mssql': 'sql',
        'text/x-mysql': 'mysql',
        'text/x-php': 'php',
        'application/x-httpd-php': 'php',
        'application/x-httpd-php-open': 'php',
        'text/x-pgsql': 'pgsql',
        'text/x-properties': 'ini',
        'text/x-pug': 'pug',
        'text/x-python': 'python',
        'text/x-ruby': 'ruby',
        'text/x-rustsrc': 'rust',
        'text/x-sh': 'shell',
        'application/x-sh': 'shell',
        'text/x-sql': 'sql',
        'text/x-sqlite': 'sql',
        'text/x-toml': 'ini',
        'application/typescript': 'typescript',
        'script/x-vue': 'html',
        'text/x-vue': 'html',
        'application/xml': 'xml',
        'text/xml': 'xml',
        'text/x-yaml': 'yaml',
        'text/yaml': 'yaml',
    })
);

export const monacoLanguageForMime = (mime: string): string => languageByMime.get(mime) ?? 'plaintext';
