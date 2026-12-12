<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Pterodactyl\Contracts\Servers\SendsServerCommands;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * LuckPerms helper: detects the real jar in plugins/, installs it from
 * Modrinth when absent (controller, via the catalog installer), and sends
 * structured `lp ...` console commands when present and online.
 *
 * The Wings command API returns no output and there is no server-side
 * websocket client in the panel, so group/permission listings cannot be
 * read back honestly — "list groups" sends `lp listgroups` to the console
 * and the UI says to read the result there. Nothing is faked.
 */
class LuckPermsHelper
{
    public const array ACTIONS = [
        'group-create', 'group-delete', 'group-permission-set', 'group-permission-unset',
        'user-parent-add', 'user-parent-remove', 'user-permission-set', 'user-permission-unset',
        'list-groups',
    ];

    public function __construct(
        private MinecraftInstaller $installer,
        private MinecraftPlayers $players,
        private SendsServerCommands $commands,
    ) {}

    /**
     * Build the exact lp command from structured, validated arguments.
     * Group names and permission nodes can never contain spaces or shell/
     * console metacharacters, so no second command can be smuggled in.
     *
     * @param  array<string, mixed>  $args
     */
    public static function commandFor(string $action, array $args): string
    {
        $group = fn (): string => self::assertGroup($args['group'] ?? null);
        $player = fn (): string => PlayerIdentity::assertName($args['player'] ?? null);
        $permission = fn (): string => self::assertPermission($args['permission'] ?? null);
        $value = ($args['value'] ?? true) === false || ($args['value'] ?? true) === 'false' ? 'false' : 'true';

        return match ($action) {
            'group-create' => 'lp creategroup '.$group(),
            'group-delete' => 'lp deletegroup '.$group(),
            'group-permission-set' => 'lp group '.$group().' permission set '.$permission().' '.$value,
            'group-permission-unset' => 'lp group '.$group().' permission unset '.$permission(),
            'user-parent-add' => 'lp user '.$player().' parent add '.$group(),
            'user-parent-remove' => 'lp user '.$player().' parent remove '.$group(),
            'user-permission-set' => 'lp user '.$player().' permission set '.$permission().' '.$value,
            'user-permission-unset' => 'lp user '.$player().' permission unset '.$permission(),
            'list-groups' => 'lp listgroups',
            default => throw new HttpException(422, 'Unknown LuckPerms action.'),
        };
    }

    public static function assertGroup(mixed $group): string
    {
        $group = is_string($group) ? mb_strtolower(trim($group)) : '';
        throw_unless(
            preg_match('/^[a-z0-9_-]{1,32}$/', $group) === 1,
            HttpException::class,
            422,
            'Group names are 1–32 lowercase letters, numbers, dashes or underscores.'
        );

        return $group;
    }

    public static function assertPermission(mixed $permission): string
    {
        $permission = is_string($permission) ? mb_strtolower(trim($permission)) : '';
        throw_unless(
            preg_match('/^[a-z0-9_.*-]{1,128}$/', $permission) === 1,
            HttpException::class,
            422,
            'Permission nodes look like essentials.fly or * — letters, numbers, dots, dashes, underscores and * only.'
        );

        return $permission;
    }

    /**
     * @return array{installed: bool, jar: string|null, state: string, online: bool}
     */
    public function status(Server $server): array
    {
        $jar = $this->jar($server);

        return [
            'installed' => $jar !== null,
            'jar' => $jar,
            'state' => $this->players->state($server),
            'online' => $this->players->isOnline($server),
        ];
    }

    /** Installed LuckPerms jar filename in plugins/, if any. */
    public function jar(Server $server): ?string
    {
        foreach ($this->installer->installedJars($server, '/plugins') as $jar) {
            if (preg_match('/^luckperms[-_].*\.jar$/i', $jar['name']) === 1) {
                return $jar['name'];
            }
        }

        return null;
    }

    /**
     * Send one structured lp command; returns it for the UI/activity log.
     *
     * @param  array<string, mixed>  $args
     */
    public function act(Server $server, string $action, array $args): string
    {
        throw_unless(in_array($action, self::ACTIONS, true), HttpException::class, 422, 'Unknown LuckPerms action.');
        throw_if($this->jar($server) === null, HttpException::class, 422, 'LuckPerms is not installed in plugins/ yet. Install it first, then restart the server.');
        throw_unless(
            $this->players->isOnline($server),
            HttpException::class,
            422,
            'The server is not online, so LuckPerms commands cannot run. Start it first.'
        );
        $command = self::commandFor($action, $args);
        $this->commands->send($server, $command);

        return $command;
    }
}
