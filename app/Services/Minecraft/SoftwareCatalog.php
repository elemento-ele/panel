<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Official download sources for Minecraft server software, verified against
 * each project's own API/docs (2026-12-12):
 *  - Paper/Folia/Velocity/Waterfall: PaperMC Fill v3 (fill.papermc.io)
 *  - Purpur: api.purpurmc.org/v2
 *  - Vanilla: Mojang version manifest (launchermeta.mojang.com)
 *  - Pufferfish / BungeeCord: their official Jenkins CIs
 *  - Mohist: api.mohistmc.com (old mohistmc.com/api/v2 returns 410)
 *  - Arclight: GitHub releases of IzzelAliz/Arclight
 *  - Spigot: no official direct jar exists, so BuildToolsInstaller compiles
 *    it with the official BuildTools from hub.spigotmc.org — never a mirror.
 */
class SoftwareCatalog
{
    private const array SOFTWARE = [
        'purpur' => ['Purpur', 'Performance fork of Paper', false],
        'pufferfish' => ['Pufferfish', 'Optimized Paper fork', false],
        'paper' => ['Paper', 'High performance plugins', false],
        'spigot' => ['Spigot', 'Classic plugin server', false],
        'vanilla' => ['Vanilla', 'Official Minecraft server', false],
        'folia' => ['Folia', 'Regionised multithreading', false],
        'velocity' => ['Velocity', 'Modern proxy server', true],
        'waterfall' => ['Waterfall', 'BungeeCord fork proxy', true],
        'bungeecord' => ['BungeeCord', 'Classic proxy server', true],
        'mohist' => ['Mohist', 'Forge + Bukkit hybrid (unmaintained)', false],
        'arclight' => ['Arclight', 'Mod loader + Bukkit hybrid', false],
    ];

    private const array FILL_PROJECTS = ['paper', 'folia', 'velocity', 'waterfall'];

    /** Minimum Java for a Minecraft version (26.x needs 25, 1.20.5+/1.21 needs 21). */
    public static function javaForGameVersion(?string $version): ?int
    {
        if ($version === null || preg_match('/^(\d+)\.(\d+)(?:\.(\d+))?/', $version, $m) !== 1) {
            return null;
        }
        $major = (int) $m[1];
        $minor = (int) $m[2];
        $patch = (int) ($m[3] ?? 0);
        if ($major >= 26) {
            return 25;
        }
        if ($major === 1 && ($minor > 20 || ($minor === 20 && $patch >= 5))) {
            return 21;
        }
        if ($major === 1 && $minor >= 17) {
            return 17;
        }

        return 8;
    }

    /** @return list<array{id: string, name: string, description: string, proxy: bool, available: bool, reason: string|null}> */
    public function software(): array
    {
        $list = [];
        foreach (self::SOFTWARE as $id => [$name, $description, $proxy]) {
            $list[] = [
                'id' => $id,
                'name' => $name,
                'description' => $description,
                'proxy' => $proxy,
                'available' => true,
                'reason' => $id === 'spigot'
                    ? 'No official jar exists: Spigot is compiled with BuildTools on install, which takes 10–30 minutes.'
                    : null,
            ];
        }

        return $list;
    }

    /** @return list<array{version: string, stable: bool}> newest first */
    public function versions(string $software): array
    {
        $this->assertKnown($software);

        return match (true) {
            in_array($software, self::FILL_PROJECTS, true) => $this->fillVersions($software),
            $software === 'purpur' => $this->purpurVersions(),
            // BuildTools --rev takes release versions; if Spigot has no
            // release for one yet, the compile fails honestly in the job.
            $software === 'spigot' => array_values(array_filter(
                $this->vanillaVersions(),
                fn (array $entry): bool => $entry['stable']
            )),
            $software === 'vanilla' => $this->vanillaVersions(),
            $software === 'pufferfish' => $this->pufferfishVersions(),
            $software === 'bungeecord' => [['version' => 'latest', 'stable' => true]],
            $software === 'mohist' => $this->mohistVersions(),
            $software === 'arclight' => $this->arclightVersions(),
            default => throw new HttpException(422, 'That software cannot be installed from here.'),
        };
    }

