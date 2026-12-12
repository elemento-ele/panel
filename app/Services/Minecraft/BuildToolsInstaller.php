<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use FilesystemIterator;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Pterodactyl\Models\Server;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Symfony\Component\Process\Process;
use Throwable;

/**
 * Spigot via the official BuildTools (hub.spigotmc.org). Spigot publishes
 * no jar to download, so one is compiled — never mirrored from elsewhere.
 *
 * Two real execution paths, chosen by preflight:
 *  1. Panel-side (preferred): the panel host has Java + git, so the queued
 *     job downloads BuildTools, compiles for 10–30 minutes while the game
 *     server keeps running, then stops the server, backs up, swaps the
 *     compiled jar in (size-verified against the Wings listing) and
 *     restarts it. Downtime is only the swap.
 *  2. Container bootstrap: panel host lacks Java/git (or hub.spigotmc.org
 *     refuses the panel), so BuildTools.jar is pulled onto the server and
 *     the startup command compiles Spigot inside the container on first
 *     start, where the Java image guarantees a JDK. Needs startup.update
 *     permission and a standard startup command; progress is in the
 *     console. If neither path is possible the install fails with the
 *     exact preflight reason — nothing is faked.
 *
 * A locally compiled jar has no published checksum, and none is claimed.
 */
class BuildToolsInstaller
{
    public const string BUILDTOOLS_URL = 'https://hub.spigotmc.org/jenkins/job/BuildTools/lastSuccessfulBuild/artifact/target/BuildTools.jar';

    public function __construct(
        private MinecraftInstaller $installer,
        private ServerStartup $startup,
        private ServerPowerGuard $power,
    ) {}

    /**
     * What the panel host can do, for honest errors and tests.
     *
     * @return array{java: string|null, git: string|null, missing: list<string>}
     */
    public function preflight(): array
    {
        $java = $this->binaryVersion((string) config('minecraft.buildtools.java_binary', 'java'), '-version');
        $git = $this->binaryVersion((string) config('minecraft.buildtools.git_binary', 'git'), '--version');

        $missing = [];
        if ($java === null) {
            $missing[] = 'Java';
        }
        if ($git === null) {
            $missing[] = 'git';
        }

        return ['java' => $java, 'git' => $git, 'missing' => $missing];
    }

    /**
     * Compile (or set up compilation of) Spigot $version and install it as
     * $jar. Status messages go to $status for install_status polling.
     *
     * @param  (callable(string): void)|null  $status
     * @return array{jar: string, backup: string|null, warning: string|null, mode: string, power: array{was_online: bool, restarted: bool, note: string|null}}
     */
    public function install(Server $server, string $version, string $jar, bool $backup, bool $canChangeStartup, ?callable $status = null): array
    {
        LoaderInstaller::assertSafeVersion($version, 'spigot');
        $jar = MinecraftInstaller::safeFilename($jar);
        $preflight = $this->preflight();

        if ($preflight['missing'] === []) {
            try {
                return $this->compileOnPanel($server, $version, $jar, $backup, $status);
            } catch (HttpException $exception) {
                if (! $canChangeStartup) {
                    throw $exception;
                }
                // hub.spigotmc.org sometimes refuses datacenter IPs; the
                // node may still pull it. Fall back honestly, with the
                // panel-side failure in the warning.
                Log::warning('Panel-side BuildTools failed, falling back to container bootstrap', [
                    'server_id' => $server->id,
                    'error' => $exception->getMessage(),
                ]);
                $result = $this->bootstrapInContainer($server, $version, $jar, $backup, $status);
                $result['warning'] = trim(($result['warning'] ?? '').' Panel-side compile failed ('.$exception->getMessage().'), so Spigot will compile inside the server on first start instead.');

                return $result;
            }
        }

        if (! $canChangeStartup) {
            throw new HttpException(422, 'Spigot must be compiled with BuildTools, but this panel host is missing '.implode(' and ', $preflight['missing']).', and your account cannot change the startup command (startup.update permission) to compile it inside the server instead. Nothing was changed. Paper/Purpur run Spigot plugins without compiling.');
        }

        if ($status !== null) {
            $status('Panel host is missing '.implode(' and ', $preflight['missing']).', so Spigot will compile inside the server on first start…');
        }

        return $this->bootstrapInContainer($server, $version, $jar, $backup, $status);
    }

