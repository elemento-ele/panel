<?php

declare(strict_types=1);

namespace Pterodactyl\Contracts\Servers;

use Pterodactyl\Data\ServerState;
use Pterodactyl\Exceptions\Http\Connection\DaemonConnectionException;
use Pterodactyl\Models\Server;

interface ReadsLiveServerState
{
    /**
     * Return the live state straight from Wings, bypassing the resources
     * cache. Installers polling for "stopped" must not act on a stale
     * reading, so this always asks the daemon.
     *
     * @throws DaemonConnectionException
     */
    public function read(Server $server): ServerState;
}
