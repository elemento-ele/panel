<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft;

use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Client\ClientApiRequest;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Minecraft\ServerIcon;

class MinecraftIconWriteRequest extends ClientApiRequest
{
    public function authorize(): bool
    {
        $server = $this->parameter('server', Server::class);

        return $this->user()->can(Permissions::FileCreate->value, $server)
            && $this->user()->can(Permissions::FileUpdate->value, $server);
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            // The browser resizes to 64x64 PNG; the server re-validates the
            // PNG signature and IHDR dimensions before anything is written.
            'icon' => ['sometimes', 'file', 'max:'.intdiv(ServerIcon::MAX_BYTES, 1024)],
        ];
    }
}