    /**
     * Startup command compiling Spigot once, then launching it. The version
     * and jar are validated before they reach this shell string.
     */
    public function bootstrapStartup(string $version, string $jar): string
    {
        $marker = LoaderInstaller::MARKER;

        return 'if [ ! -f '.$jar.' ]; then '
            .'command -v git >/dev/null 2>&1 || { echo "['.$marker.'] git is missing in this server image, so BuildTools cannot compile Spigot. Switch to a Java image with git, or install Paper/Purpur instead."; exit 1; }; '
            .'echo "['.$marker.'] Compiling Spigot '.$version.' with BuildTools - this takes 10-30 minutes, please wait..."; '
            .'git config --global user.email "hostimet@localhost"; git config --global user.name "Hostimet"; '
            .'java -jar BuildTools.jar --rev '.$version.' || { echo "['.$marker.'] BuildTools failed - see the errors above."; exit 1; }; '
            .'fi; java -Xms128M -XX:MaxRAMPercentage=95.0 -jar {{SERVER_JARFILE}} nogui';
    }

    /**
     * @param  (callable(string): void)|null  $status
     * @return array{jar: string, backup: string|null, warning: string|null, mode: string, power: array{was_online: bool, restarted: bool, note: string|null}}
     */
    private function compileOnPanel(Server $server, string $version, string $jar, bool $backup, ?callable $status): array
    {
        $workDir = sys_get_temp_dir().'/hostimet-buildtools-'.bin2hex(random_bytes(6));
        throw_unless(mkdir($workDir, 0700, true), HttpException::class, 500, 'Could not create a temporary build directory.');

        try {
            if ($status !== null) {
                $status('Downloading official BuildTools from hub.spigotmc.org…');
            }
            $buildTools = $workDir.'/BuildTools.jar';
            try {
                $response = Http::withUserAgent((string) config('minecraft.user_agent'))
                    ->connectTimeout(10)->timeout(300)->sink($buildTools)->get(self::BUILDTOOLS_URL);
            } catch (Throwable $exception) {
                throw new HttpException(502, 'Could not download BuildTools from hub.spigotmc.org: '.$exception->getMessage());
            }
            throw_unless(
                $response->successful() && is_file($buildTools) && filesize($buildTools) > 100000,
                HttpException::class,
                502,
                'hub.spigotmc.org did not return BuildTools.jar (HTTP '.$response->status().'). It sometimes blocks datacenter IPs.'
            );

            if ($status !== null) {
                $status('Compiling Spigot '.$version.' with BuildTools — this takes 10–30 minutes. Your server keeps running meanwhile.');
            }
            $this->runBuildTools($workDir, $version, $status);

            $compiled = $this->findCompiledJar($workDir, $version);
            throw_if($compiled === null, HttpException::class, 502, 'BuildTools finished without producing a spigot-'.$version.'.jar. Spigot may not have a release for this version yet.');

            $bytes = file_get_contents($compiled);
            throw_if($bytes === false || $bytes === '', HttpException::class, 502, 'The compiled Spigot jar could not be read.');

            // Only the swap needs the server stopped.
            $guarded = $this->power->run($server, 'the Spigot install', function () use ($server, $version, $jar, $backup, $bytes, $status): array {
                if ($status !== null) {
                    $status('Spigot '.$version.' compiled. Swapping the jar in…');
                }
                $backupName = $backup ? $this->installer->backup($server, 'spigot '.$version.' install') : null;
                $this->swapJar($server, $jar, $bytes);
                $this->installer->recordSoftware($server, 'spigot', $version, 'buildtools');
                $this->installer->setVariable($server, 'SERVER_JARFILE', $jar);
                $this->installer->setVariable($server, 'MINECRAFT_VERSION', $version);

                return [
                    'jar' => $jar,
                    'backup' => $backupName,
                    'warning' => $backup && $backupName === null
                        ? 'Installed without a backup: the backup could not be started (backup limit is '.(int) ($server->backup_limit ?? 0).').'
                        : null,
                    'mode' => 'compiled',
                ];
            }, $status);

            return [...$guarded['result'], 'power' => $guarded['power']];
        } finally {
            $this->removeDirectory($workDir);
        }
    }

