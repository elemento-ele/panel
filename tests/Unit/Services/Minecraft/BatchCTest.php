<?php

declare(strict_types=1);

namespace Pterodactyl\Tests\Pest\Unit\Services\Minecraft\BatchCTest;

use Illuminate\Support\Facades\Http;
use Mockery;
use Pterodactyl\Contracts\Backups\InitiatesBackups;
use Pterodactyl\Contracts\Backups\RestoresBackups;
use Pterodactyl\Contracts\Files\CreatesDirectories;
use Pterodactyl\Contracts\Files\DecompressesFiles;
use Pterodactyl\Contracts\Files\DeletesFiles;
use Pterodactyl\Contracts\Files\ListsDirectories;
use Pterodactyl\Contracts\Files\PullsFiles;
use Pterodactyl\Contracts\Files\ReadsFileContents;
use Pterodactyl\Contracts\Files\RenamesFiles;
use Pterodactyl\Contracts\Files\WritesFileContents;
use Pterodactyl\Contracts\Servers\ReadsLiveServerState;
use Pterodactyl\Contracts\Servers\SendsServerPower;
use Pterodactyl\Contracts\Servers\UpdatesServerVariable;
use Pterodactyl\Data\ServerState;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Minecraft\BuildToolsInstaller;
use Pterodactyl\Services\Minecraft\LoaderInstaller;
use Pterodactyl\Services\Minecraft\MinecraftInstaller;
use Pterodactyl\Services\Minecraft\ServerPowerGuard;
use Pterodactyl\Services\Minecraft\ServerStartup;
use Pterodactyl\Services\Minecraft\WorldRollback;
use Pterodactyl\Tests\TestCase;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(TestCase::class);

function installer(array $overrides = []): MinecraftInstaller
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

function server(array $attributes = []): Server
{
    return Server::factory()->make([
        'owner_id' => 1,
        'node_id' => 1,
        'egg_id' => 1,
        'allocation_id' => 1,
        'image' => 'ghcr.io/pterodactyl/yolks:java_21',
        'startup' => 'java -Xms128M -XX:MaxRAMPercentage=95.0 -jar {{SERVER_JARFILE}} nogui',
        ...$attributes,
    ]);
}

function stateReader(array &$states): ReadsLiveServerState
{
    $reader = Mockery::mock(ReadsLiveServerState::class);
    $reader->shouldReceive('read')->andReturnUsing(function () use (&$states): ServerState {
        $state = count($states) > 1 ? array_shift($states) : $states[0];

        return new ServerState($state, false, 0, 0, 0, 0, 0, 0);
    });

    return $reader;
}

test('power guard stops an online server, waits offline, installs, restarts', function (): void {
    config()->set('minecraft.power.poll_seconds', 1);
    $states = ['running', 'stopping', 'offline', 'offline'];
    $signals = [];
    $power = Mockery::mock(SendsServerPower::class);
    $power->shouldReceive('send')->andReturnUsing(function (Server $s, string $signal) use (&$signals): void {
        $signals[] = $signal;
    });

    $messages = [];
    $guarded = (new ServerPowerGuard($power, stateReader($states)))->run(
        server(),
        'the test install',
        fn (): string => 'done',
        function (string $message) use (&$messages): void {
            $messages[] = $message;
        },
    );

    expect($guarded['result'])->toBe('done')
        ->and($guarded['power'])->toMatchArray(['was_online' => true, 'restarted' => true])
        ->and($signals)->toBe(['stop', 'start'])
        ->and($messages[0])->toContain('Stopping the server');
});

test('power guard leaves an offline server alone', function (): void {
    $states = ['offline'];
    $power = Mockery::mock(SendsServerPower::class);
    $power->shouldNotReceive('send');

    $guarded = (new ServerPowerGuard($power, stateReader($states)))->run(server(), 'the test install', fn (): string => 'done');

    expect($guarded['power'])->toMatchArray(['was_online' => false, 'restarted' => false, 'note' => null]);
});

