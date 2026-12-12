<?php

declare(strict_types=1);

namespace Pterodactyl\Tests\Pest\Unit\Services\BatchETest;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Mockery;
use Pterodactyl\Contracts\Backups\InitiatesBackups;
use Pterodactyl\Contracts\Servers\ChangesServerEgg;
use Pterodactyl\Contracts\Servers\ReadsLiveServerState;
use Pterodactyl\Contracts\Servers\SendsServerPower;
use Pterodactyl\Data\ServerState;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Http\Controllers\Api\Admin\Servers\BulkPowerController;
use Pterodactyl\Http\Requests\Api\Admin\Servers\BulkPowerRequest;
use Pterodactyl\Models\ActivityLog;
use Pterodactyl\Models\Backup;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Activity\ActivityLogService;
use Pterodactyl\Services\Helpers\SoftwareVersionService;
use Pterodactyl\Services\Minecraft\ServerPowerGuard;
use Pterodactyl\Services\Nodes\NodeHealth;
use Pterodactyl\Services\Servers\EggChanger;
use Pterodactyl\Tests\TestCase;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(TestCase::class);

function useBatchEDatabase(): void
{
    config()->set('database.default', 'sqlite');
    config()->set('database.connections.sqlite.database', ':memory:');
    DB::purge('sqlite');
    DB::reconnect('sqlite');

    Schema::create('eggs', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
        $table->string('uuid')->nullable();
        $table->string('name');
        $table->text('description')->nullable();
        $table->text('docker_images')->nullable();
        $table->text('startup')->nullable();
        $table->timestamps();
    });
    Schema::create('egg_variables', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
        $table->unsignedInteger('egg_id');
        $table->string('name');
        $table->string('env_variable');
        $table->string('default_value')->nullable();
        $table->string('rules')->nullable();
        $table->boolean('user_viewable')->default(true);
        $table->boolean('user_editable')->default(true);
        $table->unsignedInteger('sort_order')->nullable();
        $table->timestamps();
    });
    Schema::create('servers', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
        $table->string('uuid')->nullable();
        $table->string('name')->nullable();
        $table->unsignedInteger('egg_id');
        $table->unsignedInteger('node_id')->default(1);
        $table->string('image')->nullable();
        $table->text('startup')->nullable();
        $table->unsignedInteger('backup_limit')->default(0);
        $table->unsignedInteger('allocation_id')->nullable();
        $table->unsignedInteger('owner_id')->default(1);
        $table->string('status')->nullable();
        $table->string('identifier')->nullable();
        $table->boolean('skip_scripts')->default(false);
        $table->unsignedInteger('memory')->default(0);
        $table->unsignedInteger('disk')->default(0);
        $table->timestamps();
    });
    Schema::create('server_variables', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
        $table->unsignedInteger('server_id');
        $table->unsignedInteger('variable_id');
        $table->text('variable_value')->nullable();
        $table->timestamps();
    });
    Schema::create('backups', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
        $table->string('uuid')->nullable();
        $table->unsignedInteger('server_id');
        $table->boolean('is_successful')->default(true);
        $table->timestamp('completed_at')->nullable();
        $table->softDeletes();
        $table->timestamps();
    });
    Schema::create('allocations', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
        $table->unsignedInteger('node_id')->default(1);
        $table->unsignedInteger('server_id')->nullable();
        $table->string('ip')->nullable();
        $table->unsignedInteger('port')->nullable();
        $table->string('alias')->nullable();
        $table->timestamps();
    });
    Schema::create('nodes', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
        $table->string('uuid')->nullable();
        $table->string('name')->nullable();
        $table->string('fqdn')->nullable();
        $table->string('scheme')->default('http');
        $table->unsignedInteger('daemonListen')->default(8080);
        $table->text('daemon_token')->nullable();
        $table->unsignedInteger('memory')->default(16384);
        $table->unsignedInteger('disk')->default(102400);
        $table->unsignedInteger('memory_overallocate')->default(0);
        $table->unsignedInteger('disk_overallocate')->default(0);
        $table->boolean('maintenance_mode')->default(false);
        $table->timestamps();
    });
    Schema::create('tags', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
        $table->string('name');
        $table->string('slug')->nullable();
        $table->timestamps();
    });
    Schema::create('taggables', function (Blueprint $table): void {
        $table->unsignedInteger('tag_id');
        $table->unsignedInteger('taggable_id');
        $table->string('taggable_type');
    });

    DB::table('eggs')->insert([
        ['id' => 1, 'uuid' => 'egg-1', 'name' => 'Paper', 'description' => 'old', 'docker_images' => json_encode(['img:java21']), 'startup' => 'java -jar old.jar'],
        ['id' => 2, 'uuid' => 'egg-2', 'name' => 'Velocity', 'description' => 'new', 'docker_images' => json_encode(['img:java21', 'img:java17']), 'startup' => 'java -jar velocity.jar'],
    ]);
    DB::table('egg_variables')->insert([
        ['id' => 1, 'egg_id' => 1, 'name' => 'Jar', 'env_variable' => 'SERVER_JARFILE', 'default_value' => 'server.jar', 'rules' => 'required|string', 'user_viewable' => 1],
        ['id' => 2, 'egg_id' => 1, 'name' => 'Secret', 'env_variable' => 'SECRET', 'default_value' => '', 'rules' => 'nullable|string', 'user_viewable' => 0],
        ['id' => 3, 'egg_id' => 1, 'name' => 'Old only', 'env_variable' => 'OLD_ONLY', 'default_value' => 'x', 'rules' => 'nullable|string', 'user_viewable' => 1],
        ['id' => 4, 'egg_id' => 1, 'name' => 'Port', 'env_variable' => 'QUERY_PORT', 'default_value' => '25565', 'rules' => 'nullable|string', 'user_viewable' => 1],
        ['id' => 5, 'egg_id' => 2, 'name' => 'Jar', 'env_variable' => 'SERVER_JARFILE', 'default_value' => 'velocity.jar', 'rules' => 'required|string', 'user_viewable' => 1],
        ['id' => 6, 'egg_id' => 2, 'name' => 'Secret', 'env_variable' => 'SECRET', 'default_value' => '', 'rules' => 'nullable|string', 'user_viewable' => 0],
        ['id' => 7, 'egg_id' => 2, 'name' => 'Query port', 'env_variable' => 'QUERY_PORT', 'default_value' => '25565', 'rules' => 'required|integer', 'user_viewable' => 1],
        ['id' => 8, 'egg_id' => 2, 'name' => 'New only', 'env_variable' => 'NEW_ONLY', 'default_value' => 'fresh', 'rules' => 'nullable|string', 'user_viewable' => 1],
    ]);
    DB::table('servers')->insert([
        'id' => 1, 'uuid' => 'server-1', 'name' => 'Survival', 'egg_id' => 1,
        'image' => 'img:java21', 'startup' => 'java -jar old.jar', 'backup_limit' => 2, 'allocation_id' => 1,
    ]);
    DB::table('nodes')->insert(['id' => 1, 'uuid' => 'node-1', 'name' => 'Node 1', 'fqdn' => '127.0.0.1', 'scheme' => 'http', 'daemonListen' => 8080, 'daemon_token' => Crypt::encrypt('token')]);
    DB::table('allocations')->insert(['id' => 1, 'node_id' => 1, 'server_id' => 1, 'ip' => '127.0.0.1', 'port' => 25565]);
    DB::table('server_variables')->insert([
        ['id' => 1, 'server_id' => 1, 'variable_id' => 1, 'variable_value' => 'paper.jar'],
        ['id' => 2, 'server_id' => 1, 'variable_id' => 2, 'variable_value' => 'hunter2'],
        ['id' => 3, 'server_id' => 1, 'variable_id' => 3, 'variable_value' => 'gone'],
        ['id' => 4, 'server_id' => 1, 'variable_id' => 4, 'variable_value' => 'not-a-port'],
    ]);

    $activity = Mockery::mock(ActivityLogService::class);
    $activity->shouldReceive('event')->andReturnSelf();
    $activity->shouldReceive('subject')->andReturnSelf();
    $activity->shouldReceive('property')->andReturnSelf();
    $activity->shouldReceive('log')->andReturn(new ActivityLog);
    Activity::swap($activity);
}

