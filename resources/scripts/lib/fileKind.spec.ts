import { describe, expect, it } from 'vitest';
import {
    MAX_EDITABLE_FILE_BYTES,
    editorBlockForFile,
    isBinaryFilename,
    isBinaryMimetype,
    isFileTooLargeError,
} from './fileKind';

describe('isBinaryFilename', () => {
    it('flags jars and other binaries by extension, case-insensitively', () => {
        expect(isBinaryFilename('paper.jar')).toBe(true);
        expect(isBinaryFilename('/plugins/LuckPerms.JAR')).toBe(true);
        expect(isBinaryFilename('world.zip')).toBe(true);
        expect(isBinaryFilename('icon.png')).toBe(true);
        expect(isBinaryFilename('region/r.0.0.mca')).toBe(true);
    });

    it('leaves text files and extensionless names editable', () => {
        expect(isBinaryFilename('server.properties')).toBe(false);
        expect(isBinaryFilename('config.yml')).toBe(false);
        expect(isBinaryFilename('logo.svg')).toBe(false);
        expect(isBinaryFilename('Dockerfile')).toBe(false);
        expect(isBinaryFilename('.gitignore')).toBe(false);
    });
});

describe('isBinaryMimetype', () => {
    it('flags the real jar mimetype the old check missed', () => {
        expect(isBinaryMimetype('application/java-archive')).toBe(true);
        expect(isBinaryMimetype('image/png')).toBe(true);
        expect(isBinaryMimetype('application/octet-stream')).toBe(true);
    });

    it('leaves text and svg alone', () => {
        expect(isBinaryMimetype('text/plain')).toBe(false);
        expect(isBinaryMimetype('image/svg+xml')).toBe(false);
        expect(isBinaryMimetype('')).toBe(false);
        expect(isBinaryMimetype(null)).toBe(false);
    });
});

describe('editorBlockForFile', () => {
    it('blocks a small jar as binary, not as an editor error', () => {
        expect(editorBlockForFile({ name: 'plugin.jar', size: 1024 })).toMatchObject({ reason: 'binary' });
    });

    it('blocks text files over the editable limit', () => {
        expect(editorBlockForFile({ name: 'latest.log', size: MAX_EDITABLE_FILE_BYTES + 1 })).toMatchObject({
            reason: 'too-large',
        });
        expect(editorBlockForFile({ name: 'latest.log', size: MAX_EDITABLE_FILE_BYTES })).toBeNull();
    });

    it('allows a properties file Wings reports as octet-stream (missing mime default)', () => {
        // Production listing shape: Wings sends no mime for .properties and the
        // panel defaults it to application/octet-stream. That must not block
        // the editor — server.properties is the file people open most.
        expect(
            editorBlockForFile({ name: 'server.properties', size: 1187, mimetype: 'application/octet-stream' })
        ).toBeNull();
        expect(editorBlockForFile({ name: 'eula.txt', size: 180, mimetype: 'application/octet-stream' })).toBeNull();
        expect(
            editorBlockForFile({ name: 'paper-global.yml', size: 4096, mimetype: 'application/octet-stream' })
        ).toBeNull();
        // Unknown names with a binary mime, and jars, stay blocked.
        expect(editorBlockForFile({ name: 'blob', size: 10, mimetype: 'application/octet-stream' })).toMatchObject({
            reason: 'binary',
        });
        expect(
            editorBlockForFile({ name: 'plugin.jar', size: 10, mimetype: 'application/octet-stream' })
        ).toMatchObject({ reason: 'binary' });
        // Oversized text still blocks even with a text name.
        expect(
            editorBlockForFile({
                name: 'server.properties',
                size: MAX_EDITABLE_FILE_BYTES + 1,
                mimetype: 'application/octet-stream',
            })
        ).toMatchObject({ reason: 'too-large' });
    });

    it('allows ordinary config files', () => {
        expect(editorBlockForFile({ name: 'paper-global.yml', size: 4096, mimetype: 'text/yaml' })).toBeNull();
        expect(editorBlockForFile({ name: 'eula.txt' })).toBeNull();
    });
});

describe('isFileTooLargeError', () => {
    it('recognises the backend rejection', () => {
        expect(
            isFileTooLargeError('The file you are attempting to open is too large to view in the file editor.')
        ).toBe(true);
        expect(isFileTooLargeError('Request failed with status code 404.')).toBe(false);
        expect(isFileTooLargeError(null)).toBe(false);
    });
});
