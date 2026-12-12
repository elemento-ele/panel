<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft;

use Illuminate\Validation\Rule;
use Pterodactyl\Contracts\Http\ClientPermissionsRequest;
use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;
use Pterodactyl\Services\Minecraft\JavaImages;

class MinecraftJavaRequest extends ClientApiRequest implements ClientPermissionsRequest
{
    public function permission(): string
    {
        return Permissions::StartupDockerImage->value;
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'java' => ['sometimes', 'integer', Rule::in(array_keys(JavaImages::IMAGES))],
        ];
    }
}
