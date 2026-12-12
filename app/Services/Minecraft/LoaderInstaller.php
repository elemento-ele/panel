<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Support\Facades\Http;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Auto-installs the mod loader a .mrpack declares in its index dependencies.
 *
 * Honest per-loader paths, because the loaders distribute differently:
 *  - Fabric / Quilt publish a ready-to-run server launch jar through their
 *    official meta APIs, so it is pulled onto Wings and SERVER_JARFILE is
 *    pointed at it. Fully automatic.
 *  - Forge / NeoForge only publish an installer that must execute inside
 *    the server container (Wings has no "run this command" API for a stopped
 *    server). The official installer jar is pulled onto Wings and the
 *    startup command becomes a small bootstrap: on start, if the loader
 *    libraries are missing it runs the installer headlessly first, then
 *    launches the server. This needs the startup.update permission and a
 *    standard startup command; without either, the installer is still
 *    downloaded and the result explains the manual step instead of faking
 *    an install. The previous startup command is recorded on Wings in
 *    .hostimet-loader.json so it can be restored.
 */
class LoaderInstaller
{
    public const string MARKER = 'hostimet-bootstrap';

    /** mrpack dependency key => loader id */
    private const array DEPENDENCY_KEYS = [
        'fabric-loader' => 'fabric',
        'quilt-loader' => 'quilt',
        'forge' => 'forge',
        'neoforge' => 'neoforge',
    ];

    public function __construct(
        private MinecraftInstaller $installer,
        private ServerStartup $startup,
    ) {}

    /** Versions end up in URLs and a shell startup string: keep them strict. */
    public static function assertSafeVersion(string $version, string $what): void
    {
        throw_unless(
            preg_match('/^[A-Za-z0-9][A-Za-z0-9._+-]*$/', $version) === 1,
            HttpException::class,
            422,
            'The pack declares an unsafe '.$what.' version ('.$version.'), so the loader was not installed.'
        );
    }

    /**
     * Loader plan from mrpack dependencies, or null when the pack declares
     * no loader (datapack-style packs, or minecraft only).
     *
     * @param  array<string, string>  $dependencies
     * @return array{loader: string, version: string, minecraft: string|null}|null
     */
    public function plan(array $dependencies): ?array
    {
        foreach (self::DEPENDENCY_KEYS as $key => $loader) {
            if (isset($dependencies[$key])) {
                $version = $dependencies[$key];
                $minecraft = $dependencies['minecraft'] ?? null;
                self::assertSafeVersion($version, $loader);
                if ($minecraft !== null) {
                    self::assertSafeVersion($minecraft, 'minecraft');
                }

                return ['loader' => $loader, 'version' => $version, 'minecraft' => $minecraft];
            }
        }

        return null;
    }

    /** Block before touching files when the Docker image Java is too old. */
    public function assertJava(Server $server, ?string $minecraft): void
    {
        $needed = SoftwareCatalog::javaForGameVersion($minecraft);
        $imageJava = MinecraftInstaller::javaFromImage($server->image ?? null);
        if ($needed !== null && $imageJava !== null && $imageJava < $needed) {
            throw new HttpException(422, 'This pack needs Minecraft '.$minecraft.' (Java '.$needed.'), but this server image is Java '.$imageJava.'. Switch the Java version first, then install the pack. Nothing was changed.');
        }
    }

    /**
     * Install the planned loader. Returns an honest status:
     * installed (fabric/quilt jar ready), bootstrap (forge/neoforge
     * installer runs on first start), or installer_ready (downloaded only,
     * manual step explained).
     *
     * @param  array{loader: string, version: string, minecraft: string|null}  $plan
     * @return array{loader: string, version: string, minecraft: string|null, status: string, jar: string|null, message: string}
     */
    public function install(Server $server, array $plan, bool $canChangeStartup): array
    {
        $this->assertJava($server, $plan['minecraft']);

        return match ($plan['loader']) {
            'fabric', 'quilt' => $this->installLaunchJar($server, $plan, $canChangeStartup),
            'forge', 'neoforge' => $this->installViaBootstrap($server, $plan, $canChangeStartup),
            default => throw new HttpException(422, 'Unknown loader '.$plan['loader'].'.'),
        };
    }

