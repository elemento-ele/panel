<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Support\Facades\Http;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;
use ZipArchive;

/**
 * Real Modrinth installs. Plugin/mod jars and modpack files are pulled onto
 * Wings from cdn.modrinth.com; nothing is reported installed unless the pull
 * (foreground) succeeded.
 */
class CatalogInstaller
{
    private const array MRPACK_DOWNLOAD_HOSTS = ['cdn.modrinth.com', 'github.com', 'raw.githubusercontent.com', 'gitlab.com'];

    private const int MAX_OVERRIDE_BYTES = 268435456; // 256 MiB of overrides per pack

    private LoaderInstaller $loaders;

    public function __construct(
        private ModrinthClient $modrinth,
        private MinecraftInstaller $installer,
        private ModrinthInstallTracker $tracker,
        ?LoaderInstaller $loaders = null,
    ) {
        $this->loaders = $loaders ?? new LoaderInstaller($installer, new ServerStartup);
    }

    /**
     * Install a plugin/mod version plus its required dependencies.
     *
     * @return array{installed: list<string>, backup: string|null, directory: string}
     */
    public function installJar(Server $server, string $type, string $versionId, ?string $loader, ?string $gameVersion, bool $backup): array
    {
        $directory = $type === 'plugin' ? '/plugins' : '/mods';
        $this->installer->ensureDirectory($server, trim($directory, '/'));

        $plan = [];
        $this->resolveVersion($versionId, $type, $loader, $gameVersion, $plan, []);

        $backupName = $backup ? $this->installer->backup($server, $type.' install') : null;

        $installed = [];
        foreach ($plan as $version) {
            $file = ModrinthClient::primaryFile($version, 'jar');
            throw_if($file === null, HttpException::class, 422, 'That version has no downloadable jar for a server.');
            $filename = MinecraftInstaller::safeFilename((string) $file['filename']);
            $this->installer->pullFile($server, (string) $file['url'], $directory, $filename);
            $this->tracker->record($server, $type, $version, $file, $filename, $directory, $loader, $gameVersion);
            $installed[] = $filename;
        }

        return ['installed' => $installed, 'backup' => $backupName, 'directory' => $directory];
    }

    /**
     * Install server software: verify, back up, pull beside the live jar,
     * then swap. The old jar is moved aside first (Wings rename onto an
     * existing file is not reliable), the swap is verified against a real
     * listing, and any failure restores the old jar and removes staging —
     * a staged-but-not-swapped jar must never be reported as installed.
     *
     * @param  array{url: string, build: string|null, checksum: array{algo: string, hash: string}|null, game_version: string|null, proxy: bool}  $resolved
     * @return array{jar: string, backup: string|null, warning: string|null}
     */
    public function installSoftware(Server $server, string $software, string $version, array $resolved, string $jar, bool $backup): array
    {
        $jar = MinecraftInstaller::safeFilename($jar);
        $this->installer->verifyDownload($resolved['url'], $resolved['checksum'] ?? null);

        $backupName = $backup ? $this->installer->backup($server, $software.' '.$version.' install') : null;

        $staging = '.hostimet-'.$jar;
        $previous = '.hostimet-previous-'.$jar;
        $this->installer->pullFile($server, $resolved['url'], '/', $staging);

        $names = array_column($this->installer->listDirectory($server, '/'), 'name');
        throw_unless(in_array($staging, $names, true), HttpException::class, 502, 'Downloaded jar did not land on the server. Nothing was changed.');

        $movedAside = false;
        try {
            if (in_array($previous, $names, true)) {
                $this->installer->deleteFiles($server, '/', [$previous]);
            }
            if (in_array($jar, $names, true)) {
                $this->installer->renameFiles($server, '/', [['from' => $jar, 'to' => $previous]]);
                $movedAside = true;
            }
            $this->installer->renameFiles($server, '/', [['from' => $staging, 'to' => $jar]]);
        } catch (Throwable $exception) {
            // Restore the old jar if the swap half-happened, drop staging.
            try {
                $now = array_column($this->installer->listDirectory($server, '/'), 'name');
                if ($movedAside && ! in_array($jar, $now, true) && in_array($previous, $now, true)) {
                    $this->installer->renameFiles($server, '/', [['from' => $previous, 'to' => $jar]]);
                }
                if (in_array($staging, $now, true)) {
                    $this->installer->deleteFiles($server, '/', [$staging]);
                }
            } catch (Throwable) {
                // Best effort; the original error is the one to surface.
            }

            throw new HttpException(502, 'Jar swap failed, previous jar kept: '.$exception->getMessage());
        }

        $after = array_column($this->installer->listDirectory($server, '/'), 'name');
        throw_unless(
            in_array($jar, $after, true) && ! in_array($staging, $after, true),
            HttpException::class,
            502,
            'Jar swap could not be verified on the server. Check Files before starting.'
        );
        if (in_array($previous, $after, true)) {
            $this->installer->deleteFiles($server, '/', [$previous]);
        }

        $this->installer->recordSoftware($server, $software, $version, $resolved['build'] ?? null);
        $this->installer->setVariable($server, 'SERVER_JARFILE', $jar);
        if (($resolved['game_version'] ?? null) !== null) {
            $this->installer->setVariable($server, 'MINECRAFT_VERSION', (string) $resolved['game_version']);
        }

        return [
            'jar' => $jar,
            'backup' => $backupName,
            'warning' => $backup && $backupName === null
                ? 'Installed without a backup: the backup could not be started (backup limit is '.(int) ($server->backup_limit ?? 0).').'
                : null,
        ];
    }

