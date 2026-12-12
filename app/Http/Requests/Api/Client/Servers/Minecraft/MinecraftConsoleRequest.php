<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft;

use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;
use Pterodactyl\Models\Server;

/**
 * Player actions and LuckPerms commands run as console commands on the
 * server, so they need the same permission as typing in the console.
 * Arguments are re-validated in the services before any command is built.
 */
class MinecraftConsoleRequest extends ClientApiRequest
{
    public function authorize(): bool
    {
        $server = $this->parameter('server', Server::class);

        return $this->user()->can(Permissions::ControlConsole->value, $server);
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'action' => ['required', 'string', 'max:40'],
            'name' => ['sometimes', 'nullable', 'string', 'max:16'],
            'player' => ['sometimes', 'nullable', 'string', 'max:16'],
            'group' => ['sometimes', 'nullable', 'string', 'max:32'],
            'permission' => ['sometimes', 'nullable', 'string', 'max:128'],
            'value' => ['sometimes', 'nullable', 'boolean'],
            'reason' => ['sometimes', 'nullable', 'string', 'max:100'],
            'confirm' => ['sometimes', 'boolean'],
        ];
    }
}
