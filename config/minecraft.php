<?php

declare(strict_types=1);

return [
    /*
    |--------------------------------------------------------------------------
    | Hostimet Minecraft installers
    |--------------------------------------------------------------------------
    |
    | Real backends for the Versions / Plugins / Mods / Modpacks / Worlds /
    | Subdomains pages. Nothing here is faked: catalogs come from the official
    | PaperMC / Purpur / Mojang / Modrinth APIs and installs land on Wings
    | through the panel's file operations.
    |
    */

    // Modrinth requires a unique User-Agent identifying the application.
    'user_agent' => env('MINECRAFT_USER_AGENT', 'elemento-ele/hostimet-panel/1.0.0 (github.com/elemento-ele/panel)'),

    'modrinth' => [
        'base_url' => env('MODRINTH_BASE_URL', 'https://api.modrinth.com/v2'),
    ],

    /*
    | Subdomains stay honestly disabled until an admin configures Cloudflare
    | DNS. The normal way is Admin → Settings → Subdomains, where the token
    | is stored encrypted in the database and never shown again. These
    | environment values are only a fallback when nothing is saved there
    | (never enter the token in chat).
    */
    'cloudflare' => [
        'api_token' => env('CLOUDFLARE_DNS_API_TOKEN'),
        'zone_id' => env('CLOUDFLARE_ZONE_ID'),
        'zone_name' => env('CLOUDFLARE_ZONE_NAME'),
        // Optional hostname/IP every subdomain points at instead of each
        // server's primary allocation. Must be DNS only, never proxied.
        'game_target' => env('CLOUDFLARE_GAME_TARGET'),
    ],
];
