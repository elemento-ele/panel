<?php

declare(strict_types=1);

namespace Pterodactyl\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One Modrinth project installed on a server through the panel. Absence of a
 * row means the file was installed some other way; its version is unknown.
 */
#[Fillable([
    'server_id', 'type', 'project_id', 'project_slug', 'project_title',
    'version_id', 'version_number', 'version_date', 'filename', 'directory',
    'loader', 'game_version', 'file_url', 'sha1', 'sha512',
])]
class MinecraftModrinthInstall extends Model
{
    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['version_date' => 'datetime'];
    }

    public function server(): BelongsTo
    {
        return $this->belongsTo(Server::class);
    }
}
