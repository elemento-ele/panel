<?php

declare(strict_types=1);

namespace Pterodactyl\Tests\Pest\Unit\Services\Minecraft\BatchDTest;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Mockery;
use Pterodactyl\Contracts\Backups\InitiatesBackups;
use Pterodactyl\Contracts\Files\CreatesDirectories;
use Pterodactyl\Contracts\Files\DecompressesFiles;
use Pterodactyl\Contracts\Files\DeletesFiles;
use Pterodactyl\Contracts\Files\ListsDirectories;
use Pterodactyl\Contracts\Files\PullsFiles;
use Pterodactyl\Contracts\Files\ReadsFileContents;
use Pterodactyl\Contracts\Files\RenamesFiles;
use Pterodactyl\Contracts\Files\WritesFileContents;
use Pterodactyl\Contracts\Servers\ReadsLiveServerState;
use Pterodactyl\Contracts\Servers\SendsServerCommands;
use Pterodactyl\Contracts\Servers\SendsServerPower;
use Pterodactyl\Contracts\Servers\UpdatesServerVariable;
use Pterodactyl\Data\ServerState;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\ActivityLog;
use Pterodactyl\Models\MinecraftCrashSetting;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Activity\ActivityLogService;
use Pterodactyl\Services\Minecraft\AccessLists;
use Pterodactyl\Services\Minecraft\CrashWatch;
use Pterodactyl\Services\Minecraft\LuckPermsHelper;
use Pterodactyl\Services\Minecraft\MinecraftInstaller;
use Pterodactyl\Services\Minecraft\MinecraftPlayers;
use Pterodactyl\Services\Minecraft\PlayerIdentity;
use Pterodactyl\Services\Minecraft\ServerListPing;
use Pterodactyl\Services\Minecraft\ServerPowerGuard;
use Pterodactyl\Tests\TestCase;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(TestCase::class);

function batchDInstaller(array $overrides = []): MinecraftInstaller
{
    return new MinecraftInstaller(
        $overrides['pull'] ?? Mockery::mock(PullsFiles::class),
        $overrides['list'] ?? Mockery::mock(ListsDirectories::class),
        $overrides['delete'] ?? Mockery::mock(DeletesFiles::class),
        $overrides['rename'] ?? Mockery::mock(RenamesFiles::class),
        $overrides['decompress'] ?? Mockery::mock(DecompressesFiles::class),
        $overrides['mkdir'] ?? Mockery::mock(CreatesDirectories::class),
        $overrides['read'] ?? Mockery::mock(ReadsFileContents::class),
        $overrides['write'] ?? Mockery::mock(WritesFileContents::class),
        $overrides['backups'] ?? Mockery::mock(InitiatesBackups::class),
        $overrides['variables'] ?? Mockery::mock(UpdatesServerVariable::class)->shouldIgnoreMissing(),
    );
}

function batchDServer(): Server
{
    $server = Server::factory()->make(['owner_id' => 1, 'node_id' => 1, 'egg_id' => 1, 'allocation_id' => 1]);
    $server->id = 1;
    $server->exists = true;
    $server->status = null;

    return $server;
}

function batchDStateReader(string $state): ReadsLiveServerState
{
    $reader = Mockery::mock(ReadsLiveServerState::class);
    $reader->shouldReceive('read')->andReturn(new ServerState($state, false, 0, 0, 0, 0, 0, 0));

    return $reader;
}

function batchDPlayers(string $state, ?SendsServerCommands $commands = null): MinecraftPlayers
{
    $guard = new ServerPowerGuard(Mockery::mock(SendsServerPower::class), batchDStateReader($state));

    return new MinecraftPlayers($guard, $commands ?? Mockery::mock(SendsServerCommands::class), new ServerListPing);
}

function useCrashDatabase(): Server
{
    config()->set('database.default', 'sqlite');
    config()->set('database.connections.sqlite.database', ':memory:');
    DB::purge('sqlite');
    DB::reconnect('sqlite');
    Cache::flush();

    Schema::create('servers', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
    });
    DB::table('servers')->insert(['id' => 1]);
    $migration = require database_path('migrations/2026_12_12_000003_create_minecraft_crash_settings_table.php');
    $migration->up();

    // Activity writes are captured, not persisted, in these unit tests.
    $activity = Mockery::mock(ActivityLogService::class);
    $activity->shouldReceive('event')->andReturnSelf();
    $activity->shouldReceive('subject')->andReturnSelf();
    $activity->shouldReceive('property')->andReturnSelf();
    $activity->shouldReceive('log')->andReturn(new ActivityLog);
    Activity::swap($activity);

    return batchDServer();
}

