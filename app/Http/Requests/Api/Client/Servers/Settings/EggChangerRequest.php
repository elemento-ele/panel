<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Settings;

use Pterodactyl\Contracts\Http\ClientPermissionsRequest;
use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;

/**
 * Egg switching changes the startup command, Docker image and variables, so
 * it requires the startup.update permission. The server owner always has it;
 * a subuser only when it was granted explicitly.
 */
class EggChangerRequest extends ClientApiRequest implements ClientPermissionsRequest
{
    public function permission(): string
    {
        return Permissions::StartupUpdate->value;
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'egg_id' => ['sometimes', 'integer', 'exists:eggs,id'],
            'docker_image' => ['sometimes', 'nullable', 'string', 'max:191'],
            'backup_first' => ['sometimes', 'boolean'],
            'auto_stop' => ['sometimes', 'boolean'],
        ];
    }
}
