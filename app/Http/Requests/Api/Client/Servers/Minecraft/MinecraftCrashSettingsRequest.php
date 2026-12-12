<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft;

use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;
use Pterodactyl\Models\Server;

/**
 * Crash auto-restart starts the server on the user's behalf, so changing
 * it needs start + stop power permissions.
 */
class MinecraftCrashSettingsRequest extends ClientApiRequest
{
    public function authorize(): bool
    {
        $server = $this->parameter('server', Server::class);

        return $this->user()->can(Permissions::ControlStart->value, $server)
            && $this->user()->can(Permissions::ControlStop->value, $server);
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'enabled' => ['required', 'boolean'],
            'max_restarts_per_hour' => ['required', 'integer', 'min:1', 'max:20'],
            'backoff_seconds' => ['required', 'integer', 'min:0', 'max:3600'],
        ];
    }
}
