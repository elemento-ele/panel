<?php

declare(strict_types=1);

namespace Pterodactyl\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;

/**
 * The single admin-managed Cloudflare DNS settings row. The token column
 * holds Laravel Crypt ciphertext only and is hidden from serialization.
 */
#[Fillable(['enabled', 'api_token_encrypted', 'zone_id', 'zone_name', 'game_target'])]
#[Hidden(['api_token_encrypted'])]
class CloudflareDnsSetting extends Model
{
    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['enabled' => 'boolean'];
    }
}
