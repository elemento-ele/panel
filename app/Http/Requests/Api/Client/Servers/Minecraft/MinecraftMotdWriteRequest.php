<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft;

use Pterodactyl\Contracts\Http\ClientPermissionsRequest;
use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;

class MinecraftMotdWriteRequest extends ClientApiRequest implements ClientPermissionsRequest
{
    public function permission(): string
    {
        return Permissions::FileUpdate->value;
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'motd' => ['required', 'string', 'max:200'],
        ];
    }
}