    /**
     * Startup command that runs the official installer once, then launches.
     * Versions are regex-validated before they reach this shell string.
     *
     * @param  array{loader: string, version: string, minecraft: string|null}  $plan
     */
    public function bootstrapStartup(array $plan, string $installerJar): string
    {
        $version = $plan['version'];
        $minecraft = (string) $plan['minecraft'];
        $java = 'java -Xms128M -XX:MaxRAMPercentage=95.0';

        if ($plan['loader'] === 'neoforge') {
            $args = 'libraries/net/neoforged/neoforge/'.$version.'/unix_args.txt';

            return 'if [ ! -f '.$args.' ]; then echo "['.self::MARKER.'] Installing NeoForge '.$version.'..."; java -jar '.$installerJar.' --installServer; fi; '.$java.' @user_jvm_args.txt @'.$args.' nogui';
        }

        // Forge 1.17+ launches through unix_args.txt; older Forge produces a
        // runnable universal jar in the server root.
        if (version_compare($minecraft, '1.17', '>=')) {
            $args = 'libraries/net/minecraftforge/forge/'.$minecraft.'-'.$version.'/unix_args.txt';

            return 'if [ ! -f '.$args.' ]; then echo "['.self::MARKER.'] Installing Forge '.$version.' for Minecraft '.$minecraft.'..."; java -jar '.$installerJar.' --installServer; fi; '.$java.' @user_jvm_args.txt @'.$args.' nogui';
        }

        $jar = 'forge-'.$minecraft.'-'.$version.'.jar';

        return 'if [ ! -f '.$jar.' ]; then echo "['.self::MARKER.'] Installing Forge '.$version.' for Minecraft '.$minecraft.'..."; java -jar '.$installerJar.' --installServer; fi; '.$java.' -jar '.$jar.' nogui';
    }

    /**
     * @param  array{loader: string, version: string, minecraft: string|null}  $plan
     * @return array{loader: string, version: string, minecraft: string|null, status: string, jar: string|null, message: string}
     */
    private function installLaunchJar(Server $server, array $plan, bool $canChangeStartup): array
    {
        $loader = $plan['loader'];
        $minecraft = $plan['minecraft'];
        throw_if($minecraft === null, HttpException::class, 422, 'This pack does not declare a Minecraft version, so the '.$loader.' server jar cannot be resolved.');

        $meta = $loader === 'fabric' ? 'https://meta.fabricmc.net/v2' : 'https://meta.quiltmc.org/v3';
        $installerVersion = $this->latestInstallerVersion($meta.'/versions/installer', $loader);
        $url = $meta.'/versions/loader/'.rawurlencode($minecraft).'/'.rawurlencode($plan['version']).'/'.rawurlencode($installerVersion).'/server/jar';
        $jar = $loader.'-server-launch.jar';

        $this->installer->pullFile($server, $url, '/', $jar);
        $names = array_column($this->installer->listDirectory($server, '/'), 'name');
        throw_unless(in_array($jar, $names, true), HttpException::class, 502, 'The '.$loader.' server jar did not land on the server.');

        // A previous Forge/NeoForge bootstrap startup would ignore the new
        // jar; restore the recorded standard startup when we may.
        if ($canChangeStartup && str_contains((string) $server->startup, self::MARKER)) {
            $previous = $this->recordedPreviousStartup($server);
            $this->startup->update($server, $previous ?? 'java -Xms128M -XX:MaxRAMPercentage=95.0 -jar {{SERVER_JARFILE}} nogui');
        }

        $this->installer->setVariable($server, 'SERVER_JARFILE', $jar);
        $this->installer->recordSoftware($server, $loader, $minecraft, $plan['version']);
        $this->recordLoader($server, $plan, $jar, null);

        return [
            ...$plan,
            'status' => 'installed',
            'jar' => $jar,
            'message' => ucfirst($loader).' loader '.$plan['version'].' for Minecraft '.$minecraft.' installed as '.$jar.'.',
        ];
    }

