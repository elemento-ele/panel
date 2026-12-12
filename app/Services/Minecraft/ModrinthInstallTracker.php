<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Support\Collection;
use Pterodactyl\Models\MinecraftModrinthInstall;
use Pterodactyl\Models\Server;

/**
 * Records every Modrinth install the panel performs (including required
 * dependencies) so installed lists can show real versions and the update
 * checker has something truthful to compare against.
 */
class ModrinthInstallTracker
{
    public const array TYPES = ['plugin', 'mod', 'modpack', 'datapack', 'resourcepack'];

    /**
     * Record (or refresh) one installed Modrinth version + its primary file.
     *
     * @param  array<string, mixed>  $version  Modrinth version payload
     * @param  array<string, mixed>  $file  primary file of that version
     */
    public function record(
        Server $server,
        string $type,
        array $version,
        array $file,
        string $filename,
        ?string $directory,
        ?string $loader,
        ?string $gameVersion,
        ?string $projectTitle = null,
        ?string $projectSlug = null,
    ): MinecraftModrinthInstall {
        return MinecraftModrinthInstall::query()->updateOrCreate(
            [
                'server_id' => $server->id,
                'type' => $type,
                'project_id' => (string) ($version['project_id'] ?? ''),
            ],
            [
                'project_slug' => $projectSlug,
                'project_title' => $projectTitle,
                'version_id' => (string) ($version['id'] ?? ''),
                'version_number' => isset($version['version_number']) ? (string) $version['version_number'] : null,
                'version_date' => $version['date_published'] ?? null,
                'filename' => $filename,
                'directory' => $directory,
                'loader' => $loader,
                'game_version' => $gameVersion,
                'file_url' => isset($file['url']) ? (string) $file['url'] : null,
                'sha1' => $file['hashes']['sha1'] ?? null,
                'sha512' => $file['hashes']['sha512'] ?? null,
            ],
        );
    }

    /** @return Collection<int, MinecraftModrinthInstall> */
    public function forServer(Server $server, ?string $type = null): Collection
    {
        return MinecraftModrinthInstall::query()
            ->where('server_id', $server->id)
            ->when($type !== null, fn ($query) => $query->where('type', $type))
            ->orderBy('filename')
            ->get();
    }

    public function find(Server $server, string $type, string $filename): ?MinecraftModrinthInstall
    {
        return MinecraftModrinthInstall::query()
            ->where('server_id', $server->id)
            ->where('type', $type)
            ->where('filename', $filename)
            ->first();
    }

    public function forget(Server $server, string $type, ?string $filename = null): void
    {
        MinecraftModrinthInstall::query()
            ->where('server_id', $server->id)
            ->where('type', $type)
            ->when($filename !== null, fn ($query) => $query->where('filename', $filename))
            ->delete();
    }

    /**
     * Merge a real Wings file listing with tracking rows. Files without a
     * row are reported untracked with a null version — unknown, not faked.
     * Tracking rows whose file vanished from Wings are not listed.
     *
     * @param  list<array{name: string, size: int|null, modified_at: string|null}>  $files
     * @return list<array<string, mixed>>
     */
    public function mergeInstalled(Server $server, string $type, array $files): array
    {
        $tracked = $this->forServer($server, $type)->keyBy('filename');

        return array_map(function (array $file) use ($tracked): array {
            $row = $tracked->get($file['name']);

            return [
                ...$file,
                'tracked' => $row !== null,
                'tracking_id' => $row?->id,
                'project_id' => $row?->project_id,
                'project_title' => $row?->project_title,
                'version_id' => $row?->version_id,
                'version_number' => $row?->version_number,
                'loader' => $row?->loader,
                'game_version' => $row?->game_version,
            ];
        }, $files);
    }
}