    /**
     * Install a Modrinth .mrpack: server files from the index plus overrides,
     * then the loader the pack declares (Fabric/Quilt server jar, or the
     * Forge/NeoForge installer bootstrap — see LoaderInstaller).
     *
     * @return array{installed_files: int, skipped_files: int, overrides: int, backup: string|null, dependencies: array<string, string>, warnings: list<string>, loader: array<string, mixed>|null}
     */
    public function installModpack(Server $server, string $versionId, bool $backup, bool $canChangeStartup = false): array
    {
        $version = $this->modrinth->version($versionId);
        throw_unless(ModrinthClient::serverSafe($version), HttpException::class, 422, 'That modpack is client-only and cannot run on a server.');
        $file = ModrinthClient::primaryFile($version, 'mrpack');
        throw_if($file === null, HttpException::class, 422, 'That modpack version has no .mrpack file.');

        $temp = tempnam(sys_get_temp_dir(), 'hostimet-mrpack-');
        throw_if($temp === false, HttpException::class, 500, 'Could not create a temporary file.');

        try {
            $response = Http::withUserAgent((string) config('minecraft.user_agent'))
                ->connectTimeout(5)->timeout(300)->sink($temp)->get((string) $file['url']);
            throw_unless($response->successful(), HttpException::class, 502, 'Could not download the modpack from Modrinth.');

            $expected = $file['hashes']['sha512'] ?? null;
            if (is_string($expected) && ! hash_equals(mb_strtolower($expected), hash_file('sha512', $temp))) {
                throw new HttpException(502, 'Modpack download failed its sha512 check. Nothing was installed.');
            }

            $zip = new ZipArchive;
            throw_unless($zip->open($temp) === true, HttpException::class, 422, 'That .mrpack is not a readable zip archive.');

            try {
                $indexJson = $zip->getFromName('modrinth.index.json');
                throw_if($indexJson === false, HttpException::class, 422, 'That .mrpack has no modrinth.index.json.');
                $index = json_decode($indexJson, true, 512, JSON_THROW_ON_ERROR);
                throw_unless(is_array($index) && ($index['game'] ?? '') === 'minecraft', HttpException::class, 422, 'That .mrpack is not a Minecraft pack.');

                $dependencies = [];
                foreach (is_array($index['dependencies'] ?? null) ? $index['dependencies'] : [] as $key => $value) {
                    if (is_string($key) && is_string($value)) {
                        $dependencies[$key] = $value;
                    }
                }
                // Loader plan + Java gate before touching any files, so an
                // incompatible pack fails with the old mods still in place.
                $loaderPlan = $this->loaders->plan($dependencies);
                if ($loaderPlan !== null) {
                    $this->loaders->assertJava($server, $loaderPlan['minecraft']);
                }

                $backupName = $backup ? $this->installer->backup($server, 'modpack install') : null;

                // Clean old mods so jars from a previous pack cannot conflict.
                $oldMods = array_column($this->installer->installedJars($server, '/mods'), 'name');
                $this->installer->deleteFiles($server, '/mods', $oldMods);
                $this->tracker->forget($server, 'mod');

                $installed = 0;
                $skipped = 0;
                foreach (is_array($index['files'] ?? null) ? $index['files'] : [] as $entry) {
                    if (! is_array($entry)) {
                        continue;
                    }
                    $env = is_array($entry['env'] ?? null) ? $entry['env'] : [];
                    $path = MinecraftInstaller::safePath((string) ($entry['path'] ?? ''));
                    if (($env['server'] ?? 'required') === 'unsupported'
                        || str_starts_with($path, 'resourcepacks/')
                        || str_starts_with($path, 'shaderpacks/')) {
                        $skipped++;

                        continue;
                    }
                    $url = $this->mrpackDownloadUrl($entry);
                    if ($url === null) {
                        $skipped++;

                        continue;
                    }
                    $directory = '/'.trim(dirname($path), '.');
                    $this->ensurePath($server, $directory);
                    $this->installer->pullFile($server, $url, $directory === '/.' ? '/' : $directory, basename($path));
                    $installed++;
                }

                $overrides = $this->extractOverrides($server, $zip);

                if (isset($dependencies['minecraft'])) {
                    $this->installer->setVariable($server, 'MINECRAFT_VERSION', $dependencies['minecraft']);
                }

                $this->tracker->record(
                    $server, 'modpack', $version, $file,
                    MinecraftInstaller::safeFilename((string) $file['filename']), '/mods',
                    null, $dependencies['minecraft'] ?? null,
                );

                // The loader jar is not inside the pack; install the one
                // the pack declares. A loader failure is reported as a
                // warning with the real reason — the pack files are already
                // in, and claiming the loader worked would be fake.
                $warnings = [];
                $loaderResult = null;
                if ($loaderPlan !== null) {
                    try {
                        $loaderResult = $this->loaders->install($server, $loaderPlan, $canChangeStartup);
                        $warnings[] = $loaderResult['message'];
                    } catch (Throwable $exception) {
                        $warnings[] = 'Pack files installed, but the '.$loaderPlan['loader'].' loader '.$loaderPlan['version'].' could not be installed: '.$exception->getMessage().' Install the loader before starting the server.';
                    }
                }

                return [
                    'installed_files' => $installed,
                    'skipped_files' => $skipped,
                    'overrides' => $overrides,
                    'backup' => $backupName,
                    'dependencies' => $dependencies,
                    'warnings' => $warnings,
                    'loader' => $loaderResult,
                ];
            } finally {
                $zip->close();
            }
        } finally {
            @unlink($temp);
        }
    }

