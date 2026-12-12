<?php

declare(strict_types=1);

namespace Pterodactyl\Actions\Servers;

use Pterodactyl\Contracts\Servers\ReadsLiveServerState;
use Pterodactyl\Data\ServerState;
use Pterodactyl\Facades\Daemon;
use Pterodactyl\Models\Server;

final readonly class ReadLiveServerState implements ReadsLiveServerState
{
    public function read(Server $server): ServerState
    {
        return ServerState::fromDaemon(Daemon::server($server)->details());
    }
}