    /**
     * @param  (callable(string): void)|null  $status
     * @return array{jar: string, backup: string|null, warning: string|null, mode: string, power: array{was_online: bool, restarted: bool, note: string|null}}
     */
    private function bootstrapInContainer(Server $server, string $version, string $jar, bool $backup, ?callable $status): array
    {
        $currentStartup = (string) ($server->startup ?? '');
        throw_unless(
            str_contains($currentStartup, 'SERVER_JARFILE') || str_contains($currentStartup, LoaderInstaller::MARKER),
            HttpException::class,
            422,
            'This server has a custom startup command, so the BuildTools bootstrap will not overwrite it. Nothing was changed.'
        );

        $guarded = $this->power->run($server, 'the Spigot install', function () use ($server, $version, $jar, $backup, $currentStartup, $status): array {
            if ($status !== null) {
                $status('Downloading official BuildTools onto the server…');
            }
            $backupName = $backup ? $this->installer->backup($server, 'spigot '.$version.' install') : null;
            $this->installer->pullFile($server, self::BUILDTOOLS_URL, '/', 'BuildTools.jar');
            $names = array_column($this->installer->listDirectory($server, '/'), 'name');
            throw_unless(in_array('BuildTools.jar', $names, true), HttpException::class, 502, 'BuildTools.jar did not land on the server (hub.spigotmc.org may be refusing the node).');

            $previous = str_contains($currentStartup, LoaderInstaller::MARKER) ? null : $currentStartup;
            $this->startup->update($server, $this->bootstrapStartup($version, $jar));
            try {
                $this->installer->writeFile($server, '/.hostimet-loader.json', json_encode([
                    'loader' => 'spigot-buildtools',
                    'version' => $version,
                    'minecraft' => $version,
                    'jar' => $jar,
                    'previous_startup' => $previous,
                    'installed_at' => now()->toIso8601String(),
                ], JSON_THROW_ON_ERROR));
            } catch (Throwable) {
                // Best-effort record; the bootstrap itself is in place.
            }
            $this->installer->recordSoftware($server, 'spigot', $version, 'buildtools-bootstrap');
            $this->installer->setVariable($server, 'SERVER_JARFILE', $jar);
            $this->installer->setVariable($server, 'MINECRAFT_VERSION', $version);

            return [
                'jar' => $jar,
                'backup' => $backupName,
                'warning' => 'Spigot '.$version.' compiles inside the server on the next start — watch the console, it takes 10–30 minutes the first time. Later starts skip compiling.',
                'mode' => 'bootstrap',
            ];
        }, $status);

        return [...$guarded['result'], 'power' => $guarded['power']];
    }

