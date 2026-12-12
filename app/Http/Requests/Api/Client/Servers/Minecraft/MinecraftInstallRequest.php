<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft;

use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;
use Pterodactyl\Models\Server;

/**
 * Installing replaces real server files, so it needs the same permissions as
 * pulling + deleting files, plus startup updates for jar/variable changes.
 */
class MinecraftInstallRequest extends ClientApiRequest
{
    public function authorize(): bool
    {
        $server = $this->parameter('server', Server::class);

        return $this->user()->can(Permissions::FileCreate->value, $server)
            && $this->user()->can(Permissions::FileUpdate->value, $server)
            && $this->user()->can(Permissions::FileDelete->value, $server);
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'software' => ['sometimes', 'string', 'max:40'],
            'version' => ['sometimes', 'string', 'max:60'],
            'build' => ['sometimes', 'nullable', 'string', 'max:60'],
            'type' => ['sometimes', 'string', 'in:plugin,mod,modpack,datapack,resourcepack,world'],
            'project_id' => ['sometimes', 'string', 'max:80'],
            'version_id' => ['sometimes', 'string', 'max:80'],
            'loader' => ['sometimes', 'nullable', 'string', 'max:40'],
            'game_version' => ['sometimes', 'nullable', 'string', 'max:40'],
            'filename' => ['sometimes', 'string', 'max:255'],
            'url' => ['sometimes', 'string', 'url', 'max:2048'],
            'name' => ['sometimes', 'nullable', 'string', 'max:80'],
            'backup' => ['sometimes', 'boolean'],
            'confirm' => ['sometimes', 'boolean'],
            'folder' => ['sometimes', 'string', 'max:255'],
            'backup_uuid' => ['sometimes', 'string', 'max:64'],
            'delete_current_after' => ['sometimes', 'boolean'],
            'require_resource_pack' => ['sometimes', 'nullable', 'boolean'],
        ];
    }
}