    /**
     * @param  array{loader: string, version: string, minecraft: string|null}  $plan
     * @return array{loader: string, version: string, minecraft: string|null, status: string, jar: string|null, message: string}
     */
    private function installViaBootstrap(Server $server, array $plan, bool $canChangeStartup): array
    {
        $loader = $plan['loader'];
        $version = $plan['version'];
        $minecraft = $plan['minecraft'];

        if ($loader === 'forge') {
            throw_if($minecraft === null, HttpException::class, 422, 'This pack does not declare a Minecraft version, so the Forge installer cannot be resolved.');
            $installerJar = 'forge-'.$minecraft.'-'.$version.'-installer.jar';
            $url = 'https://maven.minecraftforge.net/net/minecraftforge/forge/'.$minecraft.'-'.$version.'/'.$installerJar;
        } else {
            $installerJar = 'neoforge-'.$version.'-installer.jar';
            $url = 'https://maven.neoforged.net/releases/net/neoforged/neoforge/'.$version.'/'.$installerJar;
        }

        $this->installer->pullFile($server, $url, '/', $installerJar);
        $names = array_column($this->installer->listDirectory($server, '/'), 'name');
        throw_unless(in_array($installerJar, $names, true), HttpException::class, 502, 'The '.ucfirst($loader).' installer did not land on the server.');

        $bootstrap = $this->bootstrapStartup($plan, $installerJar);
        $currentStartup = (string) ($server->startup ?? '');
        $standardStartup = str_contains($currentStartup, 'SERVER_JARFILE') || str_contains($currentStartup, self::MARKER);

        if (! $canChangeStartup || ! $standardStartup) {
            $reason = ! $canChangeStartup
                ? 'your account cannot change the startup command (startup.update permission)'
                : 'this server has a custom startup command that will not be overwritten';
            $this->recordLoader($server, $plan, $installerJar, null);

            return [
                ...$plan,
                'status' => 'installer_ready',
                'jar' => $installerJar,
                'message' => ucfirst($loader).' '.$version.' installer downloaded as '.$installerJar.', but it was not wired up because '.$reason.'. Run it once with: java -jar '.$installerJar.' --installServer, then set the startup command to launch the installed server.',
            ];
        }

        $previous = str_contains($currentStartup, self::MARKER)
            ? $this->recordedPreviousStartup($server)
            : $currentStartup;
        $this->startup->update($server, $bootstrap);
        $this->recordLoader($server, $plan, $installerJar, $previous);
        if ($minecraft !== null) {
            $this->installer->recordSoftware($server, $loader, $minecraft, $version);
        }

        return [
            ...$plan,
            'status' => 'bootstrap',
            'jar' => $installerJar,
            'message' => ucfirst($loader).' '.$version.' installer is ready. On the next start it installs itself first (watch the console, a few minutes), then the server launches. Later starts skip the installer.',
        ];
    }

    private function latestInstallerVersion(string $url, string $loader): string
    {
        try {
            $response = Http::withUserAgent((string) config('minecraft.user_agent'))
                ->connectTimeout(5)->timeout(30)->get($url);
        } catch (Throwable) {
            throw new HttpException(502, 'Could not reach the official '.ucfirst($loader).' meta API to resolve the installer version.');
        }
        throw_unless($response->successful(), HttpException::class, 502, 'The official '.ucfirst($loader).' meta API returned an error.');

        $versions = $response->json();
        foreach (is_array($versions) ? $versions : [] as $entry) {
            if (is_array($entry) && ($entry['stable'] ?? false) === true && is_string($entry['version'] ?? null)) {
                self::assertSafeVersion($entry['version'], $loader.' installer');

                return $entry['version'];
            }
        }
        $firstEntry = is_array($versions) && is_array($versions[0] ?? null) ? $versions[0] : [];
        $first = $firstEntry['version'] ?? null;
        throw_unless(is_string($first), HttpException::class, 502, 'No '.ucfirst($loader).' installer version is published right now.');
        self::assertSafeVersion($first, $loader.' installer');

        return $first;
    }

    /** @param array{loader: string, version: string, minecraft: string|null} $plan */
    private function recordLoader(Server $server, array $plan, string $jar, ?string $previousStartup): void
    {
        try {
            $this->installer->writeFile($server, '/.hostimet-loader.json', json_encode([
                ...$plan,
                'jar' => $jar,
                'previous_startup' => $previousStartup,
                'installed_at' => now()->toIso8601String(),
            ], JSON_THROW_ON_ERROR));
        } catch (Throwable) {
            // Best-effort record; the install itself already landed.
        }
    }

    private function recordedPreviousStartup(Server $server): ?string
    {
        $contents = $this->installer->readFile($server, '/.hostimet-loader.json');
        $data = $contents === null ? null : json_decode($contents, true);
        $previous = is_array($data) ? ($data['previous_startup'] ?? null) : null;

        return is_string($previous) && $previous !== '' && ! str_contains($previous, self::MARKER) ? $previous : null;
    }
}
