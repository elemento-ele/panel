/**
 * Hostimet PWA icon generation.
 *
 * The panel repository is pushed as text snapshots, so binary icon files
 * cannot be committed reliably. Instead the icons are drawn here from the
 * brand colours (navy #05080f, orange #ff7a1a, the same flat "H" mark the
 * sidebar logo uses) and written into the build output as real PNGs:
 * icon-192.png, icon-512.png, icon-maskable-512.png and icon-180.png
 * (apple touch icon). A tiny self-contained PNG encoder keeps this free of
 * image dependencies.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NAVY = [5, 8, 15, 255];
const ORANGE = [255, 122, 26, 255];
const PANEL = [13, 20, 38, 255];

const crcTable = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[n] = c;
    }
    return table;
})();

function crc32(buffer) {
    let crc = 0xffffffff;
    for (const byte of buffer) {
        crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
}

/** Encode RGBA pixels (row-major, no filter bytes) as a PNG buffer. */
export function encodePng(size, pixels) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0);
    ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // colour type RGBA
    const raw = Buffer.alloc(size * (size * 4 + 1));
    for (let y = 0; y < size; y++) {
        raw[y * (size * 4 + 1)] = 0; // filter: none
        pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
    }
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr),
        chunk('IDAT', deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}

/**
 * Draw the Hostimet mark: a flat navy tile with an orange H. `inset` is the
 * fraction of the size kept clear around the H (larger for maskable icons,
 * whose edges may be cropped by the platform).
 */
export function drawIcon(size, inset = 0.22) {
    const pixels = Buffer.alloc(size * size * 4);
    const set = (x, y, [r, g, b, a]) => {
        const offset = (y * size + x) * 4;
        pixels[offset] = r;
        pixels[offset + 1] = g;
        pixels[offset + 2] = b;
        pixels[offset + 3] = a;
    };

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            set(x, y, NAVY);
        }
    }

    // Subtle panel tile behind the H, matching the sidebar logo chip.
    const tile = Math.round(size * 0.08);
    for (let y = tile; y < size - tile; y++) {
        for (let x = tile; x < size - tile; x++) {
            set(x, y, PANEL);
        }
    }

    const left = Math.round(size * inset);
    const right = size - left;
    const top = Math.round(size * inset);
    const bottom = size - top;
    const bar = Math.max(2, Math.round(size * 0.13));
    const crossTop = Math.round(size / 2 - bar / 2);
    const crossBottom = crossTop + bar;

    for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
            const inLeftBar = x < left + bar;
            const inRightBar = x >= right - bar;
            const inCrossbar = y >= crossTop && y < crossBottom;
            if (inLeftBar || inRightBar || inCrossbar) {
                set(x, y, ORANGE);
            }
        }
    }

    return encodePng(size, pixels);
}

/** Write all PWA icons into `<outDir>/pwa/`. Returns the written paths. */
export function writePwaIcons(outDir) {
    const dir = join(outDir, 'pwa');
    mkdirSync(dir, { recursive: true });
    const icons = [
        ['icon-192.png', drawIcon(192)],
        ['icon-512.png', drawIcon(512)],
        ['icon-maskable-512.png', drawIcon(512, 0.3)],
        ['icon-180.png', drawIcon(180)],
    ];
    return icons.map(([name, contents]) => {
        const path = join(dir, name);
        writeFileSync(path, contents);
        return path;
    });
}
