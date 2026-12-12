import { describe, expect, it } from 'vitest';
import { insertMotdCode, parseMotd, stripMotdCodes } from './motd';

describe('parseMotd', () => {
    it('renders color and format codes as styled segments', () => {
        const segments = parseMotd('§aWelcome §l§cback§r!');

        expect(segments.map(({ id: _id, ...segment }) => segment)).toEqual([
            {
                text: 'Welcome ',
                color: '#55FF55',
                bold: false,
                italic: false,
                underline: false,
                strikethrough: false,
                obfuscated: false,
            },
            {
                text: 'back',
                color: '#FF5555',
                bold: false,
                italic: false,
                underline: false,
                strikethrough: false,
                obfuscated: false,
            },
            {
                text: '!',
                color: null,
                bold: false,
                italic: false,
                underline: false,
                strikethrough: false,
                obfuscated: false,
            },
        ]);
    });

    it('keeps formatting after the color it follows', () => {
        const [segment] = parseMotd('§e§lGold');

        expect(segment).toMatchObject({ text: 'Gold', color: '#FFFF55', bold: true });
    });

    it('leaves unknown codes as text', () => {
        expect(parseMotd('§z hi')[0].text).toBe('§z hi');
    });
});

describe('motd helpers', () => {
    it('strips codes', () => {
        expect(stripMotdCodes('§aHi §lthere')).toBe('Hi there');
    });

    it('inserts a code at the cursor', () => {
        expect(insertMotdCode('Hello', 5, 'a')).toEqual({ text: 'Hello§a', cursor: 7 });
        expect(insertMotdCode('Hello', 0, 'l')).toEqual({ text: '§lHello', cursor: 2 });
    });
});
