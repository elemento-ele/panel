<?php

declare(strict_types=1);

namespace Pterodactyl\Console\Commands\Server;

use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Pterodactyl\Services\Minecraft\CrashWatch;

#[Description('Poll Wings for crashed servers with crash auto-restart enabled and restart them within their limits.')]
#[Signature('minecraft:crash-watch')]
class CrashWatchCommand extends Command
{
    public function handle(CrashWatch $watch): int
    {
        $checked = $watch->pollAll();
        $this->line("Crash watch checked {$checked} server(s).");

        return 0;
    }
}
