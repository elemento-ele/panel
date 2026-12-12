<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Requests\Api\Admin\Servers;

use Illuminate\Validation\Rule;
use Pterodactyl\Enum\Permissions;
use Pterodactyl\Http\Requests\Api\Admin\AdminApiRequest;

class BulkPowerRequest extends AdminApiRequest
{
    public function permissions(): array
    {
        return [Permissions::AdminServersUpdate];
    }

    /** @return ValidationRules */
    public function rules(): array
    {
        return [
            'server_ids' => ['required', 'array', 'min:1', 'max:50'],
            'server_ids.*' => ['integer', 'distinct'],
            'signal' => ['required', 'string', Rule::in(['start', 'stop', 'restart', 'kill'])],
        ];
    }
}