    /** @param (callable(string): void)|null $status */
    private function runBuildTools(string $workDir, string $version, ?callable $status): void
    {
        $process = new Process(
            [(string) config('minecraft.buildtools.java_binary', 'java'), '-jar', 'BuildTools.jar', '--rev', $version],
            $workDir,
            [
                'GIT_AUTHOR_NAME' => 'Hostimet',
                'GIT_AUTHOR_EMAIL' => 'hostimet@localhost',
                'GIT_COMMITTER_NAME' => 'Hostimet',
                'GIT_COMMITTER_EMAIL' => 'hostimet@localhost',
                'HOME' => $workDir,
            ],
            null,
            (float) config('minecraft.buildtools.timeout_seconds', 3600),
        );

        $tail = [];
        $lastStatus = 0;
        try {
            $process->run(function (string $type, string $buffer) use (&$tail, &$lastStatus, $status, $version): void {
                foreach (preg_split('/\r\n|\r|\n/', $buffer) ?: [] as $line) {
                    $line = trim($line);
                    if ($line !== '') {
                        $tail[] = $line;
                        $tail = array_slice($tail, -20);
                    }
                }
                // Status writes hit the cache; throttle to every 10 seconds.
                if ($status !== null && time() - $lastStatus >= 10 && $tail !== []) {
                    $lastStatus = time();
                    $status('Compiling Spigot '.$version.'… '.mb_substr((string) end($tail), 0, 160));
                }
            });
        } catch (Throwable $exception) {
            throw new HttpException(502, 'BuildTools could not run: '.$exception->getMessage());
        }

        throw_unless(
            $process->isSuccessful(),
            HttpException::class,
            502,
            'BuildTools failed to compile Spigot '.$version.'. Last output: '.implode(' | ', array_slice($tail, -5))
        );
    }

    private function findCompiledJar(string $workDir, string $version): ?string
    {
        $exact = $workDir.'/spigot-'.$version.'.jar';
        if (is_file($exact)) {
            return $exact;
        }
        foreach (glob($workDir.'/spigot-*.jar') ?: [] as $candidate) {
            if (! str_contains($candidate, 'sources') && ! str_contains($candidate, 'shaded')) {
                return $candidate;
            }
        }

        return null;
    }

    /** Stage, size-verify, swap, verify — same contract as software installs. */
    private function swapJar(Server $server, string $jar, string $bytes): void
    {
        $staging = '.hostimet-'.$jar;
        $previous = '.hostimet-previous-'.$jar;
        $this->installer->writeFile($server, '/'.$staging, $bytes);

        $listing = collect($this->installer->listDirectory($server, '/'))->keyBy('name');
        $staged = $listing->get($staging);
        throw_unless(
            $staged !== null && (int) ($staged['size'] ?? -1) === mb_strlen($bytes),
            HttpException::class,
            502,
            'The compiled jar did not land on the server intact. Nothing was changed.'
        );

        $movedAside = false;
        try {
            if ($listing->has($previous)) {
                $this->installer->deleteFiles($server, '/', [$previous]);
            }
            if ($listing->has($jar)) {
                $this->installer->renameFiles($server, '/', [['from' => $jar, 'to' => $previous]]);
                $movedAside = true;
            }
            $this->installer->renameFiles($server, '/', [['from' => $staging, 'to' => $jar]]);
        } catch (Throwable $exception) {
            try {
                $now = array_column($this->installer->listDirectory($server, '/'), 'name');
                if ($movedAside && ! in_array($jar, $now, true) && in_array($previous, $now, true)) {
                    $this->installer->renameFiles($server, '/', [['from' => $previous, 'to' => $jar]]);
                }
                if (in_array($staging, $now, true)) {
                    $this->installer->deleteFiles($server, '/', [$staging]);
                }
            } catch (Throwable) {
                // Best effort; surface the original error.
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
    }

    private function binaryVersion(string $binary, string $flag): ?string
    {
        try {
            $process = new Process([$binary, $flag], null, null, null, 15);
            $process->run();
            $output = trim($process->getOutput()."\n".$process->getErrorOutput());
            if (! $process->isSuccessful() || $output === '') {
                return null;
            }

            return mb_substr((string) strtok($output, "\n"), 0, 120);
        } catch (Throwable) {
            return null;
        }
    }

    private function removeDirectory(string $directory): void
    {
        if (! is_dir($directory)) {
            return;
        }
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($directory, FilesystemIterator::SKIP_DOTS),
            RecursiveIteratorIterator::CHILD_FIRST,
        );
        foreach ($iterator as $file) {
            if ($file instanceof SplFileInfo) {
                $file->isDir() ? @rmdir($file->getPathname()) : @unlink($file->getPathname());
            }
        }
        @rmdir($directory);
    }
}
