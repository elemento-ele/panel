<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Pterodactyl\Contracts\Backups\InitiatesBackups;
use Pterodactyl\Contracts\Files\CreatesDirectories;
use Pterodactyl\Contracts\Files\DecompressesFiles;
use Pterodactyl\Contracts\Files\DeletesFiles;
use Pterodactyl\Contracts\Files\ListsDirectories;
use Pterodactyl\Contracts\Files\PullsFiles;
use Pterodactyl\Contracts\Files\ReadsFileContents;
use Pterodactyl\Contracts\Files\RenamesFiles;
use Pterodactyl\Contracts\Files\WritesFileContents;
use Pterodactyl\Contracts\Servers\UpdatesServerVariable;
use Pterodactyl\Exceptions\Http\Connection\DaemonConnectionException;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Lands real files on Wings for the Minecraft installers. Every install is a
 * Wings remote pull (foreground, so failures surface), a decompress, or a
 * rename — never a simulated success.
 */
class MinecraftInstaller
{
    public function __construct(
        private PullsFiles $pull,
        private ListsDirectories $list,
        private DeletesFiles $delete,
        private RenamesFiles $rename,
        private DecompressesFiles $decompress,
        private CreatesDirectories $mkdir,
        private ReadsFileContents $read,
        private WritesFileContents $write,
        private InitiatesBackups $backups,
        private UpdatesServerVariable $variables,
    ) {}

    /** Reject traversal/absolute paths coming from catalogs and archives. */
    public static function safePath(string $path): string
    {
        $path = str_replace('\\', '/', trim($path));
        throw_if($path === '' || str_starts_with($path, '/') || preg_match('#(^|/)\.\.(/|$)#', $path) === 1, HttpException::class, 422, 'Unsafe file path in download: '.$path);

        return trim($path, '/');
    }

    public static function safeFilename(string $filename): string
    {
        $name = basename(str_replace('\\', '/', $filename));
        throw_if($name === '' || $name === '.' || $name === '..', HttpException::class, 422, 'Unsafe filename in download.');

        return $name;
    }

    /** Java major version from a Docker image name like yolks:java_21, if present. */
    public static function javaFromImage(?string $image): ?int
    {
        if ($image !== null && preg_match('/java[_-]?(\d+)/i', $image, $match) === 1) {
            return (int) $match[1];
        }

        return null;
    }

    /** Start a real panel backup; returns its name, or null when skipped/failed. */
    public function backup(Server $server, string $label): ?string
    {
        try {
            $backup = $this->backups->initiate($server, 'Before '.$label.' — '.now()->format('Y-m-d H:i'));

            return $backup->name;
        } catch (Throwable $exception) {
            // Backup limit reached or Wings refused: the caller decides whether
            // to continue; we never pretend a backup exists, and the failure is
            // logged + surfaced to the user as a warning, never silent.
            Log::warning('Minecraft install backup could not be started', [
                'server_id' => $server->id,
                'label' => $label,
                'error' => $exception->getMessage(),
            ]);

            return null;
        }
    }

    /** Download $url into $directory on Wings under $filename, waiting for it. */
    public function pullFile(Server $server, string $url, string $directory, string $filename): void
    {
        throw_unless(str_starts_with($url, 'https://'), HttpException::class, 422, 'Only https downloads are allowed.');

        $this->pull->pull($server, $url, $directory, [
            'filename' => self::safeFilename($filename),
            'foreground' => true,
            'timeout' => 600,
        ]);
    }

    /**
     * Real directory listing; a missing directory reads as empty.
     *
     * @return list<DaemonFileObject>
     */
    public function listDirectory(Server $server, string $directory): array
    {
        try {
            return $this->list->list($server, $directory);
        } catch (DaemonConnectionException) {
            return [];
        }
    }

    public function ensureDirectory(Server $server, string $name, string $root = '/'): void
    {
        try {
            $this->mkdir->create($server, $name, $root);
        } catch (Throwable) {
            // Already exists is the common case; listing later proves reality.
        }
    }

    /** @param list<string> $files */
    public function deleteFiles(Server $server, string $root, array $files): void
    {
        if ($files !== []) {
            $this->delete->delete($server, $root, $files);
        }
    }