test('power guard failure leaves the server stopped with a manual start note', function (): void {
    $states = ['running', 'offline'];
    $signals = [];
    $power = Mockery::mock(SendsServerPower::class);
    $power->shouldReceive('send')->andReturnUsing(function (Server $s, string $signal) use (&$signals): void {
        $signals[] = $signal;
    });

    expect(fn () => (new ServerPowerGuard($power, stateReader($states)))->run(
        server(),
        'the test install',
        fn () => throw new HttpException(502, 'Download failed.'),
    ))->toThrow(HttpException::class, 'left stopped — start it manually');

    expect($signals)->toBe(['stop']);
});

test('power guard does not restart when somebody started the server during install', function (): void {
    $states = ['running', 'offline', 'running'];
    $signals = [];
    $power = Mockery::mock(SendsServerPower::class);
    $power->shouldReceive('send')->andReturnUsing(function (Server $s, string $signal) use (&$signals): void {
        $signals[] = $signal;
    });

    $guarded = (new ServerPowerGuard($power, stateReader($states)))->run(server(), 'the test install', fn (): string => 'done');

    expect($guarded['power']['restarted'])->toBeFalse()
        ->and($guarded['power']['note'])->toContain('not auto-started')
        ->and($signals)->toBe(['stop']);
});

test('power guard times out honestly when the server will not stop', function (): void {
    config()->set('minecraft.power.stop_timeout_seconds', 1);
    config()->set('minecraft.power.poll_seconds', 1);
    $states = ['running', 'stopping'];
    $power = Mockery::mock(SendsServerPower::class);
    $power->shouldReceive('send')->once()->with(Mockery::type(Server::class), 'stop');

    expect(fn () => (new ServerPowerGuard($power, stateReader($states)))->run(server(), 'the test install', fn (): string => 'done'))
        ->toThrow(HttpException::class, 'did not stop within 1 seconds');
});

test('forge loader downloads the official installer and sets a bootstrap startup', function (): void {
    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once()->with(
        Mockery::type(Server::class),
        'https://maven.minecraftforge.net/net/minecraftforge/forge/1.20.1-47.2.0/forge-1.20.1-47.2.0-installer.jar',
        '/',
        Mockery::on(fn (array $o): bool => $o['filename'] === 'forge-1.20.1-47.2.0-installer.jar'),
    );
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturn([['name' => 'forge-1.20.1-47.2.0-installer.jar', 'file' => true]]);
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->zeroOrMoreTimes();

    $startup = Mockery::mock(ServerStartup::class);
    $startup->shouldReceive('update')->once()->with(
        Mockery::type(Server::class),
        Mockery::on(fn (string $command): bool => str_contains($command, 'java -jar forge-1.20.1-47.2.0-installer.jar --installServer')
            && str_contains($command, '@libraries/net/minecraftforge/forge/1.20.1-47.2.0/unix_args.txt nogui')
            && str_contains($command, 'hostimet-bootstrap')),
    );

    $result = (new LoaderInstaller(installer(['pull' => $pull, 'list' => $list, 'write' => $write]), $startup))
        ->install(server(), ['loader' => 'forge', 'version' => '47.2.0', 'minecraft' => '1.20.1'], true);

    expect($result['status'])->toBe('bootstrap')
        ->and($result['message'])->toContain('next start it installs itself');
});

test('forge loader without startup permission downloads installer and explains the manual step', function (): void {
    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once();
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturn([['name' => 'neoforge-21.1.77-installer.jar', 'file' => true]]);
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->zeroOrMoreTimes();
    $startup = Mockery::mock(ServerStartup::class);
    $startup->shouldNotReceive('update');

    $result = (new LoaderInstaller(installer(['pull' => $pull, 'list' => $list, 'write' => $write]), $startup))
        ->install(server(), ['loader' => 'neoforge', 'version' => '21.1.77', 'minecraft' => '1.21.1'], false);

    expect($result['status'])->toBe('installer_ready')
        ->and($result['message'])->toContain('startup.update permission')
        ->and($result['message'])->toContain('--installServer');
});

