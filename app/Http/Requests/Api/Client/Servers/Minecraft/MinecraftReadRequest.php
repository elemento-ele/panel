<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft;

use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;
use Pterodactyl\Models\Server;

/** Browsing catalogs needs file read access on the server. */
class MinecraftReadRequest extends ClientApiRequest
{
    public function authorize(): bool
    {
        $server = $this->parameter('server', Server::class);

        return $this->user()->can(Permissions::FileRead->value, $server);
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'type' => ['sometimes', 'string', 'in:plugin,mod,modpack,datapack,resourcepack,world'],
            'query' => ['sometimes', 'nullable', 'string', 'max:120'],
            'loader' => ['sometimes', 'nullable', 'string', 'max:40'],
            'game_version' => ['sometimes', 'nullable', 'string', 'max:40'],
            'offset' => ['sometimes', 'integer', 'min:0', 'max:10000'],
            'file' => ['sometimes', 'nullable', 'string', 'max:255'],
        ];
    }
}
