<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Admin\Settings;

use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Admin\AdminApiRequest;

class UpdateCloudflareSettingsRequest extends AdminApiRequest
{
    public function permissions(): array
    {
        return [Permissions::AdminSettingsUpdate];
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        $hostname = ['nullable', 'string', 'max:253', 'regex:/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i'];

        return [
            'enabled' => ['sometimes', 'boolean'],
            // Blank keeps the stored token; it is never sent back to the UI.
            'api_token' => ['sometimes', 'nullable', 'string', 'min:20', 'max:255'],
            'clear_token' => ['sometimes', 'boolean'],
            'zone_id' => ['sometimes', 'nullable', 'string', 'max:64', 'regex:/^[a-z0-9]+$/i'],
            'zone_name' => ['sometimes', ...$hostname],
            // Hostname or public IPv4 that really reaches the game server.
            'game_target' => ['sometimes', 'nullable', 'string', 'max:253', 'regex:/^(([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}|\d{1,3}(\.\d{1,3}){3})$/i'],
        ];
    }
}
