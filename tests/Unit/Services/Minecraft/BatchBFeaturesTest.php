<?php

declare(strict_types=1);

namespace Pterodactyl\Tests\Pest\Unit\Services\Minecraft\BatchBFeaturesTest;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Client\Request;
use Illuminate\Routing\Route;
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
use Pterodactyl\Contracts\Servers\UpdatesServerVariable;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftInstallRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftReadRequest;
use Pterodactyl\Models\MinecraftModrinthInstall;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Minecraft\CatalogInstaller;
use Pterodactyl\Services\Minecraft\MinecraftInstaller;
use Pterodactyl\Services\Minecraft\ModrinthClient;
use Pterodactyl\Services\Minecraft\ModrinthInstallTracker;
use Pterodactyl\Services\Minecraft\ServerProperties;
use Pterodactyl\Tests\TestCase;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(TestCase::class);

/** Fresh in-memory SQLite with a minimal servers table + tracking table. */
function useTrackingDatabase(): Server
{
    config()->set('database.default', 'sqlite');
    config()->set('database.connections.sqlite.database', ':memory:');
    DB::purge('sqlite');
    DB::reconnect('sqlite');

    Schema::create('servers', function (Blueprint $table): void {
        $table->unsignedInteger('id')->primary();
    });
    DB::table('servers')->insert(['id' => 1]);

    $migration = require database_path('migrations/2026_12_12_000002_create_minecraft_modrinth_installs_table.php');
    $migration->up();

    $server = Server::factory()->make(['owner_id' => 1, 'node_id' => 1, 'egg_id' => 1, 'allocation_id' => 1]);
    $server->id = 1;
    $server->exists = true;

    return $server;
}

function batchBInstaller(array $overrides = []): MinecraftInstaller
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
        $overrides['variables'] ?? Mockery::mock(UpdatesServerVariable::class),
    );
}

function batchBCatalog(array $overrides = []): CatalogInstaller
{
    return new CatalogInstaller(new ModrinthClient, batchBInstaller($overrides), new ModrinthInstallTracker);
}

test('modrinth installs migration is reversible', function (): void {
    useTrackingDatabase();
    expect(Schema::hasTable('minecraft_modrinth_installs'))->toBeTrue();

    $migration = require database_path('migrations/2026_12_12_000002_create_minecraft_modrinth_installs_table.php');
    $migration->down();
    expect(Schema::hasTable('minecraft_modrinth_installs'))->toBeFalse();

    $migration->up();
    expect(Schema::hasTable('minecraft_modrinth_installs'))->toBeTrue();
});

test('tracker records installs and untracked files stay version unknown', function (): void {
    $server = useTrackingDatabase();
    $tracker = new ModrinthInstallTracker;

    $tracker->record($server, 'plugin',
        ['id' => 'v1', 'project_id' => 'proj', 'version_number' => '1.0', 'date_published' => '2026-01-01T00:00:00Z'],
        ['url' => 'https://cdn.modrinth.com/a.jar', 'hashes' => ['sha1' => str_repeat('a', 40)]],
        'a.jar', '/plugins', 'paper', '1.21.4');

    $merged = $tracker->mergeInstalled($server, 'plugin', [
        ['name' => 'a.jar', 'size' => 10, 'modified_at' => null],
        ['name' => 'manual.jar', 'size' => 20, 'modified_at' => null],
    ]);

    expect($merged[0]['tracked'])->toBeTrue()
        ->and($merged[0]['version_number'])->toBe('1.0')
        ->and($merged[1]['tracked'])->toBeFalse()
        ->and($merged[1]['version_number'])->toBeNull()
        ->and(MinecraftModrinthInstall::query()->count())->toBe(1);
});

test('datapack search uses all_project_types facet', function (): void {
    Http::fake(['api.modrinth.com/*' => Http::response(['hits' => [], 'total_hits' => 0, 'offset' => 0, 'limit' => 20])]);

    (new ModrinthClient)->search('datapack', 'graves', [], '1.21.4');

    Http::assertSent(function (Request $request): bool {
        $facets = json_decode((string) $request['facets'], true);

        return $facets === [['all_project_types:datapack'], ['versions:1.21.4']];
    });
});