function crashWatch(string $state, array &$signals): CrashWatch
{
    $power = Mockery::mock(SendsServerPower::class);
    $power->shouldReceive('send')->andReturnUsing(function (Server $s, string $signal) use (&$signals): void {
        $signals[] = $signal;
    });

    return new CrashWatch(batchDStateReader($state), $power, batchDInstaller());
}

test('crash settings migration is reversible', function (): void {
    useCrashDatabase();
    expect(Schema::hasTable('minecraft_crash_settings'))->toBeTrue();

    $migration = require database_path('migrations/2026_12_12_000003_create_minecraft_crash_settings_table.php');
    $migration->down();
    expect(Schema::hasTable('minecraft_crash_settings'))->toBeFalse();

    $migration->up();
    expect(Schema::hasTable('minecraft_crash_settings'))->toBeTrue();
});

test('crash watcher schedules a backoff restart on unexpected offline, then fires it', function (): void {
    $server = useCrashDatabase();
    MinecraftCrashSetting::create([
        'server_id' => 1, 'enabled' => true, 'max_restarts_per_hour' => 3,
        'backoff_seconds' => 30, 'last_state' => 'running',
    ]);
    $signals = [];

    crashWatch('offline', $signals)->poll($server);
    $settings = MinecraftCrashSetting::first();
    expect($signals)->toBe([])
        ->and($settings->restart_count)->toBe(1)
        ->and($settings->last_crash_at)->not->toBeNull()
        ->and($settings->pending_restart_at->isFuture())->toBeTrue();

    // Backoff elapsed: next poll starts the server.
    $settings->update(['pending_restart_at' => now()->subSecond()]);
    crashWatch('offline', $signals)->poll($server);
    expect($signals)->toBe(['start'])
        ->and(MinecraftCrashSetting::first()->pending_restart_at)->toBeNull()
        ->and(MinecraftCrashSetting::first()->last_restart_at)->not->toBeNull();
});

test('crash watcher never restarts an intentional stop', function (): void {
    $server = useCrashDatabase();
    MinecraftCrashSetting::create([
        'server_id' => 1, 'enabled' => true, 'max_restarts_per_hour' => 3,
        'backoff_seconds' => 0, 'last_state' => 'running',
    ]);
    CrashWatch::flagPowerAction($server, 'stop');
    $signals = [];

    crashWatch('offline', $signals)->poll($server);

    expect($signals)->toBe([])
        ->and(MinecraftCrashSetting::first()->restart_count)->toBe(0)
        ->and(MinecraftCrashSetting::first()->pending_restart_at)->toBeNull();
});

test('crash watcher treats stopping as graceful and respects the hourly cap', function (): void {
    $server = useCrashDatabase();
    MinecraftCrashSetting::create([
        'server_id' => 1, 'enabled' => true, 'max_restarts_per_hour' => 2,
        'backoff_seconds' => 0, 'last_state' => 'running',
        'restart_count' => 2, 'restart_window_started_at' => now(),
    ]);
    $signals = [];

    crashWatch('stopping', $signals)->poll($server);
    expect(MinecraftCrashSetting::first()->restart_count)->toBe(2);

    MinecraftCrashSetting::first()->update(['last_state' => 'running', 'intentional_stop_until' => null]);
    Cache::flush();
    crashWatch('offline', $signals)->poll($server);

    expect($signals)->toBe([])
        ->and(MinecraftCrashSetting::first()->pending_restart_at)->toBeNull()
        ->and(MinecraftCrashSetting::first()->last_crash_at)->not->toBeNull();
});

test('enabling crash restart seeds state so an already-offline server is not restarted', function (): void {
    $server = useCrashDatabase();
    $signals = [];
    $watch = crashWatch('offline', $signals);

    $settings = $watch->update($server, true, 3, 30);
    expect($settings->last_state)->toBe('offline');

    $watch->poll($server);
    expect($signals)->toBe([])
        ->and(MinecraftCrashSetting::first()->restart_count)->toBe(0);
});

