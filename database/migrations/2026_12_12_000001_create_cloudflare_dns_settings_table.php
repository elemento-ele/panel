<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Single-row store for the admin-managed Cloudflare DNS (subdomains)
 * configuration. The API token is only ever stored encrypted with the
 * panel APP_KEY (Laravel Crypt); it is never returned to the frontend.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cloudflare_dns_settings', function (Blueprint $table): void {
            $table->id();
            $table->boolean('enabled')->default(false);
            $table->text('api_token_encrypted')->nullable();
            $table->string('zone_id')->nullable();
            $table->string('zone_name')->nullable();
            $table->string('game_target')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cloudflare_dns_settings');
    }
};
