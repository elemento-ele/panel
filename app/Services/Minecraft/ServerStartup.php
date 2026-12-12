<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Support\Facades\Log;
use Pterodactyl\Facades\Daemon;
use Pterodactyl\Models\Server;
use Throwable;

/**
 * Changes a server's startup command for loader/BuildTools bootstraps.
 *
 * Wings reads the startup command from the panel, so updating the model is
 * the source of truth; a daemon sync is sent best-effort so a running node
 * picks it up without waiting. Callers must gate this behind the
 * startup.update permission and record the previous command for rollback.
 */
class ServerStartup
{
    public function update(Server $server, string $startup): void
    {
        $server->forceFill(['startup' => $startup])->save();

        try {
            Daemon::server($server)->sync();
        } catch (Throwable $exception) {
            // The panel record is already correct and Wings re-reads it on
            // start; a failed sync must not fail the install.
            Log::warning('Could not sync startup change to Wings', [
                'server_id' => $server->id,
                'error' => $exception->getMessage(),
            ]);
        }
    }
}