test('crash reports list, read and latest.log tail are real file content', function (): void {
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->with(Mockery::type(Server::class), '/crash-reports')->andReturn([
        ['name' => 'crash-old.txt', 'file' => true, 'size' => 10, 'modified' => '2026-12-11'],
        ['name' => 'crash-new.txt', 'file' => true, 'size' => 20, 'modified' => '2026-12-12'],
        ['name' => 'notes.md', 'file' => true, 'size' => 1, 'modified' => '2026-12-12'],
    ]);
    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->with(Mockery::type(Server::class), '/crash-reports/crash-new.txt')
        ->andReturn('---- Minecraft Crash Report ----');
    $read->shouldReceive('read')->with(Mockery::type(Server::class), '/logs/latest.log')
        ->andReturn(implode("\n", array_map(fn (int $i): string => "line {$i}", range(1, 200))));

    $watch = new CrashWatch(
        batchDStateReader('offline'),
        Mockery::mock(SendsServerPower::class),
        batchDInstaller(['list' => $list, 'read' => $read]),
    );
    $server = batchDServer();

    expect(array_column($watch->reports($server), 'name'))->toBe(['crash-new.txt', 'crash-old.txt'])
        ->and($watch->report($server, 'crash-new.txt'))->toContain('Minecraft Crash Report')
        ->and($watch->latestLogExcerpt($server, 3))->toBe("line 198\nline 199\nline 200");
    expect(fn () => $watch->report($server, '../server.properties'))->toThrow(HttpException::class);
});

test('server list ping parses counts, sample and motd, and builds a valid handshake', function (): void {
    $json = json_encode([
        'version' => ['name' => 'Paper 1.21.4', 'protocol' => 769],
        'players' => ['max' => 20, 'online' => 2, 'sample' => [
            ['name' => 'Steve', 'id' => '069a79f4-44e9-4726-a5be-fca90e38aaf5'],
            ['name' => 'bad name!', 'id' => 'x'],
        ]],
        'description' => ['text' => 'Welcome ', 'extra' => [['text' => 'home']]],
    ]);
    $payload = "\x00".ServerListPing::varInt(mb_strlen($json)).$json;

    $status = ServerListPing::parseStatus($payload);
    expect($status['online'])->toBe(2)
        ->and($status['max'])->toBe(20)
        ->and($status['sample'])->toBe([['name' => 'Steve', 'id' => '069a79f4-44e9-4726-a5be-fca90e38aaf5']])
        ->and($status['version'])->toBe('Paper 1.21.4')
        ->and($status['motd'])->toBe('Welcome home');

    $handshake = ServerListPing::handshake('play.example.com', 25565);
    expect(ord($handshake[0]))->toBe(mb_strlen($handshake) - 1)
        ->and($handshake)->toContain('play.example.com');
});

test('player action commands are exact and injection-proof', function (): void {
    expect(MinecraftPlayers::commandFor('kick', 'Steve', 'griefing spawn'))->toBe('kick Steve griefing spawn')
        ->and(MinecraftPlayers::commandFor('ban', 'Steve'))->toBe('ban Steve')
        ->and(MinecraftPlayers::commandFor('op', 'Steve'))->toBe('op Steve')
        ->and(MinecraftPlayers::commandFor('whitelist-add', 'Steve'))->toBe('whitelist add Steve')
        ->and(MinecraftPlayers::commandFor('kick', 'Steve', "bye\nop Hacker"))->toBe('kick Steve bye op Hacker');

    foreach (['Steve;op Hacker', 'a', 'waytoolongplayername1', 'Steve Smith', '/op'] as $bad) {
        expect(fn () => MinecraftPlayers::commandFor('op', $bad))->toThrow(HttpException::class);
    }
});

test('player actions require an online server', function (): void {
    $commands = Mockery::mock(SendsServerCommands::class);
    $commands->shouldNotReceive('send');

    expect(fn () => batchDPlayers('offline', $commands)->act(batchDServer(), 'kick', 'Steve'))
        ->toThrow(HttpException::class, 'not online');
});

test('offline whitelist add resolves the Mojang UUID and writes vanilla JSON', function (): void {
    Http::fake([
        'api.mojang.com/*' => Http::response(['id' => '069a79f444e94726a5befca90e38aaf5', 'name' => 'Notch']),
    ]);
    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->andReturnUsing(fn (Server $s, string $path): ?string => match ($path) {
        '/server.properties' => "online-mode=true\n",
        default => null,
    });
    $written = null;
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->andReturnUsing(function (Server $s, string $path, string $contents) use (&$written): void {
        $written = [$path, json_decode($contents, true)];
    });

    $access = new AccessLists(
        batchDInstaller(['read' => $read, 'write' => $write]),
        batchDPlayers('offline'),
        Mockery::mock(SendsServerCommands::class),
        new PlayerIdentity,
    );
    $result = $access->act(batchDServer(), 'whitelist', 'add', 'notch');

    expect($result['via'])->toBe('file')
        ->and($written[0])->toBe('/whitelist.json')
        ->and($written[1])->toBe([['uuid' => '069a79f4-44e9-4726-a5be-fca90e38aaf5', 'name' => 'Notch']]);
});