    /** @return list<array{build: string, channel: string|null, date: string|null}> newest first */
    public function builds(string $software, string $version): array
    {
        $this->assertKnown($software);

        return match (true) {
            in_array($software, self::FILL_PROJECTS, true) => array_map(
                fn (array $build): array => [
                    'build' => (string) $build['id'],
                    'channel' => $build['channel'] ?? null,
                    'date' => $build['time'] ?? null,
                ],
                $this->fillBuilds($software, $version)
            ),
            $software === 'purpur' => $this->purpurBuilds($version),
            $software === 'mohist' => $this->mohistBuilds($version),
            $software === 'pufferfish' => $this->jenkinsBuilds('https://ci.pufferfish.host/job/Pufferfish-'.$version),
            $software === 'bungeecord' => $this->jenkinsBuilds('https://ci.md-5.net/job/BungeeCord'),
            $software === 'arclight' => $this->arclightBuilds($version),
            default => [],
        };
    }

    /**
     * Resolve a direct jar URL from the official source.
     *
     * @return array{url: string, build: string|null, game_version: string|null, proxy: bool, checksum: array{algo: string, hash: string}|null, java_min: int|null, buildtools: bool}
     */
    public function resolve(string $software, string $version, mixed $build): array
    {
        $this->assertKnown($software);
        $build = is_string($build) && $build !== '' ? $build : null;
        $proxy = self::SOFTWARE[$software][2];

        if (in_array($software, self::FILL_PROJECTS, true)) {
            $builds = $this->fillBuilds($software, $version);
            $chosen = null;
            foreach ($builds as $candidate) {
                if ($build !== null && (string) $candidate['id'] === $build) {
                    $chosen = $candidate;
                    break;
                }
                if ($build === null && ($candidate['channel'] ?? '') === 'STABLE') {
                    $chosen = $candidate;
                    break;
                }
            }
            $chosen ??= $builds[0] ?? null;
            $url = $chosen['downloads']['server:default']['url'] ?? null;
            throw_unless(is_string($url), HttpException::class, 502, 'No downloadable build found for that version.');

            $sha256 = $chosen['downloads']['server:default']['checksums']['sha256'] ?? null;

            return [
                'url' => $url,
                'build' => (string) $chosen['id'],
                'game_version' => $proxy ? null : $version,
                'proxy' => $proxy,
                'checksum' => is_string($sha256) ? ['algo' => 'sha256', 'hash' => $sha256] : null,
                'java_min' => $this->fillJavaMin($software, $version) ?? self::javaForGameVersion($proxy ? null : $version),
            ];
        }

        $resolved = match ($software) {
            // No jar URL: the queued job compiles this with BuildTools.
            'spigot' => [
                'url' => BuildToolsInstaller::BUILDTOOLS_URL,
                'build' => null,
                'game_version' => $version,
                'proxy' => false,
                'buildtools' => true,
            ],
            'purpur' => [
                'url' => 'https://api.purpurmc.org/v2/purpur/'.rawurlencode($version).'/'.($build ?? 'latest').'/download',
                'build' => $build,
                'game_version' => $version,
                'proxy' => false,
            ],
            'vanilla' => $this->vanillaResolve($version),
            'pufferfish' => [
                'url' => $this->jenkinsArtifactUrl('https://ci.pufferfish.host/job/Pufferfish-'.$version, $build),
                'build' => $build,
                'game_version' => $version,
                'proxy' => false,
            ],
            'bungeecord' => [
                'url' => 'https://ci.md-5.net/job/BungeeCord/'.($build ?? 'lastSuccessfulBuild').'/artifact/bootstrap/target/BungeeCord.jar',
                'build' => $build,
                'game_version' => null,
                'proxy' => true,
            ],
            'mohist' => [
                'url' => 'https://api.mohistmc.com/project/mohist/'.rawurlencode($version).'/builds/'.($build ?? 'latest').'/download',
                'build' => $build,
                'game_version' => $version,
                'proxy' => false,
            ],
            'arclight' => [
                'url' => $this->arclightJarUrl($version, $build),
                'build' => $build,
                'game_version' => null,
                'proxy' => false,
            ],
            default => throw new HttpException(422, 'That software cannot be installed from here.'),
        };

        return [
            ...$resolved,
            'checksum' => $resolved['checksum'] ?? null,
            'buildtools' => $resolved['buildtools'] ?? false,
            'java_min' => $resolved['java_min'] ?? self::javaForGameVersion($resolved['game_version']),
        ];
    }

