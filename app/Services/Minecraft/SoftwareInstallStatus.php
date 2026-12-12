<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Support\Facades\Cache;
use Pterodactyl\Models\Server;

/**
 * Visible state of a queued software install, so the UI can poll instead of
 * holding one HTTP request open for a multi-minute download + swap (which
 * proxy/FPM timeouts used to kill after the jar was staged, before the swap).
 */
class SoftwareInstallStatus
{
    /** @param array<string, mixed> $status */
    public static function put(Server $server, array $status): void
    {
        Cache::put(self::key($server), [...$status, 'updated_at' => now()->toIso8601String()], now()->addHours(2));
    }

    /** @return array<string, mixed>|null */
    public static function get(Server $server): ?array
    {
        $status = Cache::get(self::key($server));

        return is_array($status) ? $status : null;
    }

    private static function key(Server $server): string
    {
        return 'minecraft:software-install:'.$server->id;
    }
}