    /**
     * Install a world zip that is already on the server (uploaded or pulled):
     * validate level.dat, back up, swap folders. Returns the world folder used.
     *
     * @return array{world: string, previous_world_backup: string|null, backup: string|null}
     */
    public function installWorldArchive(Server $server, string $archive, bool $backup): array
    {
        $archive = MinecraftInstaller::safeFilename($archive);
        throw_unless(str_ends_with(mb_strtolower($archive), '.zip'), HttpException::class, 422, 'World must be a .zip file.');

        $staging = '.hostimet-world-'.now()->format('YmdHis');
        $this->installer->ensureDirectory($server, $staging);
        $this->installer->renameFiles($server, '/', [['from' => $archive, 'to' => $staging.'/'.$archive]]);
        $this->installer->decompress($server, '/'.$staging, $archive);

        $worldSource = $this->findWorldRoot($server, $staging);
        throw_if($worldSource === null, HttpException::class, 422, 'No level.dat found in that zip, so it is not a Minecraft world. Nothing was changed.');

        $levelName = $this->levelName($server);
        $backupName = $backup ? $this->installer->backup($server, 'world install') : null;

        $previous = null;
        $rootNames = array_column($this->installer->listDirectory($server, '/'), 'name');
        if (in_array($levelName, $rootNames, true)) {
            $previous = $levelName.'-backup-'.now()->format('YmdHis');
            $this->installer->renameFiles($server, '/', [['from' => $levelName, 'to' => $previous]]);
        }

        $this->installer->renameFiles($server, '/', [['from' => $worldSource, 'to' => $levelName]]);
        if ($worldSource !== $staging) {
            $this->installer->deleteFiles($server, '/', [$staging]);
        } else {
            $this->installer->deleteFiles($server, '/'.$levelName, [$archive]);
        }

        return ['world' => $levelName, 'previous_world_backup' => $previous, 'backup' => $backupName];
    }

