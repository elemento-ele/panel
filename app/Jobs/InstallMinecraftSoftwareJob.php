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
use Pterodactyl\Services\Minecraft\BuildToolsInstaller;
use Pterodactyl\Services\Minecraft\CatalogInstaller;
use Pterodactyl\Services\Minecraft\ServerPowerGuard;
use Pterodactyl\Services\Minecraft\SoftwareInstallStatus;
use Throwable;

/**
 * Runs a Versions install off the HTTP request: checksum download + Wings
 * pull + swap takes minutes, and a Spigot BuildTools compile takes
 * 10–30 minutes. Holding the request open let proxy/FPM timeouts kill it
 * after staging, before the swap. Status is polled by the UI.
 *
 * The server is stopped for the swap and restarted afterwards when it was
 * online (ServerPowerGuard); a failed install leaves it stopped with a
 * manual-start note in the error.
 */
#[DeleteWhenMissingModels]
class InstallMinecraftSoftwareJob implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    /** BuildTools compiles can take half an hour; leave headroom. */
    public int $timeout = 5400;

    /** @param array{url: string, build: string|null, checksum: array{algo: string, hash: string}|null, game_version: string|null, proxy: bool, buildtools?: bool} $resolved */
    public function __construct(
        #[WithoutRelations]
        public readonly Server $server,
        public readonly string $software,
        public readonly string $version,
        public readonly array $resolved,
        public readonly string $jar,
        public readonly bool $backup,
        public readonly bool $canChangeStartup = false,
    ) {}

    public function uniqueId(): string
    {
        return 'minecraft-software-install:'.$this->server->uuid;
    }

    public function handle(CatalogInstaller $catalog, ServerPowerGuard $power, BuildToolsInstaller $buildTools): void
    {
        $status = function (string $message): void {
            SoftwareInstallStatus::put($this->server, [
                'state' => 'running',
                'software' => $this->software,
                'version' => $this->version,
                'message' => $message,
            ]);
        };
        $status($this->resolved['buildtools'] ?? false
            ? 'Preparing Spigot '.$this->version.' with BuildTools — compiling takes 10–30 minutes…'
            : 'Downloading and installing '.$this->software.' '.$this->version.'…');

        try {
            if ($this->resolved['buildtools'] ?? false) {
                // Compiles while the server keeps running; the guard inside
                // only stops it for the final swap (or the bootstrap setup).
                $result = $buildTools->install($this->server, $this->version, $this->jar, $this->backup, $this->canChangeStartup, $status);
            } else {
                $guarded = $power->run(
                    $this->server,
                    'the '.$this->software.' install',
                    fn (): array => $catalog->installSoftware($this->server, $this->software, $this->version, $this->resolved, $this->jar, $this->backup),
                    $status,
                );
                $result = [...$guarded['result'], 'power' => $guarded['power']];
            }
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
            ->property([
                'software' => $this->software,
                'version' => $this->version,
                'build' => $this->resolved['build'] ?? null,
                'restarted' => $result['power']['restarted'],
            ])->log();

        $powerNote = $result['power']['note'] ?? null;
        SoftwareInstallStatus::put($this->server, [
            'state' => 'done',
            'software' => $this->software,
            'version' => $this->version,
            'jar' => $result['jar'],
            'backup' => $result['backup'],
            'warning' => $result['warning'],
            'power' => $result['power'],
            'message' => $this->software.' '.$this->version.' installed as '.$result['jar'].'.'
                .($powerNote !== null ? ' '.$powerNote : ' Restart the server to apply.'),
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
