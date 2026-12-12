<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Pterodactyl\Contracts\Servers\ReadsLiveServerState;
use Pterodactyl\Contracts\Servers\SendsServerPower;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\MinecraftCrashSetting;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Crash auto-restart + crash reports.
 *
 * A scheduled command polls Wings every minute for servers with the
 * feature enabled. A crash is "was online, now offline, and nobody asked
 * for the stop": every panel power action (user, install guard, schedule
 * task, bulk command) flags intentional stops here first, and a server
 * seen in "stopping" is treated as a graceful stop. Restarts are capped
 * per rolling hour with exponential backoff; hitting the cap leaves the
 * server stopped and says so in the activity log instead of loop-restarting
 * a broken server forever.
 *
 * Known limit: typing `stop` in the console is flagged too (the command
 * endpoint reports it), but a plugin stopping the server itself looks
 * exactly like a crash and will be restarted.
 */
class CrashWatch
{
    private const array ONLINE_STATES = ['running', 'starting'];

    private const array OFFLINE_STATES = ['offline', 'stopped'];

    /** How long an intentional-stop flag covers the offline transition. */
    private const int INTENTIONAL_MINUTES = 30;

    public function __construct(
        private ReadsLiveServerState $state,
        private SendsServerPower $power,
        private MinecraftInstaller $installer,
    ) {}

    /**
     * Flag a panel-initiated power action so the watcher does not treat
     * the resulting offline transition as a crash. Called from every power
     * path; a no-op for servers without the feature row yet (cache covers
     * the gap if it is enabled moments later).
     */
    public static function flagPowerAction(Server $server, string $signal): void
    {
        try {
            if (in_array($signal, ['stop', 'kill', 'restart'], true)) {
                Cache::put(self::cacheKey($server), true, now()->addMinutes(self::INTENTIONAL_MINUTES));
                MinecraftCrashSetting::where('server_id', $server->id)->update([
                    'intentional_stop_until' => now()->addMinutes(self::INTENTIONAL_MINUTES),
                    'pending_restart_at' => null,
                ]);
            } elseif ($signal === 'start') {
                Cache::forget(self::cacheKey($server));
                MinecraftCrashSetting::where('server_id', $server->id)->update([
                    'intentional_stop_until' => null,
                ]);
            }
        } catch (Throwable $exception) {
            // Never let crash-watch bookkeeping break a power action.
            Log::warning('Crash watch flag failed', ['server_id' => $server->id, 'error' => $exception->getMessage()]);
        }
    }

    /** Console `stop`/`restart` typed by a user is intentional too. */
    public static function flagConsoleCommand(Server $server, string $command): void
    {
        $first = mb_strtolower(trim(explode(' ', trim($command))[0]));
        if (in_array($first, ['stop', 'restart'], true)) {
            self::flagPowerAction($server, $first === 'restart' ? 'restart' : 'stop');
        }
    }

    public function settings(Server $server): MinecraftCrashSetting
    {
        return MinecraftCrashSetting::firstOrNew(
            ['server_id' => $server->id],
            ['enabled' => false, 'max_restarts_per_hour' => 3, 'backoff_seconds' => 30],
        );
    }

    /**
     * Save settings. Enabling seeds last_state from the live server so a
     * server that was already offline is never "crashed" into a restart.
     */
    public function update(Server $server, bool $enabled, int $maxRestarts, int $backoffSeconds): MinecraftCrashSetting
    {
        throw_unless($maxRestarts >= 1 && $maxRestarts <= 20, HttpException::class, 422, 'Max restarts per hour must be between 1 and 20.');
        throw_unless($backoffSeconds >= 0 && $backoffSeconds <= 3600, HttpException::class, 422, 'Backoff must be between 0 and 3600 seconds.');

        $settings = $this->settings($server);
        $settings->enabled = $enabled;
        $settings->max_restarts_per_hour = $maxRestarts;
        $settings->backoff_seconds = $backoffSeconds;
        if (! $enabled) {
            $settings->pending_restart_at = null;
        } elseif ($settings->last_state === null) {
            try {
                $settings->last_state = $this->state->read($server)->state;
            } catch (Throwable) {
                // First poll will record the state without acting on it.
            }
        }
        $settings->save();

        return $settings;
    }

    /** Poll every enabled server once. Returns how many were checked. */
    public function pollAll(): int
    {
        $checked = 0;
        MinecraftCrashSetting::where('enabled', true)->with('server')->chunkById(50, function ($rows) use (&$checked): void {
            foreach ($rows as $settings) {
                $server = $settings->server;
                if (! $server instanceof Server || $server->status !== null) {
                    continue; // suspended / installing / restoring: hands off
                }
                try {
                    $this->poll($server, $settings);
                    $checked++;
                } catch (Throwable $exception) {
                    Log::warning('Crash watch poll failed', [
                        'server_id' => $settings->server_id,
                        'error' => $exception->getMessage(),
                    ]);
                }
            }
        });

        return $checked;
    }

