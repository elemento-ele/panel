<?php

declare(strict_types=1);

namespace Pterodactyl\Jobs;

use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\Attributes\DeleteWhenMissingModels;
use Illuminate\Queue\Attributes\WithoutRelations;
use Illuminate\Support\Facades\Log;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Minecraft\CatalogInstaller;
use Pterodactyl\Services\Minecraft\SoftwareInstallStatus;
use Throwable;

/**
 * Runs a Versions install off the HTTP request: checksum download + Wings
 * pull + swap takes minutes, and holding the request open let proxy/FPM
 * timeouts kill it after staging, before the swap. Status is polled by UI.
 */
#[DeleteWhenMissingModels]
class InstallMinecraftSoftwareJob implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 1200;

    /** @param array{url: string, build: string|null, checksum: array{algo: string, hash: string}|null, game_version: string|null, proxy: bool} $resolved */
    public function __construct(
        #[WithoutRelations]
        public readonly Server $server,
        public readonly string $software,
        public readonly string $version,
        public readonly array $resolved,
        public readonly string $jar,
        public readonly bool $backup,
    ) {}

    public function uniqueId(): string
    {
        return 'minecraft-software-install:'.$this->server->uuid;
    }

    public function handle(CatalogInstaller $catalog): void
    {
        SoftwareInstallStatus::put($this->server, [
            'state' => 'running',
            'software' => $this->software,
            'version' => $this->version,
            'message' => 'Downloading and installing '.$this->software.' '.$this->version.'…',
        ]);

        try {
            $result = $catalog->installSoftware($this->server, $this->software, $this->version, $this->resolved, $this->jar, $this->backup);
        } catch (Throwable $exception) {
            Log::warning('Minecraft software install failed', [
                'server_id' => $this->server->id,
                'software' => $this->software,
                'version' => $this->version,
                'error' => $exception->getMessage(),
            ]);
            SoftwareInstallStatus::put($this->server, [
                'state' => 'error',
                'software' => $this->software,
                'version' => $this->version,
                'message' => $exception->getMessage(),
            ]);

            return;
        }

        Activity::event('server:minecraft.version-install')->subject($this->server)
            ->property(['software' => $this->software, 'version' => $this->version, 'build' => $this->resolved['build'] ?? null])->log();

        SoftwareInstallStatus::put($this->server, [
            'state' => 'done',
            'software' => $this->software,
            'version' => $this->version,
            'jar' => $result['jar'],
            'backup' => $result['backup'],
            'warning' => $result['warning'],
            'message' => $this->software.' '.$this->version.' installed as '.$result['jar'].'. Restart the server to apply.',
        ]);
    }

    public function failed(Throwable $exception): void
    {
        SoftwareInstallStatus::put($this->server, [
            'state' => 'error',
            'software' => $this->software,
            'version' => $this->version,
            'message' => 'Install failed: '.$exception->getMessage(),
        ]);
    }
}