    private function fillJavaMin(string $project, string $version): ?int
    {
        try {
            $data = $this->get('https://fill.papermc.io/v3/projects/'.$project.'/versions/'.rawurlencode($version));
            $minimum = $data['version']['java']['version']['minimum'] ?? null;

            return is_int($minimum) ? $minimum : null;
        } catch (HttpException) {
            return null;
        }
    }

    private function assertKnown(string $software): void
    {
        throw_unless(isset(self::SOFTWARE[$software]), HttpException::class, 404, 'Unknown server software.');
    }

    /** @return list<array{version: string, stable: bool}> */
    private function fillVersions(string $project): array
    {
        $data = $this->get('https://fill.papermc.io/v3/projects/'.$project);
        $versions = [];
        foreach (is_array($data['versions'] ?? null) ? $data['versions'] : [] as $group) {
            foreach (is_array($group) ? $group : [] as $version) {
                if (is_string($version)) {
                    $versions[] = ['version' => $version, 'stable' => ! str_contains($version, '-')];
                }
            }
        }

        return $versions;
    }

    /** @return list<array<string, mixed>> */
    private function fillBuilds(string $project, string $version): array
    {
        $data = $this->get('https://fill.papermc.io/v3/projects/'.$project.'/versions/'.rawurlencode($version).'/builds', list: true);

        return array_values(array_filter($data, fn (mixed $build): bool => is_array($build) && isset($build['id'])));
    }

    /** @return list<array{version: string, stable: bool}> */
    private function purpurVersions(): array
    {
        $data = $this->get('https://api.purpurmc.org/v2/purpur');
        $versions = array_values(array_filter(is_array($data['versions'] ?? null) ? $data['versions'] : [], 'is_string'));

        return array_map(
            fn (string $version): array => ['version' => $version, 'stable' => true],
            array_reverse($versions)
        );
    }

    /** @return list<array{build: string, channel: string|null, date: string|null}> */
    private function purpurBuilds(string $version): array
    {
        $data = $this->get('https://api.purpurmc.org/v2/purpur/'.rawurlencode($version));
        $all = $data['builds']['all'] ?? [];
        $builds = array_values(array_filter(is_array($all) ? $all : [], fn (mixed $b): bool => is_string($b) || is_int($b)));

        return array_map(
            fn (string|int $build): array => ['build' => (string) $build, 'channel' => null, 'date' => null],
            array_reverse($builds)
        );
    }

    /** @return list<array<string, mixed>> */
    private function vanillaManifest(): array
    {
        $data = $this->get('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json');

        return array_values(array_filter(is_array($data['versions'] ?? null) ? $data['versions'] : [], 'is_array'));
    }

    /** @return list<array{version: string, stable: bool}> */
    private function vanillaVersions(): array
    {
        $versions = [];
        foreach ($this->vanillaManifest() as $entry) {
            if (is_string($entry['id'] ?? null) && in_array($entry['type'] ?? '', ['release', 'snapshot'], true)) {
                $versions[] = ['version' => $entry['id'], 'stable' => $entry['type'] === 'release'];
            }
        }

        return array_slice($versions, 0, 80);
    }

