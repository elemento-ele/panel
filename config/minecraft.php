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
    | Auto stop/start around installs: how long to wait for Wings to report
    | the server offline after the stop signal, and how often to poll.
    */
    'power' => [
        'stop_timeout_seconds' => (int) env('MINECRAFT_STOP_TIMEOUT_SECONDS', 180),
        'poll_seconds' => (int) env('MINECRAFT_POWER_POLL_SECONDS', 3),
    ],

    /*
    | Spigot has no official jar; BuildTools compiles it. When the panel
    | host has Java + git the compile runs in the queued install job and
    | the finished jar is swapped in. Otherwise the official BuildTools
    | jar is placed on the server and compiles inside the container on
    | first start (needs startup.update permission). No checksum exists
    | for a locally compiled jar, and none is claimed.
    */
    'buildtools' => [
        'java_binary' => env('MINECRAFT_BUILDTOOLS_JAVA', 'java'),
        'git_binary' => env('MINECRAFT_BUILDTOOLS_GIT', 'git'),
        'timeout_seconds' => (int) env('MINECRAFT_BUILDTOOLS_TIMEOUT_SECONDS', 3600),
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
