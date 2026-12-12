<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Minecraft Java Server List Ping (status protocol, 1.7+): handshake +
 * status request over TCP, JSON response with player count/max and the
 * sample of online names the server chooses to publish. The sample is
 * often capped or hidden by plugins — callers must present it as such,
 * never as a guaranteed full roster.
 */
class ServerListPing
{
    private const int MAX_RESPONSE_BYTES = 1048576;

    /** Handshake packet: id 0, protocol 47, address, port, next state 1 (status). */
    public static function handshake(string $host, int $port): string
    {
        $body = "\x00".self::varInt(47).self::varInt(mb_strlen($host, '8bit')).$host.pack('n', $port).self::varInt(1);

        return self::packet($body);
    }

    public static function packet(string $body): string
    {
        return self::varInt(mb_strlen($body, '8bit')).$body;
    }

    public static function varInt(int $value): string
    {
        $out = '';
        do {
            $byte = $value & 0x7F;
            $value = ($value >> 7) & (PHP_INT_MAX >> 6);
            $out .= chr($value > 0 ? $byte | 0x80 : $byte);
        } while ($value > 0);

        return $out;
    }

    /**
     * Parse a status response payload (packet id + JSON string).
     *
     * @return array{online: int, max: int, sample: list<array{name: string, id: string|null}>, version: string|null, motd: string|null}
     */
    public static function parseStatus(string $payload): array
    {
        $offset = 0;
        $packetId = self::decodeVarInt($payload, $offset);
        throw_unless($packetId === 0, HttpException::class, 502, 'The game port answered with an unexpected packet.');
        $jsonLength = self::decodeVarInt($payload, $offset);
        $json = mb_substr($payload, $offset, $jsonLength, '8bit');
        $data = json_decode($json, true);
        throw_unless(is_array($data), HttpException::class, 502, 'The game port status response was not valid JSON.');

        $players = is_array($data['players'] ?? null) ? $data['players'] : [];
        $sample = [];
        foreach (is_array($players['sample'] ?? null) ? $players['sample'] : [] as $entry) {
            if (is_array($entry) && is_string($entry['name'] ?? null)
                && preg_match(PlayerIdentity::NAME_PATTERN, $entry['name']) === 1) {
                $sample[] = [
                    'name' => $entry['name'],
                    'id' => is_string($entry['id'] ?? null) ? $entry['id'] : null,
                ];
            }
        }

        return [
            'online' => is_numeric($players['online'] ?? null) ? (int) $players['online'] : 0,
            'max' => is_numeric($players['max'] ?? null) ? (int) $players['max'] : 0,
            'sample' => $sample,
            'version' => is_array($data['version'] ?? null) && is_string($data['version']['name'] ?? null) ? $data['version']['name'] : null,
            'motd' => self::flattenDescription($data['description'] ?? null),
        ];
    }

    /** Chat-component description (string or {text, extra[]}) to plain text. */
    public static function flattenDescription(mixed $description): ?string
    {
        if (is_string($description)) {
            return $description === '' ? null : $description;
        }
        if (! is_array($description)) {
            return null;
        }
        $text = is_string($description['text'] ?? null) ? $description['text'] : '';
        foreach (is_array($description['extra'] ?? null) ? $description['extra'] : [] as $extra) {
            $text .= self::flattenDescription($extra) ?? '';
        }

        return $text === '' ? null : $text;
    }

    /**
     * @return array{online: int, max: int, sample: list<array{name: string, id: string|null}>, version: string|null, motd: string|null}
     */
    public function query(string $host, int $port, float $timeoutSeconds = 3.0): array
    {
        $socket = @stream_socket_client(
            'tcp://'.$host.':'.$port,
            $errno,
            $errstr,
            $timeoutSeconds,
            STREAM_CLIENT_CONNECT,
        );
        if ($socket === false) {
            throw new HttpException(502, 'Could not reach the game port at '.$host.':'.$port.' from the panel ('.trim((string) $errstr).'). The server may still be starting, or the port is not reachable from the panel host.');
        }

        try {
            stream_set_timeout($socket, (int) ceil($timeoutSeconds));
            fwrite($socket, self::handshake($host, $port).self::packet("\x00"));

            $length = self::readVarInt($socket);
            throw_if($length <= 0 || $length > self::MAX_RESPONSE_BYTES, HttpException::class, 502, 'The game port answered with an invalid status response.');
            $payload = self::readExact($socket, $length);
        } finally {
            fclose($socket);
        }

        return self::parseStatus($payload);
    }

    /** @param resource $socket */
    private static function readVarInt($socket): int
    {
        $value = 0;
        for ($i = 0; $i < 5; $i++) {
            $byte = fread($socket, 1);
            if ($byte === false || $byte === '') {
                throw new HttpException(502, 'The game port closed the connection without a status response.');
            }
            $value |= (ord($byte) & 0x7F) << (7 * $i);
            if ((ord($byte) & 0x80) === 0) {
                return $value;
            }
        }

        throw new HttpException(502, 'The game port answered with an invalid status response.');
    }

    /** @param resource $socket */
    private static function readExact($socket, int $length): string
    {
        $data = '';
        while (mb_strlen($data, '8bit') < $length) {
            $chunk = fread($socket, max(1, $length - mb_strlen($data, '8bit')));
            if ($chunk === false || $chunk === '') {
                throw new HttpException(502, 'The game port status response was cut short.');
            }
            $data .= $chunk;
        }

        return $data;
    }

    private static function decodeVarInt(string $payload, int &$offset): int
    {
        $value = 0;
        for ($i = 0; $i < 5; $i++) {
            throw_unless(isset($payload[$offset]), HttpException::class, 502, 'The game port status response was cut short.');
            $byte = ord($payload[$offset++]);
            $value |= ($byte & 0x7F) << (7 * $i);
            if (($byte & 0x80) === 0) {
                return $value;
            }
        }

        throw new HttpException(502, 'The game port answered with an invalid status response.');
    }
}
