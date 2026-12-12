<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Thin client for the public Modrinth API v2 (no key required for reads).
 *
 * Verified live 2026-12-12: 300 req/min per IP, unique User-Agent required,
 * search facets are JSON arrays of arrays (inner = OR, outer = AND), loaders
 * live in the `categories` facet for search but a version's own `loaders`
 * list is authoritative.
 */
class ModrinthClient
{
    /** Loaders a plugin jar may declare and still run on each server software. */
    public const array PLUGIN_LOADERS = [
        'paper' => ['paper', 'spigot', 'bukkit'],
        'purpur' => ['purpur', 'paper', 'spigot', 'bukkit'],
        'folia' => ['folia'],
        'spigot' => ['spigot', 'bukkit'],
        'velocity' => ['velocity'],
        'waterfall' => ['waterfall', 'bungeecord'],
        'bungeecord' => ['bungeecord'],
    ];

    public const array MOD_LOADERS = [
        'fabric' => ['fabric'],
        'quilt' => ['quilt', 'fabric'],
        'forge' => ['forge'],
        'neoforge' => ['neoforge'],
    ];

    /**
     * The primary downloadable file of a version with the expected extension,
     * skipping sources/dev/javadoc/signature artifacts.
     *
     * @param  array<string, mixed>  $version
     * @return array<string, mixed>|null
     */
    public static function primaryFile(array $version, string $extension): ?array
    {
        $files = array_values(array_filter(is_array($version['files'] ?? null) ? $version['files'] : [], 'is_array'));
        $usable = array_values(array_filter($files, function (array $file) use ($extension): bool {
            $type = $file['file_type'] ?? null;
            if (in_array($type, ['sources-jar', 'dev-jar', 'javadoc-jar', 'signature'], true)) {
                return false;
            }

            return str_ends_with(mb_strtolower((string) ($file['filename'] ?? '')), '.'.$extension)
                && is_string($file['url'] ?? null)
                && str_starts_with($file['url'], 'https://cdn.modrinth.com/');
        }));

        foreach ($usable as $file) {
            if (($file['primary'] ?? false) === true) {
                return $file;
            }
        }

        return $usable[0] ?? null;
    }

    /**
     * Only concrete Minecraft versions may filter Modrinth. Egg variables often
     * hold "latest" (or similar), and a versions:latest facet matches nothing,
     * which silently emptied every catalog — treat those as no filter.
     */
    public static function concreteGameVersion(?string $gameVersion): ?string
    {
        if ($gameVersion === null) {
            return null;
        }
        $gameVersion = trim($gameVersion);

        return preg_match('/^(\d+\.\d+(\.\d+)?([-.+][0-9A-Za-z.-]+)?|\d{2}w\d{2}[a-z])$/', $gameVersion) === 1
            ? $gameVersion
            : null;
    }

    /**
     * Modrinth loader slugs compatible with a catalog type + server loader.
     * Datapack/resource-pack versions declare the pseudo-loaders "datapack"
     * and "minecraft" respectively.
     *
     * @return list<string>
     */
    public static function compatibleLoaders(string $type, ?string $loader): array
    {
        return match ($type) {
            'datapack' => ['datapack'],
            'resourcepack' => ['minecraft'],
            'modpack' => [],
            'plugin' => $loader === null || $loader === '' ? [] : (self::PLUGIN_LOADERS[$loader] ?? [$loader]),
            default => $loader === null || $loader === '' ? [] : (self::MOD_LOADERS[$loader] ?? [$loader]),
        };
    }

    /** File extension of a type's primary downloadable file. */
    public static function extensionFor(string $type): string
    {
        return match ($type) {
            'modpack' => 'mrpack',
            'datapack', 'resourcepack' => 'zip',
            default => 'jar',
        };
    }

    /**
     * Whether a version may be installed for this type. Resource packs are
     * client files by design (clients download them on join) and datapacks
     * run inside the world, so the client-only guard only applies to
     * plugins/mods/modpacks.
     *
     * @param  array<string, mixed>  $version
     */
    public static function installable(string $type, array $version): bool
    {
        return in_array($type, ['datapack', 'resourcepack'], true) || self::serverSafe($version);
    }

    /** Environments that must never be installed on a dedicated server. */
    public static function serverSafe(array $version): bool
    {
        return ! in_array($version['environment'] ?? 'unknown', ['client_only', 'singleplayer_only'], true);
    }

