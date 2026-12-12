/**
 * Whether a server file can open in the text editor. Binary files and files over the
 * editable size limit get a file-info/download view instead of the editor: opening a
 * jar (or any large binary) used to fetch its contents and land on the backend's
 * "too large to view in the file editor" error page.
 */

/** Files larger than this are not opened in the editor. The backend hard limit is 4 MiB. */
export const MAX_EDITABLE_FILE_BYTES = 2 * 1024 * 1024;

const BINARY_EXTENSIONS = new Set([
    // Archives and Java/plugin jars
    'jar',
    'war',
    'ear',
    'class',
    'zip',
    'tar',
    'gz',
    'tgz',
    'bz2',
    'xz',
    'zst',
    'lz4',
    'br',
    '7z',
    'rar',
    'cab',
    'dmg',
    'iso',
    'img',
    // Images (svg is text and stays editable)
    'png',
    'jpg',
    'jpeg',
    'gif',
    'webp',
    'bmp',
    'ico',
    'icns',
    'tif',
    'tiff',
    'avif',
    'heic',
    'psd',
    // Audio / video
    'mp3',
    'wav',
    'ogg',
    'flac',
    'aac',
    'm4a',
    'mp4',
    'mkv',
    'webm',
    'avi',
    'mov',
    'wmv',
    // Executables and libraries
    'exe',
    'dll',
    'so',
    'dylib',
    'bin',
    'dat',
    'o',
    'a',
    'obj',
    'lib',
    'deb',
    'rpm',
    'msi',
    'apk',
    'wasm',
    // Documents and data
    'pdf',
    'doc',
    'docx',
    'xls',
    'xlsx',
    'ppt',
    'pptx',
    'odt',
    'ods',
    'odp',
    'db',
    'sqlite',
    'sqlite3',
    'mdb',
    'parquet',
    'pickle',
    'pkl',
    'nbt',
    'mca',
    'mcr',
    'schematic',
    'schem',
    'litematic',
    // Fonts
    'ttf',
    'otf',
    'woff',
    'woff2',
    'eot',
]);

const BINARY_MIMETYPES = new Set([
    'application/java-archive',
    'application/jar',
    'application/octet-stream',
    'application/zip',
    'application/x-zip-compressed',
    'application/gzip',
    'application/x-gzip',
    'application/x-tar',
    'application/x-bzip2',
    'application/x-xz',
    'application/x-7z-compressed',
    'application/vnd.rar',
    'application/x-rar-compressed',
    'application/pdf',
    'application/x-executable',
    'application/x-sharedlib',
    'application/x-mach-binary',
    'application/wasm',
]);

/**
 * Extensions that are text even when Wings cannot name a mimetype for them.
 * The panel defaults a missing Wings mime to `application/octet-stream`
 * (FileObjectResource), so a plain `server.properties` arrives looking binary;
 * the name is the better signal for these.
 */
const TEXT_EXTENSIONS = new Set([
    'properties',
    'txt',
    'log',
    'yml',
    'yaml',
    'json',
    'json5',
    'toml',
    'cfg',
    'conf',
    'config',
    'ini',
    'env',
    'md',
    'markdown',
    'xml',
    'svg',
    'csv',
    'tsv',
    'sh',
    'bash',
    'zsh',
    'bat',
    'cmd',
    'ps1',
    'js',
    'mjs',
    'cjs',
    'ts',
    'tsx',
    'jsx',
    'css',
    'scss',
    'html',
    'htm',
    'php',
    'py',
    'rb',
    'go',
    'rs',
    'java',
    'kt',
    'kts',
    'gradle',
    'sql',
    'lua',
    'pl',
    'gitignore',
    'gitattributes',
    'editorconfig',
    'lock',
    'sum',
    'mod',
    'snbt',
    'mcmeta',
    'lang',
]);

const TEXT_FILENAMES = new Set([
    'dockerfile',
    '.env',
    '.gitignore',
    '.gitattributes',
    '.editorconfig',
    'license',
    'licence',
    'readme',
    'makefile',
    'eula.txt',
]);

export const fileExtension = (name: string): string => {
    const base = name.slice(name.lastIndexOf('/') + 1);
    const dot = base.lastIndexOf('.');

    return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
};

export const isBinaryFilename = (name: string): boolean => BINARY_EXTENSIONS.has(fileExtension(name));

/** A name that is text by convention, whatever mimetype the listing claims. */
export const isTextFilename = (name: string): boolean => {
    const base = name.slice(name.lastIndexOf('/') + 1).toLowerCase();

    return TEXT_FILENAMES.has(base) || TEXT_EXTENSIONS.has(fileExtension(name));
};

export const isBinaryMimetype = (mimetype: string | null | undefined): boolean => {
    if (!mimetype) {
        return false;
    }

    const mime = mimetype.toLowerCase();

    // SVG is XML text and stays editable, as before.
    return BINARY_MIMETYPES.has(mime) || /^(image\/(?!svg\+xml)|audio\/|video\/|font\/)/.test(mime);
};

export type EditorBlockReason = 'binary' | 'too-large';

export interface EditorBlock {
    readonly reason: EditorBlockReason;
    readonly message: string;
}

/**
 * Why this file must not open in the editor, or null when it can. Size is optional:
 * the editor route knows the name before it knows the size, and a binary extension
 * alone is enough to keep it out of the editor.
 */
export function editorBlockForFile(file: {
    readonly name: string;
    readonly size?: number | null;
    readonly mimetype?: string | null;
}): EditorBlock | null {
    if (isBinaryFilename(file.name)) {
        return { reason: 'binary', message: 'This is a binary file, so it cannot be edited as text.' };
    }

    // A known text name beats a generic binary mimetype: Wings reports no mime
    // for e.g. `.properties`, and the panel defaults that to octet-stream.
    if (!isTextFilename(file.name) && isBinaryMimetype(file.mimetype)) {
        return { reason: 'binary', message: 'This is a binary file, so it cannot be edited as text.' };
    }

    if (file.size !== undefined && file.size !== null && file.size > MAX_EDITABLE_FILE_BYTES) {
        return {
            reason: 'too-large',
            message: 'This file is too large to open in the file editor.',
        };
    }

    return null;
}

/** The backend's own too-large rejection, for files whose size was not known up front. */
export const isFileTooLargeError = (message: string | null | undefined): boolean =>
    !!message && /too large to view in the file editor/i.test(message);