test('datapack installs into level-name datapacks folder and is tracked', function (): void {
    $server = useTrackingDatabase();
    Http::fake([
        'api.modrinth.com/v2/version/dp1' => Http::response([
            'id' => 'dp1', 'project_id' => 'dp-proj', 'version_number' => '2.0',
            'date_published' => '2026-01-01T00:00:00Z', 'environment' => 'client_and_server', 'dependencies' => [],
            'files' => [['filename' => 'graves.zip', 'url' => 'https://cdn.modrinth.com/graves.zip', 'primary' => true, 'hashes' => ['sha1' => str_repeat('b', 40)]]],
        ]),
    ]);

    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->with(Mockery::type(Server::class), '/server.properties')
        ->andReturn("level-name=survival\nmotd=hi\n");
    $mkdir = Mockery::mock(CreatesDirectories::class);
    $mkdir->shouldReceive('create')->twice(); // survival, then datapacks inside it
    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once()
        ->with(Mockery::type(Server::class), 'https://cdn.modrinth.com/graves.zip', '/survival/datapacks',
            Mockery::on(fn (array $o): bool => $o['filename'] === 'graves.zip' && $o['foreground'] === true));

    $result = batchBCatalog(['read' => $read, 'mkdir' => $mkdir, 'pull' => $pull])
        ->installDatapack($server, 'dp1', '1.21.4', false);

    expect($result['directory'])->toBe('/survival/datapacks')
        ->and($result['installed'])->toBe(['graves.zip'])
        ->and(MinecraftModrinthInstall::query()->where('type', 'datapack')->value('version_number'))->toBe('2.0');
});

test('datapack directory defaults to world without properties', function (): void {
    $server = useTrackingDatabase();
    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->andReturn(null);

    expect(batchBCatalog(['read' => $read])->datapackDirectory($server))->toBe('/world/datapacks')
        ->and(ServerProperties::levelName("level-name=../evil\n"))->toBe('world');
});

test('resource pack install writes url sha1 and require preserving other lines, clear removes them', function (): void {
    $server = useTrackingDatabase();
    $sha1 = str_repeat('c', 40);
    Http::fake([
        'api.modrinth.com/v2/version/rp1' => Http::response([
            'id' => 'rp1', 'project_id' => 'rp-proj', 'version_number' => '3.0',
            'date_published' => '2026-01-01T00:00:00Z', 'environment' => 'client_only', 'dependencies' => [],
            'files' => [['filename' => 'faithful.zip', 'url' => 'https://cdn.modrinth.com/faithful.zip', 'primary' => true, 'hashes' => ['sha1' => $sha1]]],
        ]),
    ]);

    $properties = "#Minecraft server properties\nmotd=Hello\nresource-pack=\nmax-players=20\n";
    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->andReturnUsing(function () use (&$properties): string {
        return $properties;
    });
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->andReturnUsing(function ($server, $path, $contents) use (&$properties): void {
        $properties = $contents;
    });

    $catalog = batchBCatalog(['read' => $read, 'write' => $write]);
    $result = $catalog->installResourcePack($server, 'rp1', '1.21.4', true);

    expect($result['sha1'])->toBe($sha1)
        ->and($properties)->toContain('motd=Hello')
        ->and($properties)->toContain('max-players=20')
        ->and($properties)->toContain('resource-pack=https://cdn.modrinth.com/faithful.zip')
        ->and($properties)->toContain('resource-pack-sha1='.$sha1)
        ->and($properties)->toContain('require-resource-pack=true')
        ->and($catalog->resourcePackState($server)['version_number'])->toBe('3.0');

    $catalog->clearResourcePack($server);

    expect($properties)->not->toContain('resource-pack=https://')
        ->and($properties)->not->toContain('resource-pack-sha1=')
        ->and($properties)->toContain('require-resource-pack=false')
        ->and($properties)->toContain('motd=Hello')
        ->and(MinecraftModrinthInstall::query()->where('type', 'resourcepack')->count())->toBe(0);
});