function batchEChanger(string $state, ?ChangesServerEgg $eggs = null, ?InitiatesBackups $backups = null): EggChanger
{
    $reader = Mockery::mock(ReadsLiveServerState::class);
    $reader->shouldReceive('read')->andReturn(new ServerState($state, false, 0, 0, 0, 0, 0, 0));
    $guard = new ServerPowerGuard(Mockery::mock(SendsServerPower::class)->shouldIgnoreMissing(), $reader);

    return new EggChanger(
        $eggs ?? Mockery::mock(ChangesServerEgg::class),
        $guard,
        $backups ?? Mockery::mock(InitiatesBackups::class),
    );
}

test('egg preview maps kept, defaulted, reset and dropped variables without leaking hidden values', function (): void {
    useBatchEDatabase();
    $server = Server::query()->findOrFail(1);
    $preview = batchEChanger('offline')->preview($server, Egg::query()->findOrFail(2));

    expect(array_column($preview['kept'], 'env_variable'))->toContain('SERVER_JARFILE', 'SECRET')
        ->and(collect($preview['kept'])->firstWhere('env_variable', 'SERVER_JARFILE')['value'])->toBe('paper.jar')
        ->and(collect($preview['kept'])->firstWhere('env_variable', 'SECRET')['value'])->toBeNull()
        ->and(array_column($preview['defaults'], 'env_variable'))->toBe(['NEW_ONLY'])
        ->and(array_column($preview['reset'], 'env_variable'))->toBe(['QUERY_PORT'])
        ->and(array_column($preview['dropped'], 'env_variable'))->toBe(['OLD_ONLY'])
        ->and(implode(' ', $preview['warnings']))->toContain('OLD_ONLY')
        ->and($preview['same_egg'])->toBeFalse();
});

