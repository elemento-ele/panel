<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Pterodactyl\Contracts\Servers\SendsServerCommands;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Whitelist / ops / banned-players / banned-ips manager over the real
 * vanilla JSON files. While the server is online, changes go through
 * console commands so the running server owns the files (it rewrites them
 * on shutdown and would overwrite direct edits). While offline, the JSON
 * is edited directly with a resolved UUID.
 */
class AccessLists
{
    /** @var array<string, string> list id => file on Wings */
    public const array FILES = [
        'whitelist' => '/whitelist.json',
        'ops' => '/ops.json',
        'banned-players' => '/banned-players.json',
        'banned-ips' => '/banned-ips.json',
    ];

    public function __construct(
        private MinecraftInstaller $installer,
        private MinecraftPlayers $players,
        private SendsServerCommands $commands,
        private PlayerIdentity $identity,
    ) {}

    /** Exact console command for an online change (validated inputs). */
    public static function commandFor(string $list, string $operation, string $target, string $reason = ''): string
    {
        $reason = PlayerIdentity::reason($reason);
        $withReason = fn (string $command): string => $command.($reason === '' ? '' : ' '.$reason);

        return match ([$list, $operation]) {
            ['whitelist', 'add'] => 'whitelist add '.PlayerIdentity::assertName($target),
            ['whitelist', 'remove'] => 'whitelist remove '.PlayerIdentity::assertName($target),
            ['ops', 'add'] => 'op '.PlayerIdentity::assertName($target),
            ['ops', 'remove'] => 'deop '.PlayerIdentity::assertName($target),
            ['banned-players', 'add'] => $withReason('ban '.PlayerIdentity::assertName($target)),
            ['banned-players', 'remove'] => 'pardon '.PlayerIdentity::assertName($target),
            ['banned-ips', 'add'] => $withReason('ban-ip '.PlayerIdentity::assertIp($target)),
            ['banned-ips', 'remove'] => 'pardon-ip '.PlayerIdentity::assertIp($target),
            default => throw new HttpException(422, 'Unknown access list action.'),
        };
    }

    /**
     * @return array{state: string, online: bool, online_mode: bool, lists: array<string, array{exists: bool, entries: list<array<string, mixed>>}>}
     */
    public function index(Server $server): array
    {
        $lists = [];
        foreach (self::FILES as $id => $file) {
            $entries = $this->read($server, $id);
            $lists[$id] = [
                'exists' => $entries !== null,
                'entries' => array_map(fn (array $entry): array => $this->present($id, $entry), $entries ?? []),
            ];
        }

        return [
            'state' => $this->players->state($server),
            'online' => $this->players->isOnline($server),
            'online_mode' => $this->onlineMode($server),
            'lists' => $lists,
        ];
    }

    /**
     * Add or remove one entry. Returns how it was applied so the UI can
     * say exactly what happened.
     *
     * @return array{list: string, operation: string, target: string, via: string, command: string|null}
     */
    public function act(Server $server, string $list, string $operation, string $target, string $reason = ''): array
    {
        throw_unless(isset(self::FILES[$list]), HttpException::class, 422, 'Unknown access list.');
        throw_unless(in_array($operation, ['add', 'remove'], true), HttpException::class, 422, 'Choose add or remove.');
        $target = $list === 'banned-ips'
            ? PlayerIdentity::assertIp($target)
            : PlayerIdentity::assertName($target);
        $reason = PlayerIdentity::reason($reason);

        if ($this->players->isOnline($server)) {
            $command = self::commandFor($list, $operation, $target, $reason);
            $this->commands->send($server, $command);

            return ['list' => $list, 'operation' => $operation, 'target' => $target, 'via' => 'console', 'command' => $command];
        }

        $this->editOffline($server, $list, $operation, $target, $reason);

        return ['list' => $list, 'operation' => $operation, 'target' => $target, 'via' => 'file', 'command' => null];
    }

    /** online-mode from server.properties; vanilla default is true. */
    public function onlineMode(Server $server): bool
    {
        $content = $this->installer->readFile($server, '/server.properties');
        if ($content === null) {
            return true;
        }

        return mb_strtolower(ServerProperties::get($content, 'online-mode') ?? 'true') !== 'false';
    }

