<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft;

use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;
use Pterodactyl\Models\Server;

/**
 * Access-list changes are console commands while online and JSON file
 * edits while offline, so they need both permissions.
 */
class MinecraftAccessWriteRequest extends ClientApiRequest
{
    public function authorize(): bool
    {
        $server = $this->parameter('server', Server::class);

        return $this->user()->can(Permissions::ControlConsole->value, $server)
            && $this->user()->can(Permissions::FileUpdate->value, $server);
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'list' => ['required', 'string', 'in:whitelist,ops,banned-players,banned-ips'],
            'operation' => ['required', 'string', 'in:add,remove'],
            'target' => ['required', 'string', 'max:64'],
            'reason' => ['sometimes', 'nullable', 'string', 'max:100'],
            'confirm' => ['sometimes', 'boolean'],
        ];
    }
}