    /** @return array{url: string, build: null, game_version: string, proxy: false, checksum: array{algo: string, hash: string}|null, java_min: int|null} */
    private function vanillaResolve(string $version): array
    {
        foreach ($this->vanillaManifest() as $entry) {
            if (($entry['id'] ?? null) === $version && is_string($entry['url'] ?? null)) {
                $data = $this->get($entry['url']);
                $url = $data['downloads']['server']['url'] ?? null;
                throw_unless(is_string($url), HttpException::class, 502, 'Mojang does not publish a server jar for that version.');
                $sha1 = $data['downloads']['server']['sha1'] ?? null;
                $java = $data['javaVersion']['majorVersion'] ?? null;

                return [
                    'url' => $url,
                    'build' => null,
                    'game_version' => $version,
                    'proxy' => false,
                    'checksum' => is_string($sha1) ? ['algo' => 'sha1', 'hash' => $sha1] : null,
                    'java_min' => is_int($java) ? $java : null,
                ];
            }
        }

        throw new HttpException(404, 'That Minecraft version was not found in Mojang\'s manifest.');
    }

    /** @return list<array{version: string, stable: bool}> */
    private function pufferfishVersions(): array
    {
        $data = $this->get('https://ci.pufferfish.host/api/json?tree=jobs[name]');
        $versions = [];
        foreach (is_array($data['jobs'] ?? null) ? $data['jobs'] : [] as $job) {
            $name = is_array($job) ? (string) ($job['name'] ?? '') : '';
            if (preg_match('/^Pufferfish-(\d+\.\d+)$/', $name, $match) === 1) {
                $versions[] = ['version' => $match[1], 'stable' => true];
            }
        }
        usort($versions, fn (array $a, array $b): int => version_compare($b['version'], $a['version']));

        return $versions;
    }

    /** @return list<array{build: string, channel: string|null, date: string|null}> */
    private function jenkinsBuilds(string $jobUrl): array
    {
        $data = $this->get($jobUrl.'/api/json?tree=builds[number,result,timestamp]{0,30}');
        $builds = [];
        foreach (is_array($data['builds'] ?? null) ? $data['builds'] : [] as $build) {
            if (is_array($build) && ($build['result'] ?? null) === 'SUCCESS' && isset($build['number'])) {
                $builds[] = [
                    'build' => (string) $build['number'],
                    'channel' => null,
                    'date' => isset($build['timestamp']) ? date('Y-m-d', intdiv((int) $build['timestamp'], 1000)) : null,
                ];
            }
        }

        return $builds;
    }

    private function jenkinsArtifactUrl(string $jobUrl, ?string $build): string
    {
        $data = $this->get($jobUrl.'/'.($build ?? 'lastSuccessfulBuild').'/api/json?tree=artifacts[relativePath,fileName]');
        foreach (is_array($data['artifacts'] ?? null) ? $data['artifacts'] : [] as $artifact) {
            $path = is_array($artifact) ? (string) ($artifact['relativePath'] ?? '') : '';
            if (str_ends_with($path, '.jar') && ! str_contains($path, 'api')) {
                return $jobUrl.'/'.($build ?? 'lastSuccessfulBuild').'/artifact/'.$path;
            }
        }

        throw new HttpException(502, 'No jar artifact found for that build.');
    }

    /** @return list<array{version: string, stable: bool}> */
    private function mohistVersions(): array
    {
        $data = $this->get('https://api.mohistmc.com/project/mohist/versions', list: true);
        $versions = [];
        foreach ($data as $entry) {
            if (is_array($entry) && is_string($entry['name'] ?? null)) {
                $versions[] = ['version' => $entry['name'], 'stable' => true];
            }
        }
        usort($versions, fn (array $a, array $b): int => version_compare($b['version'], $a['version']));

        // The API also lists versions without any builds; hide those.
        return array_values(array_filter(
            $versions,
            fn (array $entry): bool => $this->mohistBuilds($entry['version']) !== []
        ));
    }