    /**
     * Install a datapack (plus required datapack dependencies) into the
     * current world's datapacks folder: <level-name>/datapacks.
     *
     * @return array{installed: list<string>, backup: string|null, directory: string}
     */
    public function installDatapack(Server $server, string $versionId, ?string $gameVersion, bool $backup): array
    {
        $directory = $this->datapackDirectory($server);
        $this->ensurePath($server, $directory);

        $plan = [];
        $this->resolveVersion($versionId, 'datapack', null, $gameVersion, $plan, []);

        $backupName = $backup ? $this->installer->backup($server, 'datapack install') : null;

        $installed = [];
        foreach ($plan as $version) {
            $file = ModrinthClient::primaryFile($version, 'zip');
            throw_if($file === null, HttpException::class, 422, 'That datapack version has no downloadable zip.');
            $filename = MinecraftInstaller::safeFilename((string) $file['filename']);
            $this->installer->pullFile($server, (string) $file['url'], $directory, $filename);
            $this->tracker->record($server, 'datapack', $version, $file, $filename, $directory, 'datapack', $gameVersion);
            $installed[] = $filename;
        }

        return ['installed' => $installed, 'backup' => $backupName, 'directory' => $directory];
    }

    /**
     * Set the server resource pack to a real Modrinth file: writes
     * resource-pack=<cdn url> and resource-pack-sha1=<Modrinth sha1> into
     * server.properties, preserving every other line. Clients download the
     * pack when they join; nothing is copied onto Wings.
     *
     * @return array{installed: list<string>, backup: string|null, directory: string, url: string, sha1: string, require: bool|null}
     */
    public function installResourcePack(Server $server, string $versionId, ?string $gameVersion, ?bool $require): array
    {
        $version = $this->modrinth->version($versionId);
        $file = ModrinthClient::primaryFile($version, 'zip');
        throw_if($file === null, HttpException::class, 422, 'That resource pack version has no downloadable zip.');
        $sha1 = $file['hashes']['sha1'] ?? null;
        throw_unless(is_string($sha1) && preg_match('/^[0-9a-f]{40}$/i', $sha1) === 1, HttpException::class, 422, 'Modrinth did not publish a sha1 for that file, so Minecraft could not verify it. Nothing was changed.');

        $properties = $this->installer->readFile($server, '/server.properties');
        throw_if($properties === null, HttpException::class, 422, 'No server.properties file yet. Start the server once to create it, then set the resource pack.');

        $filename = MinecraftInstaller::safeFilename((string) $file['filename']);
        $updated = ServerProperties::set((string) $properties, 'resource-pack', (string) $file['url']);
        $updated = ServerProperties::set($updated, 'resource-pack-sha1', mb_strtolower($sha1));
        if ($require !== null) {
            $updated = ServerProperties::set($updated, 'require-resource-pack', $require ? 'true' : 'false');
        }
        $this->installer->writeFile($server, '/server.properties', $updated);

        // Only one server resource pack can be active at a time.
        $this->tracker->forget($server, 'resourcepack');
        $this->tracker->record($server, 'resourcepack', $version, $file, $filename, null, 'minecraft', $gameVersion);

        return [
            'installed' => [$filename],
            'backup' => null,
            'directory' => '/server.properties',
            'url' => (string) $file['url'],
            'sha1' => mb_strtolower($sha1),
            'require' => $require,
        ];
    }