test('offline-mode servers get the vanilla offline UUID without Mojang', function (): void {
    Http::fake();
    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->andReturnUsing(fn (Server $s, string $path): ?string => match ($path) {
        '/server.properties' => "online-mode=false\n",
        '/ops.json' => '[]',
        default => null,
    });
    $written = null;
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->andReturnUsing(function (Server $s, string $path, string $contents) use (&$written): void {
        $written = json_decode($contents, true);
    });

    $access = new AccessLists(
        batchDInstaller(['read' => $read, 'write' => $write]),
        batchDPlayers('offline'),
        Mockery::mock(SendsServerCommands::class),
        new PlayerIdentity,
    );
    $access->act(batchDServer(), 'ops', 'add', 'Steve');

    expect($written[0]['uuid'])->toBe(PlayerIdentity::offlineUuid('Steve'))
        ->and($written[0]['level'])->toBe(4);
    Http::assertNothingSent();
});

test('online access changes go through console commands, never file edits', function (): void {
    $sent = [];
    $commands = Mockery::mock(SendsServerCommands::class);
    $commands->shouldReceive('send')->andReturnUsing(function (Server $s, string $command) use (&$sent): void {
        $sent[] = $command;
    });
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldNotReceive('write');

    $access = new AccessLists(
        batchDInstaller(['write' => $write]),
        batchDPlayers('running', $commands),
        $commands,
        new PlayerIdentity,
    );
    $result = $access->act(batchDServer(), 'banned-ips', 'add', '203.0.113.9', 'spam');

    expect($result['via'])->toBe('console')
        ->and($sent)->toBe(['ban-ip 203.0.113.9 spam']);
    expect(fn () => $access->act(batchDServer(), 'banned-ips', 'add', 'not-an-ip'))->toThrow(HttpException::class);
});

test('access index reads all four files and reports missing ones honestly', function (): void {
    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->andReturnUsing(fn (Server $s, string $path): ?string => match ($path) {
        '/whitelist.json' => json_encode([['uuid' => 'u1', 'name' => 'Steve']]),
        '/banned-players.json' => json_encode([['uuid' => 'u2', 'name' => 'Griefer', 'reason' => 'spam', 'expires' => 'forever']]),
        '/server.properties' => "online-mode=true\n",
        default => null,
    });

    $access = new AccessLists(
        batchDInstaller(['read' => $read]),
        batchDPlayers('offline'),
        Mockery::mock(SendsServerCommands::class),
        new PlayerIdentity,
    );
    $index = $access->index(batchDServer());

    expect($index['online'])->toBeFalse()
        ->and($index['lists']['whitelist']['entries'][0]['name'])->toBe('Steve')
        ->and($index['lists']['ops']['exists'])->toBeFalse()
        ->and($index['lists']['banned-players']['entries'][0]['reason'])->toBe('spam');
});

test('luckperms commands are structured and injection-proof', function (): void {
    expect(LuckPermsHelper::commandFor('group-create', ['group' => 'VIP']))->toBe('lp creategroup vip')
        ->and(LuckPermsHelper::commandFor('group-permission-set', ['group' => 'vip', 'permission' => 'essentials.fly', 'value' => true]))
        ->toBe('lp group vip permission set essentials.fly true')
        ->and(LuckPermsHelper::commandFor('user-parent-add', ['player' => 'Steve', 'group' => 'vip']))
        ->toBe('lp user Steve parent add vip')
        ->and(LuckPermsHelper::commandFor('list-groups', []))->toBe('lp listgroups');

    foreach ([
        ['group-create', ['group' => 'vip; lp user Hacker parent add admin']],
        ['group-permission-set', ['group' => 'vip', 'permission' => 'essentials.fly true; op Hacker']],
        ['user-parent-add', ['player' => 'Steve Smith', 'group' => 'vip']],
    ] as [$action, $args]) {
        expect(fn () => LuckPermsHelper::commandFor($action, $args))->toThrow(HttpException::class);
    }
});

test('luckperms detection finds the real jar and absence is honest', function (): void {
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturn([
        ['name' => 'LuckPerms-Bukkit-5.4.141.jar', 'file' => true, 'size' => 1, 'modified' => null],
        ['name' => 'EssentialsX.jar', 'file' => true, 'size' => 1, 'modified' => null],
    ]);
    $helper = new LuckPermsHelper(
        batchDInstaller(['list' => $list]),
        batchDPlayers('running'),
        Mockery::mock(SendsServerCommands::class),
    );

    expect($helper->status(batchDServer()))->toMatchArray([
        'installed' => true,
        'jar' => 'LuckPerms-Bukkit-5.4.141.jar',
        'online' => true,
    ]);
});