    private function editOffline(Server $server, string $list, string $operation, string $target, string $reason): void
    {
        $entries = $this->read($server, $list) ?? [];
        $key = $list === 'banned-ips' ? 'ip' : 'name';
        $matches = fn (array $entry): bool => is_string($entry[$key] ?? null) && mb_strtolower($entry[$key]) === mb_strtolower($target);
        $existing = array_filter($entries, $matches);

        if ($operation === 'remove') {
            throw_if($existing === [], HttpException::class, 422, $target.' is not in '.self::FILES[$list].', so there is nothing to remove.');
            $entries = array_values(array_filter($entries, fn (array $entry): bool => ! $matches($entry)));
        } else {
            throw_unless($existing === [], HttpException::class, 422, $target.' is already in '.self::FILES[$list].'.');
            $entries[] = $this->newEntry($server, $list, $target, $reason);
        }

        $this->installer->writeFile(
            $server,
            self::FILES[$list],
            json_encode($entries, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)."\n",
        );
    }

    /** @return array<string, mixed> a vanilla-shaped entry */
    private function newEntry(Server $server, string $list, string $target, string $reason): array
    {
        if ($list === 'banned-ips') {
            return [
                'ip' => $target,
                'created' => now()->utc()->format('Y-m-d H:i:s +0000'),
                'source' => 'Hostimet Panel',
                'expires' => 'forever',
                'reason' => $reason === '' ? 'Banned by an operator.' : $reason,
            ];
        }

        $resolved = $this->identity->resolve($target, $this->onlineMode($server));

        return match ($list) {
            'whitelist' => ['uuid' => $resolved['uuid'], 'name' => $resolved['name']],
            'ops' => [
                'uuid' => $resolved['uuid'],
                'name' => $resolved['name'],
                'level' => 4,
                'bypassesPlayerLimit' => false,
            ],
            default => [
                'uuid' => $resolved['uuid'],
                'name' => $resolved['name'],
                'created' => now()->utc()->format('Y-m-d H:i:s +0000'),
                'source' => 'Hostimet Panel',
                'expires' => 'forever',
                'reason' => $reason === '' ? 'Banned by an operator.' : $reason,
            ],
        };
    }

    /**
     * Parsed entries, or null when the file does not exist yet (the server
     * creates it on first start / first change).
     *
     * @return list<array<string, mixed>>|null
     */
    private function read(Server $server, string $list): ?array
    {
        $content = $this->installer->readFile($server, self::FILES[$list]);
        if ($content === null || trim($content) === '') {
            return null;
        }
        $data = json_decode($content, true);
        throw_unless(
            is_array($data),
            HttpException::class,
            422,
            self::FILES[$list].' is not valid JSON. Fix it in Files first; nothing was changed.'
        );

        /** @var list<array<string, mixed>> $entries */
        $entries = array_values(array_filter($data, 'is_array'));

        return $entries;
    }

    /**
     * @param  array<string, mixed>  $entry
     * @return array{name: string|null, uuid: string|null, ip: string|null, level: int|null, reason: string|null, expires: string|null, source: string|null, created: string|null}
     */
    private function present(string $list, array $entry): array
    {
        return [
            'name' => is_string($entry['name'] ?? null) ? $entry['name'] : null,
            'uuid' => is_string($entry['uuid'] ?? null) ? $entry['uuid'] : null,
            'ip' => is_string($entry['ip'] ?? null) ? $entry['ip'] : null,
            'level' => is_numeric($entry['level'] ?? null) ? (int) $entry['level'] : null,
            'reason' => is_string($entry['reason'] ?? null) ? $entry['reason'] : null,
            'expires' => is_string($entry['expires'] ?? null) ? $entry['expires'] : null,
            'source' => is_string($entry['source'] ?? null) ? $entry['source'] : null,
            'created' => is_string($entry['created'] ?? null) ? $entry['created'] : null,
        ];
    }
}