test('loader plan rejects unsafe versions and java gate blocks old images', function (): void {
    $loader = new LoaderInstaller(installer(), Mockery::mock(ServerStartup::class));

    expect($loader->plan(['minecraft' => '1.21.4', 'fabric-loader' => '0.16.0']))
        ->toBe(['loader' => 'fabric', 'version' => '0.16.0', 'minecraft' => '1.21.4'])
        ->and($loader->plan(['minecraft' => '1.21.4']))->toBeNull()
        ->and(fn () => $loader->plan(['forge' => '47.2.0; rm -rf /', 'minecraft' => '1.20.1']))
        ->toThrow(HttpException::class, 'unsafe')
        ->and(fn () => $loader->assertJava(server(['image' => 'ghcr.io/pterodactyl/yolks:java_17']), '1.21.4'))
        ->toThrow(HttpException::class, 'Java 21');
});

test('world rollback lists previous worlds and restores one, keeping current aside', function (): void {
    // Stateful fake Wings root of folders.
    $folders = [
        'world' => ['level.dat'],
        'world-backup-20261210120000' => ['level.dat'],
        'world-backup-20261211120000' => ['level.dat'],
        'plugins' => [],
        'world-backup-notadate' => ['level.dat'],
    ];
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturnUsing(function (Server $s, string $directory) use (&$folders): array {
        if ($directory === '/') {
            return array_map(
                fn (string $name): array => ['name' => $name, 'file' => false, 'modified' => '2026-12-12'],
                array_keys($folders),
            );
        }
        $folder = trim($directory, '/');

        return array_map(
            fn (string $name): array => ['name' => $name, 'file' => true],
            $folders[$folder] ?? [],
        );
    });
    $rename = Mockery::mock(RenamesFiles::class);
    $rename->shouldReceive('rename')->andReturnUsing(function (Server $s, string $root, array $moves) use (&$folders): void {
        foreach ($moves as $move) {
            $folders[$move['to']] = $folders[$move['from']];
            unset($folders[$move['from']]);
        }
    });
    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->andReturn("level-name=world\n");

    $rollback = new WorldRollback(
        installer(['list' => $list, 'rename' => $rename, 'read' => $read]),
        Mockery::mock(RestoresBackups::class),
    );

    $index = $rollback->index(server());
    expect($index['current_world'])->toBe('world')
        ->and(array_column($index['previous'], 'name'))->toBe(['world-backup-20261211120000', 'world-backup-20261210120000'])
        ->and($index['previous'][0]['saved_at'])->toBe('2026-12-11T12:00:00');

    $result = $rollback->restoreFolder(server(), 'world-backup-20261210120000', false, false);
    expect($result['world'])->toBe('world')
        ->and($result['restored_from'])->toBe('world-backup-20261210120000')
        ->and($result['previous_world_backup'])->toStartWith('world-backup-')
        ->and($folders)->toHaveKey('world')
        ->and($folders)->not->toHaveKey('world-backup-20261210120000');

    expect(fn () => $rollback->restoreFolder(server(), 'plugins', false, false))
        ->toThrow(HttpException::class, 'not a previous world')
        ->and(fn () => $rollback->deletePrevious(server(), 'world'))
        ->toThrow(HttpException::class, 'Only previous world folders');
});

function guardMock(): ServerPowerGuard
{
    $guard = Mockery::mock(ServerPowerGuard::class);
    $guard->shouldReceive('run')->andReturnUsing(
        fn (Server $s, string $label, callable $work, ?callable $status = null): array => [
            'result' => $work(),
            'power' => ['was_online' => false, 'restarted' => false, 'note' => null],
        ]
    );

    return $guard;
}

test('buildtools preflight failure without startup permission is a clear error, not fake', function (): void {
    config()->set('minecraft.buildtools.java_binary', '/nonexistent/java');
    config()->set('minecraft.buildtools.git_binary', '/nonexistent/git');

    $installer = new BuildToolsInstaller(installer(), Mockery::mock(ServerStartup::class), guardMock());

    expect($installer->preflight()['missing'])->toBe(['Java', 'git'])
        ->and(fn () => $installer->install(server(), '1.21.4', 'server.jar', false, false))
        ->toThrow(HttpException::class, 'missing Java and git');
});

