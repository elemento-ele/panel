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

    public function __construct(
        private ModrinthClient $modrinth,
        private MinecraftInstaller $installer,
    ) {}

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
        $this->resolveVersion($versionId, $loader, $gameVersion, $plan, []);

        $backupName = $backup ? $this->installer->backup($server, $type.' install') : null;

        $installed = [];
        foreach ($plan as $version) {
            $file = ModrinthClient::primaryFile($version, 'jar');
            throw_if($file === null, HttpException::class, 422, 'That version has no downloadable jar for a server.');
            $filename = MinecraftInstaller::safeFilename((string) $file['filename']);
            $this->installer->pullFile($server, (string) $file['url'], $directory, $filename);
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
     * Install a Modrinth .mrpack: server files from the index plus overrides.
     * The loader/Minecraft jars are not in the pack; the result reports the
     * pack's required loader + game version so the UI can warn honestly.
     *
     * @return array{installed_files: int, skipped_files: int, overrides: int, backup: string|null, dependencies: array<string, string>, warnings: list<string>}
     */
    public function installModpack(Server $server, string $versionId, bool $backup): array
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

                $backupName = $backup ? $this->installer->backup($server, 'modpack install') : null;

                // Clean old mods so jars from a previous pack cannot conflict.
                $oldMods = array_column($this->installer->installedJars($server, '/mods'), 'name');
                $this->installer->deleteFiles($server, '/mods', $oldMods);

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

                $dependencies = [];
                foreach (is_array($index['dependencies'] ?? null) ? $index['dependencies'] : [] as $key => $value) {
                    if (is_string($key) && is_string($value)) {
                        $dependencies[$key] = $value;
                    }
                }
                if (isset($dependencies['minecraft'])) {
                    $this->installer->setVariable($server, 'MINECRAFT_VERSION', $dependencies['minecraft']);
                }

                $warnings = [];
                $loader = array_intersect_key($dependencies, array_flip(['fabric-loader', 'quilt-loader', 'forge', 'neoforge']));
                if ($loader !== []) {
                    $warnings[] = 'This pack needs '.implode(', ', array_map(
                        fn (string $k, string $v): string => $k.' '.$v,
                        array_keys($loader),
                        array_values($loader)
                    )).'. The loader jar is not inside the pack — install it from Versions or your egg before starting.';
                }

                return [
                    'installed_files' => $installed,
                    'skipped_files' => $skipped,
                    'overrides' => $overrides,
                    'backup' => $backupName,
                    'dependencies' => $dependencies,
                    'warnings' => $warnings,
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
     * Depth-first required-dependency resolution with cycle protection.
     *
     * @param  list<array<string, mixed>>  $plan
     * @param  list<string>  $seenProjects
     */
    private function resolveVersion(string $versionId, ?string $loader, ?string $gameVersion, array &$plan, array $seenProjects): void
    {
        $version = $this->modrinth->version($versionId);
        throw_unless(ModrinthClient::serverSafe($version), HttpException::class, 422, 'That version is client-only and cannot run on a server.');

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
                $this->resolveVersion($dependency['version_id'], $loader, $gameVersion, $plan, $seenProjects);
            } elseif (is_string($dependency['project_id'] ?? null)) {
                $loaders = $loader === null ? [] : (ModrinthClient::PLUGIN_LOADERS[$loader] ?? ModrinthClient::MOD_LOADERS[$loader] ?? [$loader]);
                $candidates = $this->modrinth->versions($dependency['project_id'], $loaders, $gameVersion);
                $candidate = $candidates[0] ?? null;
                throw_if($candidate === null, HttpException::class, 422, 'A required dependency has no compatible version for this server.');
                $this->resolveVersion((string) $candidate['id'], $loader, $gameVersion, $plan, $seenProjects);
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
        $properties = $this->installer->readFile($server, '/server.properties') ?? '';
        if (preg_match('/^level-name=(.+)$/m', $properties, $match) === 1) {
            $name = trim($match[1]);
            if ($name !== '' && preg_match('#^[A-Za-z0-9._-]+$#', $name) === 1) {
                return $name;
            }
        }

        return 'world';
    }
}