test('update check only flags newer compatible versions', function (): void {
    $server = useTrackingDatabase();
    (new ModrinthInstallTracker)->record($server, 'plugin',
        ['id' => 'v1', 'project_id' => 'proj', 'version_number' => '1.0', 'date_published' => '2026-01-01T00:00:00Z'],
        ['url' => 'https://cdn.modrinth.com/a-1.0.jar', 'hashes' => []],
        'a-1.0.jar', '/plugins', 'paper', '1.21.4');

    Http::fake([
        'api.modrinth.com/v2/project/proj/version*' => Http::response([[
            'id' => 'v2', 'project_id' => 'proj', 'version_number' => '1.1', 'version_type' => 'release',
            'date_published' => '2026-02-01T00:00:00Z', 'environment' => 'server_only', 'loaders' => ['paper'],
            'game_versions' => ['1.21.4'],
            'files' => [['filename' => 'a-1.1.jar', 'url' => 'https://cdn.modrinth.com/a-1.1.jar', 'primary' => true]],
        ]]),
    ]);

    $checks = batchBCatalog()->checkUpdates($server, 'plugin', 'paper', '1.21.4');

    expect($checks[0]['update_available'])->toBeTrue()
        ->and($checks[0]['latest_version_number'])->toBe('1.1')
        ->and($checks[0]['current_version_number'])->toBe('1.0');
});

test('one-click update verifies checksum swaps jar and updates tracking', function (): void {
    $server = useTrackingDatabase();
    (new ModrinthInstallTracker)->record($server, 'plugin',
        ['id' => 'v1', 'project_id' => 'proj', 'version_number' => '1.0', 'date_published' => '2026-01-01T00:00:00Z'],
        ['url' => 'https://cdn.modrinth.com/a-1.0.jar', 'hashes' => []],
        'a-1.0.jar', '/plugins', 'paper', '1.21.4');

    $jarBytes = 'new-jar-bytes';
    Http::fake([
        'api.modrinth.com/v2/project/proj/version*' => Http::response([[
            'id' => 'v2', 'project_id' => 'proj', 'version_number' => '1.1', 'version_type' => 'release',
            'date_published' => '2026-02-01T00:00:00Z', 'environment' => 'server_only', 'loaders' => ['paper'],
            'game_versions' => ['1.21.4'], 'dependencies' => [],
            'files' => [['filename' => 'a-1.1.jar', 'url' => 'https://cdn.modrinth.com/a-1.1.jar', 'primary' => true,
                'hashes' => ['sha512' => hash('sha512', $jarBytes)]]],
        ]]),
        'api.modrinth.com/v2/version/v2' => Http::response([
            'id' => 'v2', 'project_id' => 'proj', 'version_number' => '1.1',
            'date_published' => '2026-02-01T00:00:00Z', 'environment' => 'server_only', 'dependencies' => [],
            'files' => [['filename' => 'a-1.1.jar', 'url' => 'https://cdn.modrinth.com/a-1.1.jar', 'primary' => true]],
        ]),
        'cdn.modrinth.com/*' => Http::response($jarBytes),
    ]);

    $files = ['a-1.0.jar'];
    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once()->andReturnUsing(function ($s, $url, $dir, $opts) use (&$files): void {
        $files[] = $opts['filename'];
    });
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturnUsing(function () use (&$files): array {
        return array_map(fn (string $name): array => ['name' => $name, 'file' => true], $files);
    });
    $rename = Mockery::mock(RenamesFiles::class);
    $rename->shouldReceive('rename')->andReturnUsing(function ($s, $root, $renames) use (&$files): void {
        foreach ($renames as $r) {
            $files = array_map(fn (string $n): string => $n === $r['from'] ? $r['to'] : $n, $files);
        }
    });
    $delete = Mockery::mock(DeletesFiles::class);
    $delete->shouldReceive('delete')->andReturnUsing(function ($s, $root, $names) use (&$files): void {
        $files = array_values(array_diff($files, $names));
    });

    $result = batchBCatalog(['pull' => $pull, 'list' => $list, 'rename' => $rename, 'delete' => $delete])
        ->updateTracked($server, 'plugin', 'a-1.0.jar', 'paper', '1.21.4', false);

    expect($result['updated_to'])->toBe('1.1')
        ->and($files)->toBe(['a-1.1.jar'])
        ->and(MinecraftModrinthInstall::query()->value('filename'))->toBe('a-1.1.jar')
        ->and(MinecraftModrinthInstall::query()->value('version_number'))->toBe('1.1');
});