    /** One watcher step for one server. */
    public function poll(Server $server, ?MinecraftCrashSetting $settings = null): void
    {
        $settings ??= $this->settings($server);
        if (! $settings->enabled) {
            return;
        }

        $current = $this->state->read($server)->state;
        $previous = $settings->last_state;
        $settings->last_state = $current;

        if (in_array($current, self::ONLINE_STATES, true)) {
            // Back up (by us or anyone): cancel any pending restart and
            // forget the intentional flag. The hourly window resets itself
            // when it ages out at crash time.
            $settings->pending_restart_at = null;
            $settings->intentional_stop_until = null;
            Cache::forget(self::cacheKey($server));
            $settings->save();

            return;
        }

        if ($current === 'stopping') {
            // A graceful stop in progress is never a crash, whoever sent it.
            $settings->intentional_stop_until = now()->addMinutes(self::INTENTIONAL_MINUTES);
            $settings->pending_restart_at = null;
            $settings->save();

            return;
        }

        if (! in_array($current, self::OFFLINE_STATES, true)) {
            $settings->save();

            return;
        }

        // Offline. A due pending restart fires first.
        if ($settings->pending_restart_at !== null) {
            if ($this->intentional($server, $settings)) {
                $settings->pending_restart_at = null;
                $settings->save();

                return;
            }
            if ($settings->pending_restart_at->isPast()) {
                $settings->pending_restart_at = null;
                $settings->last_restart_at = now();
                $settings->last_state = 'starting';
                $settings->save();
                $this->power->send($server, 'start');
                Activity::event('server:minecraft.crash-restart')->subject($server)
                    ->property(['attempt' => $settings->restart_count, 'max_per_hour' => $settings->max_restarts_per_hour])
                    ->log();
            } else {
                $settings->save();
            }

            return;
        }

        // Fresh online -> offline transition nobody asked for = crash.
        $wasOnline = in_array($previous, self::ONLINE_STATES, true);
        if (! $wasOnline || $this->intentional($server, $settings)) {
            $settings->save();

            return;
        }

        $settings->last_crash_at = now();
        if ($settings->restart_window_started_at === null
            || $settings->restart_window_started_at->addHour()->isPast()) {
            $settings->restart_window_started_at = now();
            $settings->restart_count = 0;
        }

        if ($settings->restart_count >= $settings->max_restarts_per_hour) {
            $settings->save();
            Activity::event('server:minecraft.crash-restart-limit')->subject($server)
                ->property(['max_per_hour' => $settings->max_restarts_per_hour])
                ->log();

            return;
        }

        $settings->restart_count++;
        $delay = (int) min(3600, $settings->backoff_seconds * (2 ** ($settings->restart_count - 1)));
        $settings->pending_restart_at = now()->addSeconds($delay);
        $settings->save();
        Activity::event('server:minecraft.crash-detected')->subject($server)
            ->property(['restart_in_seconds' => $delay, 'attempt' => $settings->restart_count])
            ->log();
    }

    /**
     * Real crash-reports/*.txt listing, newest first.
     *
     * @return list<array{name: string, size: int|null, modified_at: string|null}>
     */
    public function reports(Server $server): array
    {
        $reports = [];
        foreach ($this->installer->listDirectory($server, '/crash-reports') as $file) {
            $name = (string) ($file['name'] ?? '');
            if (($file['file'] ?? true) && str_ends_with(mb_strtolower($name), '.txt')) {
                $reports[] = [
                    'name' => $name,
                    'size' => $file['size'] ?? null,
                    'modified_at' => $file['modified'] ?? null,
                ];
            }
        }
        usort($reports, fn (array $a, array $b): int => strcmp((string) $b['modified_at'], (string) $a['modified_at']));

        return $reports;
    }

    /** One crash report's real content (bounded), by plain filename only. */
    public function report(Server $server, string $filename): string
    {
        $filename = MinecraftInstaller::safeFilename($filename);
        throw_unless(str_ends_with(mb_strtolower($filename), '.txt'), HttpException::class, 422, 'Crash reports are .txt files.');
        $content = $this->installer->readFile($server, '/crash-reports/'.$filename);
        throw_if($content === null, HttpException::class, 404, 'That crash report does not exist on this server.');

        return mb_substr($content, 0, 262144, '8bit');
    }

    /** Tail of logs/latest.log, or null when there is no log yet. */
    public function latestLogExcerpt(Server $server, int $lines = 120): ?string
    {
        $content = $this->installer->readFile($server, '/logs/latest.log');
        if ($content === null || trim($content) === '') {
            return null;
        }
        $tail = array_slice(explode("\n", rtrim($content)), -$lines);

        return implode("\n", $tail);
    }

    private static function cacheKey(Server $server): string
    {
        return 'minecraft:intentional-stop:'.$server->id;
    }

    private function intentional(Server $server, MinecraftCrashSetting $settings): bool
    {
        return Cache::get(self::cacheKey($server)) === true
            || ($settings->intentional_stop_until !== null && $settings->intentional_stop_until->isFuture());
    }
}
