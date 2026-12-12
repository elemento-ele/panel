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
    | DNS here (server environment only — never enter the token in chat).
    | When both values are present the Subdomains page can create real
    | A/SRV records in that zone.
    */
    'cloudflare' => [
        'api_token' => env('CLOUDFLARE_DNS_API_TOKEN'),
        'zone_id' => env('CLOUDFLARE_ZONE_ID'),
        'zone_name' => env('CLOUDFLARE_ZONE_NAME'),
    ],
];