test('egg switch refuses same egg, unknown image and online server without auto-stop', function (): void {
    useBatchEDatabase();
    $server = Server::query()->findOrFail(1);

    expect(fn () => batchEChanger('offline')->switch($server, Egg::query()->findOrFail(1)))
        ->toThrow(HttpException::class, 'already uses')
        ->and(fn () => batchEChanger('offline')->switch($server, Egg::query()->findOrFail(2), ['docker_image' => 'img:nope']))
        ->toThrow(HttpException::class, 'not offered')
        ->and(fn () => batchEChanger('running')->switch($server, Egg::query()->findOrFail(2)))
        ->toThrow(HttpException::class, 'Stop it first');
});

test('egg switch with backup first starts backup, applies image and syncs wings', function (): void {
    useBatchEDatabase();
    $server = Server::query()->findOrFail(1);
    $egg = Egg::query()->findOrFail(2);

    $eggs = Mockery::mock(ChangesServerEgg::class);
    $eggs->shouldReceive('change')->once()->andReturnUsing(function (Server $s, Egg $e): Server {
        $s->forceFill(['egg_id' => $e->id, 'startup' => $e->startup, 'image' => 'img:java21'])->save();

        return $s->fresh();
    });
    $backup = new Backup;
    $backup->uuid = 'backup-uuid';
    $backups = Mockery::mock(InitiatesBackups::class);
    $backups->shouldReceive('initiate')->once()->andReturn($backup);

    Http::fake(['*' => Http::response([], 204)]);

    $result = batchEChanger('offline', $eggs, $backups)->switch($server, $egg, [
        'docker_image' => 'img:java17',
        'backup_first' => true,
    ]);

    expect($result['backup_id'])->toBe('backup-uuid')
        ->and($result['image'])->toBe('img:java17')
        ->and(Server::query()->findOrFail(1)->egg_id)->toBe(2);
    Http::assertSent(fn ($request): bool => str_contains($request->url(), '/sync'));
});