    /** Current resource-pack state from the real server.properties + tracking. */
    public function resourcePackState(Server $server): array
    {
        $properties = $this->installer->readFile($server, '/server.properties');
        $tracked = $this->tracker->forServer($server, 'resourcepack')->first();

        return [
            'exists' => $properties !== null,
            'url' => $properties === null ? null : (ServerProperties::get($properties, 'resource-pack') ?: null),
            'sha1' => $properties === null ? null : (ServerProperties::get($properties, 'resource-pack-sha1') ?: null),
            'require' => $properties !== null && ServerProperties::get($properties, 'require-resource-pack') === 'true',
            'tracked' => $tracked !== null,
            'project_id' => $tracked?->project_id,
            'project_title' => $tracked?->project_title,
            'version_id' => $tracked?->version_id,
            'version_number' => $tracked?->version_number,
            'filename' => $tracked?->filename,
        ];
    }

    /** Remove the server resource pack from server.properties + tracking. */
    public function clearResourcePack(Server $server): void
    {
        $properties = $this->installer->readFile($server, '/server.properties');
        throw_if($properties === null, HttpException::class, 422, 'No server.properties file yet, so there is no resource pack to clear.');

        $updated = ServerProperties::remove((string) $properties, 'resource-pack');
        $updated = ServerProperties::remove($updated, 'resource-pack-sha1');
        $updated = ServerProperties::set($updated, 'require-resource-pack', 'false');
        $this->installer->writeFile($server, '/server.properties', $updated);
        $this->tracker->forget($server, 'resourcepack');
    }

    /**
     * Latest compatible version per tracked install of a type. A newer
     * version only counts as an update when it was published after the
     * installed one, so a stable release never "updates" a newer beta
     * backwards.
     *
     * @return list<array<string, mixed>>
     */
    public function checkUpdates(Server $server, string $type, ?string $loader, ?string $gameVersion): array
    {
        $checks = [];
        foreach ($this->tracker->forServer($server, $type) as $row) {
            $latest = $this->latestCompatible(
                $type,
                $row->project_id,
                $loader ?? $row->loader,
                $gameVersion ?? $row->game_version,
            );
            $update = $latest !== null
                && (string) ($latest['id'] ?? '') !== $row->version_id
                && ($row->version_date === null
                    || strtotime((string) ($latest['date_published'] ?? '')) > $row->version_date->getTimestamp());

            $checks[] = [
                'tracking_id' => $row->id,
                'filename' => $row->filename,
                'project_id' => $row->project_id,
                'current_version_id' => $row->version_id,
                'current_version_number' => $row->version_number,
                'update_available' => $update,
                'latest_version_id' => $update ? ($latest['id'] ?? null) : null,
                'latest_version_number' => $update ? ($latest['version_number'] ?? null) : null,
            ];
        }

        return $checks;
    }

