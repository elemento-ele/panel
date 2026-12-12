import { expect, it } from 'vitest';
import { monacoLanguageForMime } from './languages';

it('maps the panel MIME types to Monaco language ids', () => {
    expect(monacoLanguageForMime('text/x-yaml')).toBe('yaml');
    expect(monacoLanguageForMime('application/json')).toBe('json');
    expect(monacoLanguageForMime('text/x-properties')).toBe('ini');
    expect(monacoLanguageForMime('application/typescript')).toBe('typescript');
    expect(monacoLanguageForMime('text/x-sh')).toBe('shell');
});

it('falls back to plain text for unregistered languages', () => {
    expect(monacoLanguageForMime('text/plain')).toBe('plaintext');
    expect(monacoLanguageForMime('text/x-nginx-conf')).toBe('plaintext');
    expect(monacoLanguageForMime('application/octet-stream')).toBe('plaintext');
});