test('egg switch backup first fails honestly when no backup slots', function (): void {
    useBatchEDatabase();
    DB::table('servers')->update(['backup_limit' => 0]);
    $server = Server::query()->findOrFail(1);

    expect(fn () => batchEChanger('offline')->switch($server, Egg::query()->findOrFail(2), ['backup_first' => true]))
        ->toThrow(HttpException::class, 'no backup slots');
});

test('node health parses wings v2 and v1 system payloads', function (): void {
    $health = new NodeHealth(Mockery::mock(SoftwareVersionService::class));

    $v2 = $health->parseSystemInformation([
        'version' => '1.13.6',
        'system' => ['os' => 'linux', 'architecture' => 'amd64', 'cpu_threads' => 8, 'memory_bytes' => 17179869184, 'kernel_version' => '6.8.0'],
    ]);
    expect($v2)->toMatchArray(['version' => '1.13.6', 'os' => 'linux', 'cpu_threads' => 8, 'memory_bytes' => 17179869184]);

    $v1 = $health->parseSystemInformation(['version' => '1.11.0', 'os' => 'linux', 'architecture' => 'arm64', 'cpu_count' => 4]);
    expect($v1['cpu_threads'])->toBe(4)
        ->and($v1['memory_bytes'])->toBeNull();
});

test('node health collect reports reachable node, allocated alerts and outdated daemon', function (): void {
    useBatchEDatabase();
    DB::table('servers')->update(['memory' => 16000, 'disk' => 90000]);
    Http::fake(['*' => Http::response([
        'version' => '1.11.0',
        'system' => ['os' => 'linux', 'architecture' => 'amd64', 'cpu_threads' => 8, 'memory_bytes' => 17179869184],
    ], 200)]);

    $versions = Mockery::mock(SoftwareVersionService::class);
    $versions->shouldReceive('getDaemon')->andReturn('1.13.6');
    $result = (new NodeHealth($versions))->collect();

    $node = $result['nodes'][0];
    expect($node['reachable'])->toBeTrue()
        ->and($node['daemon_version'])->toBe('1.11.0')
        ->and($node['servers_count'])->toBe(1)
        ->and($node['allocations_used'])->toBe(1)
        ->and(implode(' ', array_column($node['alerts'], 'message')))
        ->toContain('Allocated memory')->toContain('Allocated disk')->toContain('older than');
});

test('node health collect reports unreachable node honestly', function (): void {
    useBatchEDatabase();
    Http::fake(['*' => Http::response(['errors' => [['detail' => 'down']]], 502)]);

    $versions = Mockery::mock(SoftwareVersionService::class);
    $versions->shouldReceive('getDaemon')->andReturn('error');
    $result = (new NodeHealth($versions))->collect();

    expect($result['latest_daemon_version'])->toBeNull()
        ->and($result['nodes'][0]['reachable'])->toBeFalse()
        ->and($result['nodes'][0]['alerts'][0]['level'])->toBe('critical');
});

test('bulk power reports per-server results including failures and missing servers', function (): void {
    useBatchEDatabase();
    $power = Mockery::mock(SendsServerPower::class);
    $power->shouldReceive('send')->once()->with(Mockery::type(Server::class), 'restart');

    $request = BulkPowerRequest::create('/api/admin/servers/bulk-power', 'POST', [
        'server_ids' => [1, 99],
        'signal' => 'restart',
    ]);
    $response = (new BulkPowerController)($request, $power);
    $data = json_decode($response->getContent(), true)['data'];

    expect($data['results'][0])->toMatchArray(['server_id' => 1, 'ok' => true])
        ->and($data['results'][1])->toMatchArray(['server_id' => 99, 'ok' => false, 'error' => 'Server not found.']);
});
