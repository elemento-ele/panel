<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tracking for real Modrinth installs (plugins, mods, modpacks, datapacks,
 * resource packs) so the panel can show the installed version and check for
 * updates honestly. Files installed outside the panel have no row and are
 * shown as "version unknown" — never guessed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('minecraft_modrinth_installs', function (Blueprint $table): void {
            $table->id();
            // servers.id is int unsigned (legacy schema), not bigint.
            $table->unsignedInteger('server_id');
            $table->foreign('server_id')->references('id')->on('servers')->cascadeOnDelete();
            $table->string('type', 20); // plugin|mod|modpack|datapack|resourcepack
            $table->string('project_id', 80);
            $table->string('project_slug')->nullable();
            $table->string('project_title')->nullable();
            $table->string('version_id', 80);
            $table->string('version_number')->nullable();
            $table->timestamp('version_date')->nullable();
            $table->string('filename')->nullable();
            $table->string('directory')->nullable();
            $table->string('loader', 40)->nullable();
            $table->string('game_version', 40)->nullable();
            $table->string('file_url', 2048)->nullable();
            $table->string('sha1', 40)->nullable();
            $table->string('sha512', 128)->nullable();
            $table->timestamps();

            $table->unique(['server_id', 'type', 'project_id']);
            $table->index(['server_id', 'type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('minecraft_modrinth_installs');
    }
};
