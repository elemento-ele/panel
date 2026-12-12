<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Player name / IP validation and UUID resolution for the player, access
 * list and LuckPerms pages. Names are validated before they ever reach a
 * console command, so a name can never smuggle a second command or flag.
 */
class PlayerIdentity
{
    public const string NAME_PATTERN = '/^[A-Za-z0-9_]{3,16}$/';

    public static function assertName(mixed $name): string
    {
        $name = is_string($name) ? trim($name) : '';
        throw_unless(
            preg_match(self::NAME_PATTERN, $name) === 1,
            HttpException::class,
            422,
            'Player names are 3–16 letters, numbers or underscores.'
        );

        return $name;
    }

    public static function assertIp(mixed $ip): string
    {
        $ip = is_string($ip) ? trim($ip) : '';
        throw_unless(
            filter_var($ip, FILTER_VALIDATE_IP) !== false,
            HttpException::class,
            422,
            'Enter a valid IPv4 or IPv6 address.'
        );

        return $ip;
    }

    /** Free-text command argument (kick/ban reason): one line, bounded. */
    public static function reason(mixed $reason): string
    {
        $reason = is_string($reason) ? trim((string) preg_replace('/[\x00-\x1F\x7F]+/', ' ', $reason)) : '';

        return mb_substr($reason, 0, 100);
    }

    /** Vanilla offline-mode UUID: MD5 version-3 of "OfflinePlayer:{name}". */
    public static function offlineUuid(string $name): string
    {
        $hash = md5('OfflinePlayer:'.$name);
        $hash[12] = '3';
        $hash[16] = dechex((hexdec($hash[16]) & 0x3) | 0x8);

        return self::dashed($hash);
    }

    public static function dashed(string $hex): string
    {
        return implode('-', [
            mb_substr($hex, 0, 8), mb_substr($hex, 8, 4), mb_substr($hex, 12, 4),
            mb_substr($hex, 16, 4), mb_substr($hex, 20, 12),
        ]);
    }

    /**
     * Real UUID for a name. Online-mode servers use the Mojang account UUID
     * (GET https://api.mojang.com/users/profiles/minecraft/{name}, verified
     * against the Minecraft Wiki Mojang API page); offline-mode servers
     * derive a version-3 UUID from "OfflinePlayer:{name}" exactly like the
     * vanilla server does, so offline JSON edits match what it expects.
     *
     * @return array{uuid: string, name: string}
     */
    public function resolve(string $name, bool $onlineMode): array
    {
        $name = self::assertName($name);

        if (! $onlineMode) {
            return ['uuid' => self::offlineUuid($name), 'name' => $name];
        }

        try {
            $response = Http::withUserAgent((string) config('minecraft.user_agent'))
                ->connectTimeout(5)->timeout(10)
                ->get('https://api.mojang.com/users/profiles/minecraft/'.rawurlencode($name));
        } catch (Throwable) {
            throw new HttpException(502, 'Could not reach Mojang to look up that player. Try again, or start the server and use the online action instead.');
        }

        if ($response->status() === 404 || $response->status() === 204) {
            throw new HttpException(422, 'No Minecraft account named '.$name.' exists, so it cannot be added while the server is offline.');
        }
        throw_unless($response->successful(), HttpException::class, 502, 'Mojang lookup failed (HTTP '.$response->status().'). Try again in a minute.');

        $id = $response->json('id', '');
        $id = is_string($id) ? $id : '';
        throw_unless(preg_match('/^[0-9a-fA-F]{32}$/', $id) === 1, HttpException::class, 502, 'Mojang returned an unexpected answer for that player.');

        return [
            'uuid' => self::dashed(mb_strtolower($id)),
            'name' => is_string($response->json('name')) && $response->json('name') !== '' ? $response->json('name') : $name,
        ];
    }
}