    /** @param list<array{from: string, to: string}> $files */
    public function renameFiles(Server $server, string $root, array $files): void
    {
        if ($files !== []) {
            $this->rename->rename($server, $root, $files);
        }
    }

    public function decompress(Server $server, string $root, string $file): void
    {
        $this->decompress->decompress($server, $root, $file);
    }

    public function readFile(Server $server, string $path): ?string
    {
        try {
            return $this->read->read($server, $path);
        } catch (Throwable) {
            return null;
        }
    }

    public function writeFile(Server $server, string $path, string $contents): void
    {
        $this->write->write($server, $path, $contents);
    }

    /**
     * Current value of an egg variable (e.g. SERVER_JARFILE, MINECRAFT_VERSION),
     * or null when the egg does not define it.
     */
    public function variable(Server $server, string $envVariable): ?string
    {
        foreach ($server->variables as $variable) {
            if ($variable->env_variable === $envVariable) {
                $value = $variable->server_value ?? $variable->default_value;

                return $value === null || $value === '' ? null : (string) $value;
            }
        }

        return null;
    }

    /** Update an egg variable if the egg defines it; returns whether it existed. */
    public function setVariable(Server $server, string $envVariable, string $value): bool
    {
        foreach ($server->variables as $variable) {
            if ($variable->env_variable === $envVariable) {
                $this->variables->update($server, $variable->id, $value);

                return true;
            }
        }

        return false;
    }

    /**
     * Installed jar filenames in a folder, from the real Wings listing.
     *
     * @return list<array{name: string, size: int|null, modified_at: string|null}>
     */
    public function installedJars(Server $server, string $directory): array
    {
        $jars = [];
        foreach ($this->listDirectory($server, $directory) as $file) {
            $name = (string) ($file['name'] ?? '');
            if (($file['file'] ?? true) && str_ends_with(mb_strtolower($name), '.jar')) {
                $jars[] = [
                    'name' => $name,
                    'size' => $file['size'] ?? null,
                    'modified_at' => $file['modified'] ?? null,
                ];
            }
        }
        usort($jars, fn (array $a, array $b): int => strcmp($a['name'], $b['name']));

        return $jars;
    }

    /**
     * Download a jar to the panel and verify its published checksum before it
     * is allowed to replace the server jar. No checksum published = no-op.
     *
     * @param  array{algo: string, hash: string}|null  $checksum
     */
    public function verifyDownload(string $url, ?array $checksum): void
    {
        if ($checksum === null) {
            return;
        }

        $temp = tempnam(sys_get_temp_dir(), 'hostimet-jar-');
        throw_if($temp === false, HttpException::class, 500, 'Could not create a temporary file.');

        try {
            $response = Http::withUserAgent((string) config('minecraft.user_agent'))
                ->connectTimeout(5)->timeout(600)->sink($temp)->get($url);
            throw_unless($response->successful(), HttpException::class, 502, 'Could not download the jar from the official source.');
            throw_unless(
                hash_equals(mb_strtolower($checksum['hash']), hash_file($checksum['algo'], $temp)),
                HttpException::class,
                502,
                'Jar download failed its '.$checksum['algo'].' check. Nothing was installed.'
            );
        } finally {
            @unlink($temp);
        }
    }

    /** Record installed software on Wings so the UI shows the real current. */
    public function recordSoftware(Server $server, string $software, string $version, ?string $build): void
    {
        try {
            $this->writeFile($server, '/.hostimet-software.json', json_encode([
                'software' => $software,
                'version' => $version,
                'build' => $build,
                'installed_at' => now()->toIso8601String(),
            ], JSON_THROW_ON_ERROR));
        } catch (Throwable) {
            // Recording is best-effort; the jar install itself already landed.
        }
    }

    /** @return array{software: string, version: string, build: string|null}|null */
    public function recordedSoftware(Server $server): ?array
    {
        $contents = $this->readFile($server, '/.hostimet-software.json');
        if ($contents === null) {
            return null;
        }
        $data = json_decode($contents, true);

        return is_array($data) && is_string($data['software'] ?? null) && is_string($data['version'] ?? null)
            ? ['software' => $data['software'], 'version' => $data['version'], 'build' => $data['build'] ?? null]
            : null;
    }
}
