<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Per-server crash auto-restart settings + watcher state. The watcher polls
 * Wings every minute; last_state/intentional_stop_until are how it tells a
 * crash (online -> offline nobody asked for) from a normal stop.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('minecraft_crash_settings', function (Blueprint $table): void {
            $table->id();
            // servers.id is int unsigned (legacy schema), not bigint.
            $table->unsignedInteger('server_id');
            $table->foreign('server_id')->references('id')->on('servers')->cascadeOnDelete();
            $table->boolean('enabled')->default(false);
            $table->unsignedTinyInteger('max_restarts_per_hour')->default(3);
            $table->unsignedSmallInteger('backoff_seconds')->default(30);
            $table->string('last_state', 20)->nullable();
            $table->timestamp('intentional_stop_until')->nullable();
            $table->unsignedTinyInteger('restart_count')->default(0);
            $table->timestamp('restart_window_started_at')->nullable();
            $table->timestamp('last_crash_at')->nullable();
            $table->timestamp('last_restart_at')->nullable();
            $table->timestamp('pending_restart_at')->nullable();
            $table->timestamps();

            $table->unique('server_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('minecraft_crash_settings');
    }
};
