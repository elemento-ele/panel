<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

/**
 * Minimal server.properties reader/writer that preserves every other line
 * exactly (comments, order, spacing) when one key changes.
 */
class ServerProperties
{
    /** Decoded value of a key (unicode escapes resolved), or null. */
    public static function get(string $content, string $key): ?string
    {
        foreach (preg_split('/\r\n|\r|\n/', $content) ?: [] as $line) {
            if (preg_match('/^\s*'.preg_quote($key, '/').'\s*=(.*)$/', $line, $match) === 1) {
                return self::decode(trim($match[1]));
            }
        }

        return null;
    }

    /**
     * Replace (or append) one key, leaving all other lines untouched.
     * The value is stored with § as a unicode escape, the way vanilla
     * Minecraft itself writes server.properties.
     */
    public static function set(string $content, string $key, string $value): string
    {
        $encoded = $key.'='.self::encode($value);
        $lines = preg_split('/(?<=\n)/', $content) ?: [];
        foreach ($lines as $index => $line) {
            if (preg_match('/^\s*'.preg_quote($key, '/').'\s*=/', $line) === 1) {
                $lines[$index] = $encoded.(str_ends_with($line, "\n") ? "\n" : '');

                return implode('', $lines);
            }
        }

        return rtrim($content, "\n").($content === '' ? '' : "\n").$encoded."\n";
    }

    /** Remove every line for a key, leaving all other lines untouched. */
    public static function remove(string $content, string $key): string
    {
        $lines = preg_split('/(?<=\n)/', $content) ?: [];

        return implode('', array_filter(
            $lines,
            fn (string $line): bool => preg_match('/^\s*'.preg_quote($key, '/').'\s*=/', $line) !== 1,
        ));
    }

    /** World folder from level-name, defaulting to "world" like vanilla. */
    public static function levelName(?string $content): string
    {
        $name = $content === null ? null : self::get($content, 'level-name');
        if ($name !== null && preg_match('#^[A-Za-z0-9._-]+$#', trim($name)) === 1) {
            return trim($name);
        }

        return 'world';
    }

    /** Resolve \uXXXX escapes (and \\n line breaks) for display/editing. */
    public static function decode(string $value): string
    {
        $decoded = preg_replace_callback(
            '/\\\\u([0-9a-fA-F]{4})/',
            fn (array $match): string => mb_chr((int) hexdec($match[1]), 'UTF-8'),
            $value,
        ) ?? $value;

        return str_replace('\\n', "\n", $decoded);
    }

    /** Encode a value for server.properties: § and newlines escaped. */
    public static function encode(string $value): string
    {
        $value = str_replace(["\r\n", "\r", "\n"], '\\n', $value);

        return str_replace('§', '\\u00A7', $value);
    }
}