    /**
     * @param  list<string>  $loaders
     * @return array{hits: list<array<string, mixed>>, total_hits: int, offset: int, limit: int}
     */
    public function search(string $type, string $query, array $loaders, ?string $gameVersion, int $offset = 0, int $limit = 20): array
    {
        // A datapack is never a project's primary type on Modrinth (primary
        // types are mod/modpack/resourcepack/shader), so it must be matched
        // through all_project_types or the search silently returns nothing.
        $facets = [[($type === 'datapack' ? 'all_project_types:' : 'project_type:').$type]];
        if ($loaders !== []) {
            $facets[] = array_map(fn (string $loader): string => 'categories:'.$loader, $loaders);
        }
        $gameVersion = self::concreteGameVersion($gameVersion);
        if ($gameVersion !== null) {
            $facets[] = ['versions:'.$gameVersion];
        }

        $data = $this->get('/search', [
            'query' => $query,
            'facets' => json_encode($facets, JSON_THROW_ON_ERROR),
            'index' => $query === '' ? 'downloads' : 'relevance',
            'offset' => $offset,
            'limit' => max(1, min(100, $limit)),
        ]);

        return [
            'hits' => array_values(array_filter(is_array($data['hits'] ?? null) ? $data['hits'] : [], 'is_array')),
            'total_hits' => (int) ($data['total_hits'] ?? 0),
            'offset' => (int) ($data['offset'] ?? $offset),
            'limit' => (int) ($data['limit'] ?? $limit),
        ];
    }

    /**
     * Versions of a project, newest release first.
     *
     * @param  list<string>  $loaders
     * @return list<array<string, mixed>>
     */
    public function versions(string $project, array $loaders = [], ?string $gameVersion = null): array
    {
        $params = ['include_changelog' => 'false'];
        if ($loaders !== []) {
            $params['loaders'] = json_encode(array_values($loaders), JSON_THROW_ON_ERROR);
        }
        $gameVersion = self::concreteGameVersion($gameVersion);
        if ($gameVersion !== null) {
            $params['game_versions'] = json_encode([$gameVersion], JSON_THROW_ON_ERROR);
        }

        $data = $this->get('/project/'.rawurlencode($project).'/version', $params, list: true);
        $versions = array_values(array_filter($data, 'is_array'));

        usort($versions, function (array $a, array $b): int {
            $release = (($b['version_type'] ?? '') === 'release') <=> (($a['version_type'] ?? '') === 'release');

            return $release !== 0 ? $release : strcmp((string) ($b['date_published'] ?? ''), (string) ($a['date_published'] ?? ''));
        });

        return $versions;
    }

    /** @return array<string, mixed> */
    public function version(string $versionId): array
    {
        return $this->get('/version/'.rawurlencode($versionId));
    }

    /** @return array<string, mixed> */
    public function project(string $project): array
    {
        return $this->get('/project/'.rawurlencode($project));
    }

    /**
     * @param  array<string, mixed>  $params
     * @return array<mixed>
     */
    private function get(string $path, array $params = [], bool $list = false): array
    {
        $base = rtrim((string) config('minecraft.modrinth.base_url', 'https://api.modrinth.com/v2'), '/');
        $cacheKey = 'modrinth:'.sha1($path.'?'.http_build_query($params));

        return Cache::remember($cacheKey, 300, function () use ($base, $path, $params, $list): array {
            try {
                $response = Http::acceptJson()
                    ->withUserAgent((string) config('minecraft.user_agent'))
                    ->connectTimeout(5)
                    ->timeout(20)
                    ->get($base.$path, $params);
            } catch (ConnectionException $exception) {
                throw new HttpException(502, 'Could not reach Modrinth. Please try again.', $exception);
            }

            if ($response->status() === 429) {
                throw new HttpException(429, 'Modrinth rate limit reached. Wait a minute and try again.');
            }
            if ($response->status() === 404) {
                throw new HttpException(404, 'That Modrinth project or version was not found.');
            }
            throw_unless($response->successful(), HttpException::class, 502, 'Modrinth returned an error. Please try again.');

            $data = $response->json();
            throw_unless(is_array($data), HttpException::class, 502, 'Modrinth returned an unreadable response.');

            return $list ? array_values($data) : $data;
        });
    }
}