test('update swap failure rolls back to the old jar', function (): void {
    $server = useTrackingDatabase();
    (new ModrinthInstallTracker)->record($server, 'plugin',
        ['id' => 'v1', 'project_id' => 'proj', 'version_number' => '1.0', 'date_published' => '2026-01-01T00:00:00Z'],
        ['url' => 'https://cdn.modrinth.com/a-1.0.jar', 'hashes' => []],
        'a-1.0.jar', '/plugins', 'paper', '1.21.4');

    Http::fake([
        'api.modrinth.com/v2/project/proj/version*' => Http::response([[
            'id' => 'v2', 'project_id' => 'proj', 'version_number' => '1.1', 'version_type' => 'release',
            'date_published' => '2026-02-01T00:00:00Z', 'environment' => 'server_only', 'loaders' => ['paper'],
            'game_versions' => ['1.21.4'], 'dependencies' => [],
            'files' => [['filename' => 'a-1.1.jar', 'url' => 'https://cdn.modrinth.com/a-1.1.jar', 'primary' => true, 'hashes' => []]],
        ]]),
        'api.modrinth.com/v2/version/v2' => Http::response([
            'id' => 'v2', 'project_id' => 'proj', 'version_number' => '1.1',
            'date_published' => '2026-02-01T00:00:00Z', 'environment' => 'server_only', 'dependencies' => [],
            'files' => [['filename' => 'a-1.1.jar', 'url' => 'https://cdn.modrinth.com/a-1.1.jar', 'primary' => true]],
        ]),
    ]);

    $files = ['a-1.0.jar'];
    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->andReturnUsing(function ($s, $url, $dir, $opts) use (&$files): void {
        $files[] = $opts['filename'];
    });
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturnUsing(function () use (&$files): array {
        return array_map(fn (string $name): array => ['name' => $name, 'file' => true], $files);
    });
    $rename = Mockery::mock(RenamesFiles::class);
    $rename->shouldReceive('rename')->andReturnUsing(function ($s, $root, $renames) use (&$files): void {
        foreach ($renames as $r) {
            if (str_starts_with($r['from'], '.hostimet-update-')) {
                throw new RuntimeException('wings rename refused');
            }
            $files = array_map(fn (string $n): string => $n === $r['from'] ? $r['to'] : $n, $files);
        }
    });
    $delete = Mockery::mock(DeletesFiles::class);
    $delete->shouldReceive('delete')->andReturnUsing(function ($s, $root, $names) use (&$files): void {
        $files = array_values(array_diff($files, $names));
    });

    expect(fn () => batchBCatalog(['pull' => $pull, 'list' => $list, 'rename' => $rename, 'delete' => $delete])
        ->updateTracked($server, 'plugin', 'a-1.0.jar', 'paper', '1.21.4', false))
        ->toThrow(HttpException::class, 'previous file kept');

    expect($files)->toContain('a-1.0.jar')
        ->and($files)->not->toContain('a-1.1.jar')
        ->and(MinecraftModrinthInstall::query()->value('version_number'))->toBe('1.0');
});

test('untracked files cannot be auto-updated', function (): void {
    $server = useTrackingDatabase();

    expect(fn () => batchBCatalog()->updateTracked($server, 'plugin', 'manual.jar', 'paper', '1.21.4', false))
        ->toThrow(HttpException::class, 'version is unknown');
});

test('minecraft read and install requests enforce file permissions', function (): void {
    $server = Server::factory()->make(['owner_id' => 1, 'node_id' => 1, 'egg_id' => 1, 'allocation_id' => 1]);
    $server->exists = true;

    foreach ([MinecraftReadRequest::class, MinecraftInstallRequest::class] as $class) {
        $route = new Route(['GET'], '/servers/{server}/minecraft', []);
        $request = $class::create('/servers/1/minecraft', 'GET');
        $route->bind($request);
        $route->setParameter('server', $server);
        $request->setRouteResolver(fn () => $route);

        $denied = Mockery::mock(User::class);
        $denied->shouldReceive('can')->andReturnFalse();
        $request->setUserResolver(fn () => $denied);
        expect($request->authorize())->toBeFalse();

        $allowed = Mockery::mock(User::class);
        $allowed->shouldReceive('can')->andReturnTrue();
        $request->setUserResolver(fn () => $allowed);
        expect($request->authorize())->toBeTrue();
    }
});