    /** @return list<array{build: string, channel: string|null, date: string|null}> */
    private function mohistBuilds(string $version): array
    {
        $data = $this->get('https://api.mohistmc.com/project/mohist/'.rawurlencode($version).'/builds', list: true);
        $builds = [];
        foreach ($data as $build) {
            if (is_array($build) && isset($build['id'])) {
                $builds[] = [
                    'build' => (string) $build['id'],
                    'channel' => null,
                    'date' => is_string($build['build_date'] ?? null) ? mb_substr($build['build_date'], 0, 10) : null,
                ];
            }
        }

        return $builds;
    }

    /** @return list<array<string, mixed>> */
    private function arclightReleases(): array
    {
        $data = $this->get('https://api.github.com/repos/IzzelAliz/Arclight/releases?per_page=30', list: true);

        return array_values(array_filter($data, 'is_array'));
    }

    /** @return list<array{version: string, stable: bool}> */
    private function arclightVersions(): array
    {
        $versions = [];
        foreach ($this->arclightReleases() as $release) {
            if (is_string($release['tag_name'] ?? null)) {
                $versions[] = [
                    'version' => $release['tag_name'],
                    'stable' => ($release['prerelease'] ?? false) !== true,
                ];
            }
        }

        return $versions;
    }

    /** @return list<array{build: string, channel: string|null, date: string|null}> */
    private function arclightBuilds(string $version): array
    {
        foreach ($this->arclightReleases() as $release) {
            if (($release['tag_name'] ?? null) !== $version) {
                continue;
            }
            $builds = [];
            foreach (is_array($release['assets'] ?? null) ? $release['assets'] : [] as $asset) {
                $name = is_array($asset) ? (string) ($asset['name'] ?? '') : '';
                if (str_ends_with(mb_strtolower($name), '.jar')) {
                    $builds[] = ['build' => $name, 'channel' => null, 'date' => $release['published_at'] ?? null];
                }
            }

            return $builds;
        }

        return [];
    }

    private function arclightJarUrl(string $version, ?string $build): string
    {
        foreach ($this->arclightReleases() as $release) {
            if (($release['tag_name'] ?? null) !== $version) {
                continue;
            }
            foreach (is_array($release['assets'] ?? null) ? $release['assets'] : [] as $asset) {
                if (! is_array($asset)) {
                    continue;
                }
                $name = (string) ($asset['name'] ?? '');
                if (str_ends_with(mb_strtolower($name), '.jar')
                    && ($build === null || $build === $name)
                    && is_string($asset['browser_download_url'] ?? null)) {
                    return $asset['browser_download_url'];
                }
            }
        }

        throw new HttpException(502, 'No Arclight jar found for that release.');
    }

    /** @return array<mixed> */
    private function get(string $url, bool $list = false): array
    {
        return Cache::remember('software-catalog:'.sha1($url), str_contains($url, 'api.github.com') ? 3600 : 600, function () use ($url, $list): array {
            try {
                $response = Http::acceptJson()
                    ->withUserAgent((string) config('minecraft.user_agent'))
                    ->connectTimeout(5)
                    ->timeout(20)
                    ->get($url);
            } catch (ConnectionException $exception) {
                throw new HttpException(502, 'Could not reach the official download API. Please try again.', $exception);
            }

            if ($response->status() === 403 && str_contains($url, 'api.github.com')) {
                throw new HttpException(502, 'GitHub rate limit reached for Arclight releases. Try again in a few minutes.');
            }
            throw_unless($response->successful(), HttpException::class, 502, 'The official download API returned an error. Please try again.');
            $data = $response->json();
            throw_unless(is_array($data), HttpException::class, 502, 'The official download API returned an unreadable response.');

            return $list ? array_values($data) : $data;
        });
    }
}
