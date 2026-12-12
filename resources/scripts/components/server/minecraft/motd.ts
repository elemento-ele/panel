/** Minecraft § formatting codes: parsing for preview + picker metadata. */

/* oxlint-disable rules/design-tokens -- Minecraft § protocol colors are fixed game values, not theme tokens. */
export const MOTD_COLORS: { code: string; name: string; hex: string }[] = [
    { code: '0', name: 'Black', hex: '#000000' },
    { code: '1', name: 'Dark Blue', hex: '#0000AA' },
    { code: '2', name: 'Dark Green', hex: '#00AA00' },
    { code: '3', name: 'Dark Aqua', hex: '#00AAAA' },
    { code: '4', name: 'Dark Red', hex: '#AA0000' },
    { code: '5', name: 'Dark Purple', hex: '#AA00AA' },
    { code: '6', name: 'Gold', hex: '#FFAA00' },
    { code: '7', name: 'Gray', hex: '#AAAAAA' },
    { code: '8', name: 'Dark Gray', hex: '#555555' },
    { code: '9', name: 'Blue', hex: '#5555FF' },
    { code: 'a', name: 'Green', hex: '#55FF55' },
    { code: 'b', name: 'Aqua', hex: '#55FFFF' },
    { code: 'c', name: 'Red', hex: '#FF5555' },
    { code: 'd', name: 'Light Purple', hex: '#FF55FF' },
    { code: 'e', name: 'Yellow', hex: '#FFFF55' },
    { code: 'f', name: 'White', hex: '#FFFFFF' },
];
/* oxlint-enable rules/design-tokens */

export const MOTD_FORMATS: { code: string; name: string }[] = [
    { code: 'l', name: 'Bold' },
    { code: 'o', name: 'Italic' },
    { code: 'n', name: 'Underline' },
    { code: 'm', name: 'Strikethrough' },
    { code: 'k', name: 'Obfuscated' },
    { code: 'r', name: 'Reset' },
];

export interface MotdSegment {
    id: number;
    text: string;
    color: string | null;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strikethrough: boolean;
    obfuscated: boolean;
}

const colorHex = (code: string): string | null => MOTD_COLORS.find((color) => color.code === code)?.hex ?? null;

/** Split MOTD text into styled segments the way Minecraft renders § codes. */
export function parseMotd(text: string): MotdSegment[] {
    const segments: MotdSegment[] = [];
    let nextId = 0;
    let current: MotdSegment = {
        id: nextId++,
        text: '',
        color: null,
        bold: false,
        italic: false,
        underline: false,
        strikethrough: false,
        obfuscated: false,
    };

    const flush = () => {
        if (current.text !== '') {
            segments.push(current);
        }

        current = { ...current, id: nextId++, text: '' };
    };

    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        const code = text[index + 1]?.toLowerCase();

        if (char === '§' && code !== undefined && /[0-9a-fk-or]/.test(code)) {
            flush();
            if (colorHex(code) !== null) {
                // A color code also clears formatting in Minecraft.
                current = {
                    id: current.id,
                    text: '',
                    color: colorHex(code),
                    bold: false,
                    italic: false,
                    underline: false,
                    strikethrough: false,
                    obfuscated: false,
                };
            } else if (code === 'r') {
                current = {
                    id: current.id,
                    text: '',
                    color: null,
                    bold: false,
                    italic: false,
                    underline: false,
                    strikethrough: false,
                    obfuscated: false,
                };
            } else if (code === 'l') {
                current.bold = true;
            } else if (code === 'o') {
                current.italic = true;
            } else if (code === 'n') {
                current.underline = true;
            } else if (code === 'm') {
                current.strikethrough = true;
            } else if (code === 'k') {
                current.obfuscated = true;
            }

            index++;
        } else {
            current.text += char;
        }
    }

    flush();

    return segments;
}

export const stripMotdCodes = (text: string): string => text.replaceAll(/§[0-9a-fk-or]/gi, '');

/** Insert a § code at the cursor (or around the selection start). */
export interface MotdInsertion {
    text: string;
    cursor: number;
}

export function insertMotdCode(text: string, start: number, code: string): MotdInsertion {
    const insertion = `§${code}`;
    const safeStart = Math.max(0, Math.min(start, text.length));

    return {
        text: text.slice(0, safeStart) + insertion + text.slice(safeStart),
        cursor: safeStart + insertion.length,
    };
}