    /**
     * One-click update of a tracked install to its latest compatible
     * version: checksum-verified download, backup, staged swap with
     * rollback, then tracking is updated. Resource packs re-point
     * server.properties; modpacks reinstall through the modpack path.
     *
     * @return array<string, mixed>
     */
    public function updateTracked(Server $server, string $type, string $filename, ?string $loader, ?string $gameVersion, bool $backup, bool $canChangeStartup = false): array
    {
        $row = $this->tracker->find($server, $type, $filename);
        throw_if($row === null, HttpException::class, 422, 'That file was not installed through the panel, so its version is unknown and it cannot be auto-updated. Install it from the catalog first.');

        $loader ??= $row->loader;
        $gameVersion ??= $row->game_version;
        $latest = $this->latestCompatible($type, $row->project_id, $loader, $gameVersion);
        throw_if($latest === null, HttpException::class, 422, 'No compatible version found on Modrinth for this server.');
        throw_if(
            (string) ($latest['id'] ?? '') === $row->version_id
                || ($row->version_date !== null && strtotime((string) ($latest['date_published'] ?? '')) <= $row->version_date->getTimestamp()),
            HttpException::class,
            422,
            'Already on the latest compatible version ('.($row->version_number ?? $row->version_id).').'
        );

        if ($type === 'resourcepack') {
            $state = $this->resourcePackState($server);
            $result = $this->installResourcePack($server, (string) $latest['id'], $gameVersion, $state['require']);

            return [...$result, 'updated_from' => $row->version_number, 'updated_to' => $latest['version_number'] ?? null];
        }
        if ($type === 'modpack') {
            $result = $this->installModpack($server, (string) $latest['id'], $backup, $canChangeStartup);

            return [...$result, 'updated_from' => $row->version_number, 'updated_to' => $latest['version_number'] ?? null];
        }

        $extension = ModrinthClient::extensionFor($type);
        $file = ModrinthClient::primaryFile($latest, $extension);
        throw_if($file === null, HttpException::class, 422, 'The latest version has no downloadable '.$extension.'.');
        $newFilename = MinecraftInstaller::safeFilename((string) $file['filename']);
        $directory = $row->directory ?? match ($type) {
            'plugin' => '/plugins',
            'datapack' => $this->datapackDirectory($server),
            default => '/mods',
        };

        // Verify the published checksum on the panel before touching Wings.
        $checksum = isset($file['hashes']['sha512'])
            ? ['algo' => 'sha512', 'hash' => (string) $file['hashes']['sha512']]
            : (isset($file['hashes']['sha1']) ? ['algo' => 'sha1', 'hash' => (string) $file['hashes']['sha1']] : null);
        $this->installer->verifyDownload((string) $file['url'], $checksum);

        // Required dependencies of the new version land first (recorded too).
        $plan = [];
        $this->resolveVersion((string) $latest['id'], $type, $loader, $gameVersion, $plan, []);
        $backupName = $backup ? $this->installer->backup($server, $type.' update') : null;
        foreach ($plan as $dependency) {
            if ((string) ($dependency['project_id'] ?? '') === $row->project_id) {
                continue;
            }
            $depFile = ModrinthClient::primaryFile($dependency, $extension);
            throw_if($depFile === null, HttpException::class, 422, 'A required dependency has no downloadable '.$extension.'.');
            $depFilename = MinecraftInstaller::safeFilename((string) $depFile['filename']);
            $this->installer->pullFile($server, (string) $depFile['url'], $directory, $depFilename);
            $this->tracker->record($server, $type, $dependency, $depFile, $depFilename, $directory, $loader, $gameVersion);
        }

        $this->swapFile($server, $directory, (string) $row->filename, (string) $file['url'], $newFilename);
        $this->tracker->record($server, $type, $latest, $file, $newFilename, $directory, $loader, $gameVersion, $row->project_title, $row->project_slug);

        return [
            'installed' => [$newFilename],
            'backup' => $backupName,
            'directory' => $directory,
            'updated_from' => $row->version_number,
            'updated_to' => $latest['version_number'] ?? null,
        ];
    }

