<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Pterodactyl\Contracts\Servers\ReadsLiveServerState;
use Pterodactyl\Contracts\Servers\SendsServerPower;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Auto stop/start around installs that replace live server files.
 *
 * If the server is online it is stopped through the Wings power API and we
 * poll the live (uncached) state until Wings reports it offline, so files
 * are never swapped under a running JVM. After a successful install the
 * server is started again — but only if it is still offline at that point:
 * if somebody started (or started and is stopping) it during the install,
 * we leave their power action alone instead of fighting it. A start+stop
 * cycle that fully completes during the install is indistinguishable from
 * our own stop, so that one case can still auto-restart.
 *
 * A failed install never auto-restarts: the server stays stopped and the
 * error says so, with a manual-start note.
 */
class ServerPowerGuard
{
    /** Wings states where the JVM is up or coming up. */
    private const array ONLINE_STATES = ['running', 'starting'];

    private const array OFFLINE_STATES = ['offline', 'stopped'];

    public function __construct(
        private SendsServerPower $power,
        private ReadsLiveServerState $state,
    ) {}

    /** Live Wings state string, e.g. running / offline / stopping. */
    public function currentState(Server $server): string
    {
        return $this->state->read($server)->state;
    }

    public function isOnline(Server $server): bool
    {
        return in_array($this->currentState($server), self::ONLINE_STATES, true);
    }

    /**
     * Run $work with the server stopped if it was online, restarting it
     * afterwards when it was online and nobody else touched power meanwhile.
     *
     * @template T
     *
     * @param  callable(): T  $work
     * @param  (callable(string): void)|null  $status  progress messages for install_status polling
     * @return array{result: T, power: array{was_online: bool, restarted: bool, note: string|null}}
     */
    public function run(Server $server, string $label, callable $work, ?callable $status = null): array
    {
        $wasOnline = $this->stopForInstall($server, $label, $status);

        try {
            $result = $work();
        } catch (Throwable $exception) {
            if ($wasOnline) {
                throw new HttpException(
                    $exception instanceof HttpException ? $exception->getStatusCode() : 500,
                    $exception->getMessage().' The server was stopped for this install and was left stopped — start it manually when you are ready.',
                    $exception,
                );
            }

            throw $exception;
        }

        $restarted = false;
        $note = null;
        if ($wasOnline) {
            $now = $this->currentState($server);
            if (in_array($now, self::OFFLINE_STATES, true)) {
                try {
                    if ($status !== null) {
                        $status('Starting the server again…');
                    }
                    $this->power->send($server, 'start');
                    $restarted = true;
                    $note = 'The server was stopped for the install and started again.';
                } catch (Throwable $exception) {
                    $note = 'Installed, but the server could not be started again ('.$exception->getMessage().'). Start it manually.';
                }
            } else {
                // Somebody else touched power during the install; do not
                // override their action with our restart.
                $note = 'The server power state changed during the install ('.$now.'), so it was not auto-started.';
            }
        }

        return [
            'result' => $result,
            'power' => ['was_online' => $wasOnline, 'restarted' => $restarted, 'note' => $note],
        ];
    }

    /**
     * Stop the server if it is online and wait until Wings reports it
     * offline. Returns whether it was online (and so should be restarted
     * after a successful install). A server already stopping is waited
     * out but not restarted — that stop was somebody else's action.
     *
     * @param  (callable(string): void)|null  $status
     */
    public function stopForInstall(Server $server, string $label, ?callable $status = null): bool
    {
        $state = $this->currentState($server);
        $wasOnline = in_array($state, self::ONLINE_STATES, true);

        if ($wasOnline || $state === 'stopping') {
            if ($wasOnline) {
                if ($status !== null) {
                    $status('Stopping the server for '.$label.'…');
                }
                $this->power->send($server, 'stop');
            }
            $this->waitOffline($server, $label, $status);
        }

        return $wasOnline;
    }

    private function waitOffline(Server $server, string $label, ?callable $status): void
    {
        $timeout = max(1, (int) config('minecraft.power.stop_timeout_seconds', 180));
        $poll = max(1, (int) config('minecraft.power.poll_seconds', 3));
        $deadline = time() + $timeout;

        while (true) {
            $state = $this->currentState($server);
            if (in_array($state, self::OFFLINE_STATES, true)) {
                return;
            }
            if (time() >= $deadline) {
                throw new HttpException(502, 'The server did not stop within '.$timeout.' seconds, so '.$label.' was not started. Nothing was changed; check the console and try again.');
            }
            if ($status !== null) {
                $status('Waiting for the server to stop ('.$state.')…');
            }
            sleep($poll);
        }
    }
}
