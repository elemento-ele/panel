<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Pterodactyl\Contracts\Servers\SendsServerCommands;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Live player list + player actions. The roster comes from a real Server
 * List Ping to the primary allocation; the Wings command API accepts
 * commands but returns no output, so `list` cannot supply names — the SLP
 * sample is shown honestly as "names the server publishes", with the real
 * online/max counts beside it. Actions are real console commands.
 */
class MinecraftPlayers
{
    public const array ACTIONS = ['kick', 'ban', 'op', 'deop', 'whitelist-add', 'whitelist-remove'];

    public function __construct(
        private ServerPowerGuard $power,
        private SendsServerCommands $commands,
        private ServerListPing $ping,
    ) {}

    /** Build the exact console command for an action (validated inputs). */
    public static function commandFor(string $action, string $name, string $reason = ''): string
    {
        $name = PlayerIdentity::assertName($name);
        $reason = PlayerIdentity::reason($reason);

        return match ($action) {
            'kick' => 'kick '.$name.($reason === '' ? '' : ' '.$reason),
            'ban' => 'ban '.$name.($reason === '' ? '' : ' '.$reason),
            'op' => 'op '.$name,
            'deop' => 'deop '.$name,
            'whitelist-add' => 'whitelist add '.$name,
            'whitelist-remove' => 'whitelist remove '.$name,
            default => throw new HttpException(422, 'Unknown player action.'),
        };
    }

    /** Wings state, or 'unknown' when the daemon cannot be reached. */
    public function state(Server $server): string
    {
        try {
            return $this->power->currentState($server);
        } catch (Throwable) {
            return 'unknown';
        }
    }

    public function isOnline(Server $server): bool
    {
        return in_array($this->state($server), ['running', 'starting'], true);
    }

    /**
     * @return array{state: string, online: bool, address: string|null, players: array{online: int, max: int, sample: list<array{name: string, id: string|null}>}|null, version: string|null, motd: string|null, ping_error: string|null}
     */
    public function index(Server $server): array
    {
        $state = $this->state($server);
        $online = in_array($state, ['running', 'starting'], true);
        $target = $this->pingTarget($server);
        $result = [
            'state' => $state,
            'online' => $online,
            'address' => $target === null ? null : $target['host'].':'.$target['port'],
            'players' => null,
            'version' => null,
            'motd' => null,
            'ping_error' => null,
        ];

        if (! $online) {
            return $result;
        }
        if ($target === null) {
            $result['ping_error'] = 'This server has no primary allocation to ping.';

            return $result;
        }

        try {
            $status = $this->ping->query($target['host'], $target['port']);
            $result['players'] = [
                'online' => $status['online'],
                'max' => $status['max'],
                'sample' => $status['sample'],
            ];
            $result['version'] = $status['version'];
            $result['motd'] = $status['motd'];
        } catch (HttpException $exception) {
            $result['ping_error'] = $exception->getMessage();
        }

        return $result;
    }

    /** Send one player action to the running server; returns the command. */
    public function act(Server $server, string $action, string $name, string $reason = ''): string
    {
        throw_unless(in_array($action, self::ACTIONS, true), HttpException::class, 422, 'Unknown player action.');
        $command = self::commandFor($action, $name, $reason);
        throw_unless(
            $this->isOnline($server),
            HttpException::class,
            422,
            'The server is not online, so console commands cannot run. Start it first, or edit the access lists offline.'
        );
        $this->commands->send($server, $command);

        return $command;
    }

    /**
     * Where to ping: the primary allocation. A 0.0.0.0 bind address is not
     * dialable, so fall back to its alias, then the node hostname.
     *
     * @return array{host: string, port: int}|null
     */
    public function pingTarget(Server $server): ?array
    {
        $allocation = $server->allocation;
        if ($allocation === null) {
            return null;
        }
        $host = (string) $allocation->ip;
        if (in_array($host, ['0.0.0.0', '::', ''], true)) {
            $host = (string) ($allocation->ip_alias ?: $server->node->fqdn ?? '');
        }
        if ($host === '') {
            return null;
        }

        return ['host' => $host, 'port' => (int) $allocation->port];
    }
}