    /**
     * Newest installable version of a project for this type/loader/game
     * version, or null. Falls back to an unfiltered version list for
     * datapacks/resource packs whose pseudo-loader naming varies.
     *
     * @return array<string, mixed>|null
     */
    public function latestCompatible(string $type, string $projectId, ?string $loader, ?string $gameVersion): ?array
    {
        $extension = ModrinthClient::extensionFor($type);
        $candidates = $this->modrinth->versions($projectId, ModrinthClient::compatibleLoaders($type, $loader), $gameVersion);
        if ($candidates === [] && in_array($type, ['datapack', 'resourcepack'], true)) {
            $candidates = $this->modrinth->versions($projectId, [], $gameVersion);
        }

        foreach ($candidates as $candidate) {
            if (ModrinthClient::installable($type, $candidate)
                && ModrinthClient::primaryFile($candidate, $extension) !== null) {
                return $candidate;
            }
        }

        return null;
    }

    /** Real datapacks folder for the server's current world. */
    public function datapackDirectory(Server $server): string
    {
        return '/'.$this->levelName($server).'/datapacks';
    }

    /**
     * Replace $oldFilename in $directory with a fresh pull of $url as
     * $newFilename. Staged beside the live file, verified by listing, old
     * file moved aside first; any failure restores the old file and drops
     * staging — a half-swapped update is never reported as installed.
     */
    private function swapFile(Server $server, string $directory, string $oldFilename, string $url, string $newFilename): void
    {
        $staging = '.hostimet-update-'.$newFilename;
        $previous = '.hostimet-previous-'.$oldFilename;
        $this->installer->pullFile($server, $url, $directory, $staging);

        $names = array_column($this->installer->listDirectory($server, $directory), 'name');
        if (! in_array($staging, $names, true)) {
            throw new HttpException(502, 'Downloaded update did not land on the server. The old file was kept.');
        }

        $movedAside = false;
        try {
            if (in_array($previous, $names, true)) {
                $this->installer->deleteFiles($server, $directory, [$previous]);
            }
            if ($newFilename !== $oldFilename && in_array($newFilename, $names, true)) {
                $this->installer->deleteFiles($server, $directory, [$newFilename]);
            }
            if (in_array($oldFilename, $names, true)) {
                $this->installer->renameFiles($server, $directory, [['from' => $oldFilename, 'to' => $previous]]);
                $movedAside = true;
            }
            $this->installer->renameFiles($server, $directory, [['from' => $staging, 'to' => $newFilename]]);
        } catch (Throwable $exception) {
            try {
                $now = array_column($this->installer->listDirectory($server, $directory), 'name');
                if ($movedAside && ! in_array($oldFilename, $now, true) && in_array($previous, $now, true)) {
                    if ($newFilename !== $oldFilename && in_array($newFilename, $now, true)) {
                        $this->installer->deleteFiles($server, $directory, [$newFilename]);
                    }
                    $this->installer->renameFiles($server, $directory, [['from' => $previous, 'to' => $oldFilename]]);
                }
                if (in_array($staging, $now, true)) {
                    $this->installer->deleteFiles($server, $directory, [$staging]);
                }
            } catch (Throwable) {
                // Best effort; the original error is the one to surface.
            }

            throw new HttpException(502, 'Update swap failed, previous file kept: '.$exception->getMessage());
        }

        $after = array_column($this->installer->listDirectory($server, $directory), 'name');
        throw_unless(
            in_array($newFilename, $after, true) && ! in_array($staging, $after, true),
            HttpException::class,
            502,
            'Update swap could not be verified on the server. Check Files before starting.'
        );
        if (in_array($previous, $after, true)) {
            $this->installer->deleteFiles($server, $directory, [$previous]);
        }
    }

