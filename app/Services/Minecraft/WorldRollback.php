<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Pterodactyl\Contracts\Backups\RestoresBackups;
use Pterodactyl\Models\Backup;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * World rollback: previous world folders kept aside by world installs
 * (<level>-backup-YYYYMMDDHHMMSS) plus completed panel backups, listed
 * from the real Wings directory and backup records.
 *
 * Restoring a previous folder validates level.dat, optionally starts a
 * panel backup, moves the current world aside (kept as a new previous
 * folder unless the user asked to delete it), then moves the chosen
 * folder into place. Restoring a panel backup goes through the panel's
 * real backup restore, which replaces all server files, not just the
 * world — the UI says so.
 */
class WorldRollback
{
    /** Folders that are never a previous world, whatever they contain. */
    private const array PROTECTED = ['plugins', 'mods', 'config', 'libraries', 'logs', 'cache', 'versions', 'datapacks'];

    public function __construct(
        private MinecraftInstaller $installer,
        private RestoresBackups $restores,
    ) {}

    /**
     * Previous worlds + completed backups + the current level name.
     *
     * @return array{current_world: string, previous: list<array{name: string, modified_at: string|null, saved_at: string|null}>, backups: list<array{uuid: string, name: string, bytes: int, created_at: string|null}>}
     */
    public function index(Server $server): array
    {
        $levelName = $this->levelName($server);
        $previous = [];

        foreach ($this->installer->listDirectory($server, '/') as $entry) {
            $name = (string) ($entry['name'] ?? '');
            if (! $this->isPreviousWorldName($name, $levelName)) {
                continue;
            }
            if (! $this->hasLevelDat($server, $name)) {
                continue;
            }
            $previous[] = [
                'name' => $name,
                'modified_at' => $entry['modified'] ?? null,
                'saved_at' => $this->savedAt($name),
            ];
        }
        // Newest first; the timestamp suffix sorts correctly as text.
        usort($previous, fn (array $a, array $b): int => strcmp($b['name'], $a['name']));

        $backups = $server->backups()
            ->where('is_successful', true)
            ->whereNotNull('completed_at')
            ->orderByDesc('created_at')
            ->limit(50)
            ->get()
            ->map(fn (Backup $backup): array => [
                'uuid' => $backup->uuid,
                'name' => $backup->name,
                'bytes' => (int) $backup->bytes,
                'created_at' => $backup->created_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        return ['current_world' => $levelName, 'previous' => $previous, 'backups' => array_values($backups)];
    }

    /**
     * Restore one previous world folder. The caller wraps this in the
     * power guard so the server is stopped during the swap.
     *
     * @return array{world: string, restored_from: string, previous_world_backup: string|null, backup: string|null, deleted_current: bool}
     */
    public function restoreFolder(Server $server, string $folder, bool $backup, bool $deleteCurrentAfter): array
    {
        $levelName = $this->levelName($server);
        $folder = MinecraftInstaller::safeFilename($folder);
        throw_unless(
            $this->isPreviousWorldName($folder, $levelName),
            HttpException::class,
            422,
            'That folder is not a previous world kept by a world install, so it cannot be restored here.'
        );
        throw_unless(
            $this->hasLevelDat($server, $folder),
            HttpException::class,
            422,
            'That folder has no level.dat, so it is not a Minecraft world. Nothing was changed.'
        );

        $backupName = $backup ? $this->installer->backup($server, 'world rollback') : null;

        $rootNames = array_column($this->installer->listDirectory($server, '/'), 'name');
        throw_unless(in_array($folder, $rootNames, true), HttpException::class, 404, 'That previous world folder no longer exists.');

        $movedAside = null;
        if (in_array($levelName, $rootNames, true)) {
            $movedAside = $levelName.'-backup-'.now()->format('YmdHis');
            $this->installer->renameFiles($server, '/', [['from' => $levelName, 'to' => $movedAside]]);
        }

        try {
            $this->installer->renameFiles($server, '/', [['from' => $folder, 'to' => $levelName]]);
        } catch (Throwable $exception) {
            // Put the current world back; never leave the server worldless.
            if ($movedAside !== null) {
                try {
                    $this->installer->renameFiles($server, '/', [['from' => $movedAside, 'to' => $levelName]]);
                } catch (Throwable) {
                    // Best effort; the original error is surfaced.
                }
            }

            throw new HttpException(502, 'World restore failed, current world kept: '.$exception->getMessage());
        }

        throw_unless(
            $this->hasLevelDat($server, $levelName),
            HttpException::class,
            502,
            'World restore could not be verified (no level.dat in '.$levelName.'). Check Files before starting.'
        );

        $deletedCurrent = false;
        if ($deleteCurrentAfter && $movedAside !== null) {
            $this->installer->deleteFiles($server, '/', [$movedAside]);
            $deletedCurrent = true;
        }

        return [
            'world' => $levelName,
            'restored_from' => $folder,
            'previous_world_backup' => $deletedCurrent ? null : $movedAside,
            'backup' => $backupName,
            'deleted_current' => $deletedCurrent,
        ];
    }

    /** Delete one previous world folder (never the current world). */
    public function deletePrevious(Server $server, string $folder): void
    {
        $levelName = $this->levelName($server);
        $folder = MinecraftInstaller::safeFilename($folder);
        throw_unless(
            $this->isPreviousWorldName($folder, $levelName) && $this->hasLevelDat($server, $folder),
            HttpException::class,
            422,
            'Only previous world folders kept by a world install can be deleted here.'
        );

        $this->installer->deleteFiles($server, '/', [$folder]);
    }

    /**
     * Restore a completed panel backup (all server files). Starts a fresh
     * backup first when asked and the limit allows; the restore itself is
     * asynchronous on Wings, so the caller must not auto-restart.
     *
     * @return array{backup: string, backup_before: string|null}
     */
    public function restoreBackup(Server $server, string $uuid, User $user, bool $backupFirst): array
    {
        $backup = $server->backups()->where('uuid', $uuid)->first();
        throw_if($backup === null, HttpException::class, 404, 'That backup does not belong to this server.');
        throw_unless(
            $backup->is_successful && $backup->completed_at !== null,
            HttpException::class,
            422,
            'That backup did not complete successfully, so it cannot be restored.'
        );

        $backupBefore = $backupFirst ? $this->installer->backup($server, 'backup restore') : null;
        $this->restores->restore($server, $backup, $user, truncate: true);

        return ['backup' => $backup->name, 'backup_before' => $backupBefore];
    }

    /** Previous worlds are exactly what world installs move aside. */
    public function isPreviousWorldName(string $name, string $levelName): bool
    {
        if ($name === '' || $name === $levelName || str_starts_with($name, '.')
            || in_array(mb_strtolower($name), self::PROTECTED, true)) {
            return false;
        }

        return preg_match('/^'.preg_quote($levelName, '/').'-backup-\d{14}$/', $name) === 1;
    }

    private function hasLevelDat(Server $server, string $folder): bool
    {
        foreach ($this->installer->listDirectory($server, '/'.$folder) as $child) {
            if (($child['name'] ?? '') === 'level.dat' && ($child['file'] ?? true)) {
                return true;
            }
        }

        return false;
    }

    private function savedAt(string $name): ?string
    {
        if (preg_match('/-backup-(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/', $name, $m) !== 1) {
            return null;
        }

        return "{$m[1]}-{$m[2]}-{$m[3]}T{$m[4]}:{$m[5]}:{$m[6]}";
    }

    private function levelName(Server $server): string
    {
        return ServerProperties::levelName($this->installer->readFile($server, '/server.properties'));
    }
}