test('buildtools bootstrap mode pulls official jar and sets compile-on-start startup', function (): void {
    config()->set('minecraft.buildtools.java_binary', '/nonexistent/java');
    config()->set('minecraft.buildtools.git_binary', '/nonexistent/git');

    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once()->with(
        Mockery::type(Server::class),
        BuildToolsInstaller::BUILDTOOLS_URL,
        '/',
        Mockery::on(fn (array $o): bool => $o['filename'] === 'BuildTools.jar'),
    );
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturn([['name' => 'BuildTools.jar', 'file' => true]]);
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->zeroOrMoreTimes();

    $startup = Mockery::mock(ServerStartup::class);
    $startup->shouldReceive('update')->once()->with(
        Mockery::type(Server::class),
        Mockery::on(fn (string $command): bool => str_contains($command, 'java -jar BuildTools.jar --rev 1.21.4')
            && str_contains($command, 'command -v git')
            && str_contains($command, '-jar {{SERVER_JARFILE}} nogui')),
    );

    $result = (new BuildToolsInstaller(installer(['pull' => $pull, 'list' => $list, 'write' => $write]), $startup, guardMock()))
        ->install(server(), '1.21.4', 'spigot-1.21.4.jar', false, true);

    expect($result['mode'])->toBe('bootstrap')
        ->and($result['warning'])->toContain('10–30 minutes');
});

test('buildtools panel compile swaps the compiled jar in size-verified', function (): void {
    $binDir = sys_get_temp_dir().'/hostimet-fake-bin-'.bin2hex(random_bytes(4));
    mkdir($binDir);
    file_put_contents($binDir.'/java', "#!/bin/sh\nif [ \"\$1\" = \"-version\" ]; then echo 'openjdk version \"21\"' >&2; exit 0; fi\necho 'Compiling Spigot...'\nprintf 'compiled-spigot-jar' > spigot-1.21.4.jar\n");
    file_put_contents($binDir.'/git', "#!/bin/sh\necho 'git version 2.43.0'\n");
    chmod($binDir.'/java', 0755);
    chmod($binDir.'/git', 0755);
    config()->set('minecraft.buildtools.java_binary', $binDir.'/java');
    config()->set('minecraft.buildtools.git_binary', $binDir.'/git');

    Http::fake([
        'hub.spigotmc.org/*' => Http::response(str_repeat('x', 200000)),
    ]);

    $files = ['server.jar' => 'old-jar'];
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->andReturnUsing(function (Server $s, string $path, string $contents) use (&$files): void {
        $files[basename($path)] = $contents;
    });
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturnUsing(function () use (&$files): array {
        return array_map(
            fn (string $name, string $contents): array => ['name' => $name, 'file' => true, 'size' => mb_strlen($contents)],
            array_keys($files),
            array_values($files),
        );
    });
    $rename = Mockery::mock(RenamesFiles::class);
    $rename->shouldReceive('rename')->andReturnUsing(function (Server $s, string $root, array $moves) use (&$files): void {
        foreach ($moves as $move) {
            $files[$move['to']] = $files[$move['from']];
            unset($files[$move['from']]);
        }
    });
    $delete = Mockery::mock(DeletesFiles::class);
    $delete->shouldReceive('delete')->andReturnUsing(function (Server $s, string $root, array $names) use (&$files): void {
        foreach ($names as $name) {
            unset($files[$name]);
        }
    });

    $messages = [];
    $result = (new BuildToolsInstaller(
        installer(['write' => $write, 'list' => $list, 'rename' => $rename, 'delete' => $delete]),
        Mockery::mock(ServerStartup::class),
        guardMock(),
    ))->install(server(), '1.21.4', 'server.jar', false, false, function (string $message) use (&$messages): void {
        $messages[] = $message;
    });

    expect($result['mode'])->toBe('compiled')
        ->and($files['server.jar'])->toBe('compiled-spigot-jar')
        ->and($messages[0])->toContain('Downloading official BuildTools');

    unlink($binDir.'/java');
    unlink($binDir.'/git');
    rmdir($binDir);
});