    /**
     * Depth-first required-dependency resolution with cycle protection.
     *
     * @param  list<array<string, mixed>>  $plan
     * @param  list<string>  $seenProjects
     */
    private function resolveVersion(string $versionId, string $type, ?string $loader, ?string $gameVersion, array &$plan, array $seenProjects): void
    {
        $version = $this->modrinth->version($versionId);
        throw_unless(ModrinthClient::installable($type, $version), HttpException::class, 422, 'That version is client-only and cannot run on a server.');

        $projectId = (string) ($version['project_id'] ?? '');
        if (in_array($projectId, $seenProjects, true)) {
            return;
        }
        $seenProjects[] = $projectId;

        foreach (is_array($version['dependencies'] ?? null) ? $version['dependencies'] : [] as $dependency) {
            if (! is_array($dependency) || ($dependency['dependency_type'] ?? '') !== 'required') {
                continue;
            }
            if (is_string($dependency['version_id'] ?? null)) {
                $this->resolveVersion($dependency['version_id'], $type, $loader, $gameVersion, $plan, $seenProjects);
            } elseif (is_string($dependency['project_id'] ?? null)) {
                $loaders = ModrinthClient::compatibleLoaders($type, $loader);
                $candidates = $this->modrinth->versions($dependency['project_id'], $loaders, $gameVersion);
                $candidate = $candidates[0] ?? null;
                throw_if($candidate === null, HttpException::class, 422, 'A required dependency has no compatible version for this server.');
                $this->resolveVersion((string) $candidate['id'], $type, $loader, $gameVersion, $plan, $seenProjects);
            }
        }

        $plan[] = $version;
    }

    /** @param array<string, mixed> $entry */
    private function mrpackDownloadUrl(array $entry): ?string
    {
        foreach (is_array($entry['downloads'] ?? null) ? $entry['downloads'] : [] as $url) {
            if (is_string($url) && str_starts_with($url, 'https://')
                && in_array(parse_url($url, PHP_URL_HOST), self::MRPACK_DOWNLOAD_HOSTS, true)) {
                return $url;
            }
        }

        return null;
    }

    /** Extract overrides/ then server-overrides/ (server layer wins). */
    private function extractOverrides(Server $server, ZipArchive $zip): int
    {
        $written = 0;
        $bytes = 0;
        foreach (['overrides/', 'server-overrides/'] as $prefix) {
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $name = $zip->getNameIndex($i);
                if (! is_string($name) || ! str_starts_with($name, $prefix) || str_ends_with($name, '/')) {
                    continue;
                }
                $path = MinecraftInstaller::safePath(mb_substr($name, mb_strlen($prefix)));
                if (str_starts_with($path, 'resourcepacks/') || str_starts_with($path, 'shaderpacks/')) {
                    continue;
                }
                $stat = $zip->statIndex($i);
                $size = (int) ($stat['size'] ?? 0);
                $bytes += $size;
                throw_if($bytes > self::MAX_OVERRIDE_BYTES, HttpException::class, 422, 'This pack has more than 256 MiB of override files; install stopped before writing more.');
                $contents = $zip->getFromIndex($i);
                throw_if($contents === false, HttpException::class, 422, 'Could not read an override file from the pack.');
                $this->ensurePath($server, '/'.trim(dirname($path), '.'));
                $this->installer->writeFile($server, '/'.$path, $contents);
                $written++;
            }
        }

        return $written;
    }

    private function ensurePath(Server $server, string $directory): void
    {
        $current = '';
        foreach (array_filter(explode('/', trim($directory, '/'))) as $segment) {
            $this->installer->ensureDirectory($server, $segment, $current === '' ? '/' : '/'.$current);
            $current = $current === '' ? $segment : $current.'/'.$segment;
        }
    }

    /** Locate the folder containing level.dat inside the staging directory. */
    private function findWorldRoot(Server $server, string $staging): ?string
    {
        $entries = $this->installer->listDirectory($server, '/'.$staging);
        foreach ($entries as $entry) {
            if (($entry['name'] ?? '') === 'level.dat') {
                return $staging;
            }
        }
        foreach ($entries as $entry) {
            $name = (string) ($entry['name'] ?? '');
            if ($name === '' || ($entry['file'] ?? true)) {
                continue;
            }
            foreach ($this->installer->listDirectory($server, '/'.$staging.'/'.$name) as $child) {
                if (($child['name'] ?? '') === 'level.dat') {
                    return $staging.'/'.$name;
                }
            }
        }

        return null;
    }

    private function levelName(Server $server): string
    {
        return ServerProperties::levelName($this->installer->readFile($server, '/server.properties'));
    }
}
