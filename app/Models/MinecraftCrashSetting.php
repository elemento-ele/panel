<?php

declare(strict_types=1);

namespace Pterodactyl\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Crash auto-restart settings + watcher state for one server. */
#[Fillable([
    'server_id', 'enabled', 'max_restarts_per_hour', 'backoff_seconds',
    'last_state', 'intentional_stop_until', 'restart_count',
    'restart_window_started_at', 'last_crash_at', 'last_restart_at',
    'pending_restart_at',
])]
class MinecraftCrashSetting extends Model
{
    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'enabled' => 'boolean',
            'max_restarts_per_hour' => 'integer',
            'backoff_seconds' => 'integer',
            'restart_count' => 'integer',
            'intentional_stop_until' => 'datetime',
            'restart_window_started_at' => 'datetime',
            'last_crash_at' => 'datetime',
            'last_restart_at' => 'datetime',
            'pending_restart_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Server, $this> */
    public function server(): BelongsTo
    {
        return $this->belongsTo(Server::class);
    }
}
