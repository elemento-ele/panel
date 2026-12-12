<?php

declare(strict_types=1);

namespace Pterodactyl\Tests\Pest\Unit\Services\Minecraft\MinecraftInstallersTest;

use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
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
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Minecraft\CatalogInstaller;
use Pterodactyl\Services\Minecraft\MinecraftInstaller;
use Pterodactyl\Services\Minecraft\ModrinthClient;
use Pterodactyl\Services\Minecraft\ModrinthInstallTracker;
use Pterodactyl\Services\Minecraft\SoftwareCatalog;
use Pterodactyl\Services\Minecraft\SubdomainService;
use Pterodactyl\Tests\TestCase;
use Symfony\Component\HttpKernel\Exception\HttpException;
use ZipArchive;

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

function server(): Server
{
    return Server::factory()->make(['owner_id' => 1, 'node_id' => 1, 'egg_id' => 1, 'allocation_id' => 1]);
}

test('modrinth search sends plugin facets with compatible loaders', function (): void {
    Http::fake([
        'api.modrinth.com/*' => Http::response([
            'hits' => [['project_id' => 'Vebnzrzj', 'title' => 'LuckPerms']],
            'total_hits' => 1,
            'offset' => 0,
            'limit' => 20,
        ]),
    ]);

    $result = (new ModrinthClient)->search('plugin', 'luckperms', ['paper', 'spigot', 'bukkit'], '1.21.4');

    expect($result['total_hits'])->toBe(1)
        ->and($result['hits'][0]['title'])->toBe('LuckPerms');

    Http::assertSent(function (Request $request): bool {
        $facets = json_decode((string) $request['facets'], true);

        return $facets === [['project_type:plugin'], ['categories:paper', 'categories:spigot', 'categories:bukkit'], ['versions:1.21.4']]
            && str_contains($request->header('User-Agent')[0] ?? '', 'hostimet-panel');
    });
});

test('primary file skips sources jars and non-modrinth urls', function (): void {
    $version = ['files' => [
        ['filename' => 'plugin-sources.jar', 'url' => 'https://cdn.modrinth.com/a.jar', 'primary' => true, 'file_type' => 'sources-jar'],
        ['filename' => 'plugin.jar', 'url' => 'https://evil.example/plugin.jar', 'primary' => true, 'file_type' => null],
        ['filename' => 'plugin.jar', 'url' => 'https://cdn.modrinth.com/data/x/plugin.jar', 'primary' => false, 'file_type' => null],
    ]];

    expect(ModrinthClient::primaryFile($version, 'jar')['url'])->toBe('https://cdn.modrinth.com/data/x/plugin.jar')
        ->and(ModrinthClient::serverSafe(['environment' => 'client_only']))->toBeFalse()
        ->and(ModrinthClient::serverSafe(['environment' => 'server_only']))->toBeTrue();
});

test('unsafe paths and filenames are rejected', function (): void {
    expect(fn () => MinecraftInstaller::safePath('../server.properties'))->toThrow(HttpException::class)
        ->and(fn () => MinecraftInstaller::safePath('/etc/passwd'))->toThrow(HttpException::class)
        ->and(MinecraftInstaller::safePath('mods/plugin.jar'))->toBe('mods/plugin.jar')
        ->and(MinecraftInstaller::safeFilename('../../plugin.jar'))->toBe('plugin.jar');
});

test('plugin install pulls required dependencies first into plugins folder', function (): void {
    Http::fake([
        'api.modrinth.com/v2/version/main' => Http::response([
            'id' => 'main',
            'project_id' => 'main-project',
            'environment' => 'server_only',
            'dependencies' => [['version_id' => 'dep', 'project_id' => 'dep-project', 'dependency_type' => 'required']],
            'files' => [['filename' => 'main.jar', 'url' => 'https://cdn.modrinth.com/main.jar', 'primary' => true]],
        ]),
        'api.modrinth.com/v2/version/dep' => Http::response([
            'id' => 'dep',
            'project_id' => 'dep-project',
            'environment' => 'server_only',
            'dependencies' => [],
            'files' => [['filename' => 'dep.jar', 'url' => 'https://cdn.modrinth.com/dep.jar', 'primary' => true]],
        ]),
    ]);

    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once()->with(Mockery::type(Server::class), 'https://cdn.modrinth.com/dep.jar', '/plugins', Mockery::on(fn (array $o): bool => $o['filename'] === 'dep.jar' && $o['foreground'] === true));
    $pull->shouldReceive('pull')->once()->with(Mockery::type(Server::class), 'https://cdn.modrinth.com/main.jar', '/plugins', Mockery::on(fn (array $o): bool => $o['filename'] === 'main.jar'));

    $mkdir = Mockery::mock(CreatesDirectories::class);
    $mkdir->shouldReceive('create')->once();

    $result = (new CatalogInstaller(new ModrinthClient, installer(['pull' => $pull, 'mkdir' => $mkdir]), Mockery::mock(ModrinthInstallTracker::class)->shouldIgnoreMissing()))
        ->installJar(server(), 'plugin', 'main', 'paper', '1.21.4', false);

    expect($result['installed'])->toBe(['dep.jar', 'main.jar']);
});

test('client-only mod versions cannot be installed on a server', function (): void {
    Http::fake([
        'api.modrinth.com/*' => Http::response([
            'id' => 'sodium',
            'project_id' => 'AANobbMI',
            'environment' => 'client_only',
            'dependencies' => [],
            'files' => [['filename' => 'sodium.jar', 'url' => 'https://cdn.modrinth.com/sodium.jar', 'primary' => true]],
        ]),
    ]);

    $mkdir = Mockery::mock(CreatesDirectories::class);
    $mkdir->shouldReceive('create')->once();

    expect(fn () => (new CatalogInstaller(new ModrinthClient, installer(['mkdir' => $mkdir]), Mockery::mock(ModrinthInstallTracker::class)->shouldIgnoreMissing()))
        ->installJar(server(), 'mod', 'sodium', 'fabric', '1.21.4', false))
        ->toThrow(HttpException::class, 'client-only');
});

test('software catalog lists spigot as buildtools compiled with the time warning', function (): void {
    $software = collect((new SoftwareCatalog)->software())->keyBy('id');

    expect($software['spigot']['available'])->toBeTrue()
        ->and($software['spigot']['reason'])->toContain('BuildTools')
        ->and($software['spigot']['reason'])->toContain('10–30 minutes')
        ->and($software['paper']['available'])->toBeTrue()
        ->and($software['velocity']['proxy'])->toBeTrue()
        ->and((new SoftwareCatalog)->resolve('spigot', '1.21.4', null)['buildtools'])->toBeTrue();
});

test('paper versions and jar resolve through the fill api', function (): void {
    Http::fake([
        'fill.papermc.io/v3/projects/paper/versions/1.21.4/builds' => Http::response([
            ['id' => 232, 'channel' => 'STABLE', 'downloads' => ['server:default' => ['url' => 'https://fill-data.papermc.io/paper.jar', 'checksums' => ['sha256' => 'abc123']]]],
        ]),
        'fill.papermc.io/v3/projects/paper/versions/1.21.4' => Http::response([
            'version' => ['id' => '1.21.4', 'java' => ['version' => ['minimum' => 21]]],
        ]),
        'fill.papermc.io/v3/projects/paper' => Http::response([
            'versions' => ['1.21' => ['1.21.4', '1.21.3']],
        ]),
    ]);

    $catalog = new SoftwareCatalog;

    expect($catalog->versions('paper')[0]['version'])->toBe('1.21.4')
        ->and($catalog->resolve('paper', '1.21.4', null)['url'])->toBe('https://fill-data.papermc.io/paper.jar')
        ->and($catalog->resolve('paper', '1.21.4', null)['checksum'])->toBe(['algo' => 'sha256', 'hash' => 'abc123'])
        ->and($catalog->resolve('paper', '1.21.4', null)['java_min'])->toBe(21);
});

test('subdomains stay disabled without cloudflare configuration', function (): void {
    config()->set('minecraft.cloudflare', ['api_token' => null, 'zone_id' => null, 'zone_name' => null]);

    $service = new SubdomainService;

    expect($service->configured())->toBeFalse()
        ->and($service->list(server()))->toBe([])
        ->and(fn () => $service->create(server(), 'play'))->toThrow(HttpException::class, 'not enabled');
});

function subdomainServer(string $ip, ?string $alias): Server
{
    config()->set('minecraft.cloudflare', ['api_token' => 'test-token', 'zone_id' => 'zone123', 'zone_name' => 'example.com']);
    Http::fake(['api.cloudflare.com/*' => Http::response(['success' => true, 'result' => []])]);

    $server = server();
    $allocation = new Allocation;
    $allocation->forceFill(['ip' => $ip, 'ip_alias' => $alias, 'port' => 25565, 'is_default' => true]);
    $server->setRelation('allocations', collect([$allocation]));

    return $server;
}

/** @return list<array<string, mixed>> */
function cloudflareBodies(): array
{
    return collect(Http::recorded())->map(fn (array $pair): array => $pair[0]->data())->all();
}

test('subdomain with hostname alias on a bind-only ip creates cname and srv, never a hostname a record', function (): void {
    $result = (new SubdomainService)->create(subdomainServer('0.0.0.0', 'node.flarelax.qzz.io'), 'play');

    expect($result)->toMatchArray(['name' => 'play.example.com', 'ip' => 'node.flarelax.qzz.io', 'port' => 25565, 'type' => 'CNAME']);

    $bodies = cloudflareBodies();
    expect($bodies)->toHaveCount(2)
        ->and($bodies[0])->toMatchArray(['type' => 'CNAME', 'name' => 'play.example.com', 'content' => 'node.flarelax.qzz.io', 'ttl' => 300, 'proxied' => false])
        ->and($bodies[1]['type'])->toBe('SRV')
        ->and($bodies[1]['data'])->toMatchArray(['port' => 25565, 'target' => 'play.example.com'])
        ->and(collect($bodies)->contains(fn (array $body): bool => $body['type'] === 'A'))->toBeFalse();
});

test('subdomain with public ipv4 allocation creates a and srv records', function (): void {
    $result = (new SubdomainService)->create(subdomainServer('93.184.216.34', null), 'play');

    expect($result)->toMatchArray(['ip' => '93.184.216.34', 'type' => 'A']);

    $bodies = cloudflareBodies();
    expect($bodies[0])->toMatchArray(['type' => 'A', 'content' => '93.184.216.34', 'ttl' => 300, 'proxied' => false])
        ->and($bodies[1]['type'])->toBe('SRV');
});

test('subdomain with unusable allocation fails honestly with 422 and sends nothing to cloudflare', function (string $ip, ?string $alias): void {
    expect(fn () => (new SubdomainService)->create(subdomainServer($ip, $alias), 'play'))
        ->toThrow(HttpException::class, 'not a public address');

    Http::assertNothingSent();
})->with([
    'bind-only ip, no alias' => ['0.0.0.0', null],
    'private ip, no alias' => ['192.168.1.10', null],
    'private ip, private alias' => ['10.0.0.5', '192.168.1.10'],
]);

test('world install validates level.dat and moves the old world aside', function (): void {
    $rename = Mockery::mock(RenamesFiles::class);
    $rename->shouldReceive('rename')->once()->with(Mockery::type(Server::class), '/', Mockery::on(
        fn (array $files): bool => $files[0]['from'] === 'myworld.zip' && str_ends_with($files[0]['to'], '/myworld.zip')
    ));
    $rename->shouldReceive('rename')->once()->with(Mockery::type(Server::class), '/', Mockery::on(
        fn (array $files): bool => $files[0]['from'] === 'world' && str_starts_with($files[0]['to'], 'world-backup-')
    ));
    $rename->shouldReceive('rename')->once()->with(Mockery::type(Server::class), '/', Mockery::on(
        fn (array $files): bool => str_ends_with($files[0]['from'], '/myworld') && $files[0]['to'] === 'world'
    ));

    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturnUsing(function (Server $server, string $directory): array {
        return match (true) {
            str_ends_with($directory, '/myworld') => [['name' => 'level.dat', 'file' => true]],
            $directory === '/' => [['name' => 'world', 'file' => false]],
            default => [['name' => 'myworld', 'file' => false]],
        };
    });

    $mkdir = Mockery::mock(CreatesDirectories::class);
    $mkdir->shouldReceive('create')->once();
    $decompress = Mockery::mock(DecompressesFiles::class);
    $decompress->shouldReceive('decompress')->once();
    $delete = Mockery::mock(DeletesFiles::class);
    $delete->shouldReceive('delete')->once();
    $read = Mockery::mock(ReadsFileContents::class);
    $read->shouldReceive('read')->andReturn("level-name=world\n");

    $installer = installer([
        'rename' => $rename,
        'list' => $list,
        'mkdir' => $mkdir,
        'decompress' => $decompress,
        'delete' => $delete,
        'read' => $read,
    ]);

    $result = (new CatalogInstaller(new ModrinthClient, $installer, Mockery::mock(ModrinthInstallTracker::class)->shouldIgnoreMissing()))->installWorldArchive(server(), 'myworld.zip', false);

    expect($result['world'])->toBe('world')
        ->and($result['previous_world_backup'])->toStartWith('world-backup-');
});

test('modpack install pulls server files, skips client files, writes overrides', function (): void {
    $zipPath = tempnam(sys_get_temp_dir(), 'mrpack-test-');
    $zip = new ZipArchive;
    $zip->open($zipPath, ZipArchive::CREATE | ZipArchive::OVERWRITE);
    $zip->addFromString('modrinth.index.json', json_encode([
        'formatVersion' => 1,
        'game' => 'minecraft',
        'versionId' => '1.0',
        'name' => 'Test Pack',
        'dependencies' => ['minecraft' => '1.21.4', 'fabric-loader' => '0.16.0'],
        'files' => [
            ['path' => 'mods/server-mod.jar', 'env' => ['client' => 'required', 'server' => 'required'], 'downloads' => ['https://cdn.modrinth.com/server-mod.jar']],
            ['path' => 'mods/client-mod.jar', 'env' => ['client' => 'required', 'server' => 'unsupported'], 'downloads' => ['https://cdn.modrinth.com/client-mod.jar']],
            ['path' => 'resourcepacks/pretty.zip', 'env' => ['client' => 'required', 'server' => 'required'], 'downloads' => ['https://cdn.modrinth.com/pretty.zip']],
        ],
    ], JSON_THROW_ON_ERROR));
    $zip->addFromString('overrides/config/test.toml', "enabled=true\n");
    $zip->addFromString('server-overrides/config/test.toml', "enabled=false\n");
    $zip->addFromString('client-overrides/options.txt', "fov:90\n");
    $zip->close();
    $packBytes = file_get_contents($zipPath);
    unlink($zipPath);

    Http::fake([
        'api.modrinth.com/v2/version/pack' => Http::response([
            'id' => 'pack',
            'project_id' => 'pack-project',
            'environment' => 'client_and_server',
            'files' => [[
                'filename' => 'pack.mrpack',
                'url' => 'https://cdn.modrinth.com/pack.mrpack',
                'primary' => true,
                'hashes' => ['sha512' => hash('sha512', $packBytes)],
            ]],
        ]),
        'cdn.modrinth.com/pack.mrpack' => Http::response($packBytes),
        'meta.fabricmc.net/v2/versions/installer' => Http::response([
            ['version' => '1.0.1', 'stable' => true],
        ]),
    ]);

    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once()->with(
        Mockery::type(Server::class),
        'https://cdn.modrinth.com/server-mod.jar',
        '/mods',
        Mockery::on(fn (array $o): bool => $o['filename'] === 'server-mod.jar')
    );
    // The declared Fabric loader is auto-installed from the official meta API.
    $pull->shouldReceive('pull')->once()->with(
        Mockery::type(Server::class),
        'https://meta.fabricmc.net/v2/versions/loader/1.21.4/0.16.0/1.0.1/server/jar',
        '/',
        Mockery::on(fn (array $o): bool => $o['filename'] === 'fabric-server-launch.jar')
    );

    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->with(Mockery::type(Server::class), '/mods')->andReturn([
        ['name' => 'old-mod.jar', 'file' => true, 'size' => 10],
    ]);
    $list->shouldReceive('list')->with(Mockery::type(Server::class), '/')->andReturn([
        ['name' => 'fabric-server-launch.jar', 'file' => true, 'size' => 100],
    ]);
    $delete = Mockery::mock(DeletesFiles::class);
    $delete->shouldReceive('delete')->once()->with(Mockery::type(Server::class), '/mods', ['old-mod.jar']);
    $mkdir = Mockery::mock(CreatesDirectories::class);
    $mkdir->shouldReceive('create')->atLeast()->once();
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->once()->with(Mockery::type(Server::class), '/config/test.toml', "enabled=true\n");
    $write->shouldReceive('write')->once()->with(Mockery::type(Server::class), '/config/test.toml', "enabled=false\n");
    $write->shouldReceive('write')->once()->with(Mockery::type(Server::class), '/.hostimet-software.json', Mockery::type('string'));
    $write->shouldReceive('write')->once()->with(Mockery::type(Server::class), '/.hostimet-loader.json', Mockery::type('string'));

    $installer = installer(['pull' => $pull, 'list' => $list, 'delete' => $delete, 'mkdir' => $mkdir, 'write' => $write]);

    $result = (new CatalogInstaller(new ModrinthClient, $installer, Mockery::mock(ModrinthInstallTracker::class)->shouldIgnoreMissing()))->installModpack(server(), 'pack', false);

    expect($result['installed_files'])->toBe(1)
        ->and($result['skipped_files'])->toBe(2)
        ->and($result['overrides'])->toBe(2)
        ->and($result['dependencies'])->toBe(['minecraft' => '1.21.4', 'fabric-loader' => '0.16.0'])
        ->and($result['loader']['status'])->toBe('installed')
        ->and($result['loader']['jar'])->toBe('fabric-server-launch.jar')
        ->and($result['warnings'][0])->toContain('Fabric loader 0.16.0');
});

test('java requirements follow minecraft version and docker image', function (): void {
    expect(SoftwareCatalog::javaForGameVersion('26.4'))->toBe(25)
        ->and(SoftwareCatalog::javaForGameVersion('1.21.4'))->toBe(21)
        ->and(SoftwareCatalog::javaForGameVersion('1.20.4'))->toBe(17)
        ->and(SoftwareCatalog::javaForGameVersion('1.16.5'))->toBe(8)
        ->and(MinecraftInstaller::javaFromImage('ghcr.io/pterodactyl/yolks:java_21'))->toBe(21)
        ->and(MinecraftInstaller::javaFromImage('ghcr.io/pterodactyl/yolks:java_25'))->toBe(25)
        ->and(MinecraftInstaller::javaFromImage('alpine:latest'))->toBeNull();
});

test('jar checksum verification rejects a corrupted download', function (): void {
    Http::fake(['fill-data.papermc.io/*' => Http::response('not-the-real-jar')]);

    expect(fn () => installer()->verifyDownload(
        'https://fill-data.papermc.io/paper.jar',
        ['algo' => 'sha256', 'hash' => hash('sha256', 'the-real-jar')]
    ))->toThrow(HttpException::class, 'sha256 check');
});

test('modrinth search drops non-concrete game versions like latest', function (): void {
    // Regression: egg MINECRAFT_VERSION=latest sent versions:latest facet,
    // which matches nothing on Modrinth and emptied every catalog.
    Http::fake([
        'api.modrinth.com/*' => Http::response([
            'hits' => [['project_id' => 'a', 'title' => 'Chunky']],
            'total_hits' => 8,
            'offset' => 0,
            'limit' => 20,
        ]),
    ]);

    $result = (new ModrinthClient)->search('plugin', 'Chunky', ['paper', 'spigot', 'bukkit'], 'latest');

    expect($result['total_hits'])->toBe(8);
    Http::assertSent(function (Request $request): bool {
        $facets = json_decode((string) $request['facets'], true);

        return $facets === [['project_type:plugin'], ['categories:paper', 'categories:spigot', 'categories:bukkit']];
    });
});

test('modrinth versions drops non-concrete game versions', function (): void {
    Http::fake(['api.modrinth.com/*' => Http::response([])]);

    (new ModrinthClient)->versions('chunky', ['paper'], 'latest');

    Http::assertSent(fn (Request $request): bool => ! isset($request['game_versions']));
});

test('concrete game version filter keeps real versions only', function (): void {
    expect(ModrinthClient::concreteGameVersion('1.21.4'))->toBe('1.21.4')
        ->and(ModrinthClient::concreteGameVersion('26.3'))->toBe('26.3')
        ->and(ModrinthClient::concreteGameVersion('24w14a'))->toBe('24w14a')
        ->and(ModrinthClient::concreteGameVersion('latest'))->toBeNull()
        ->and(ModrinthClient::concreteGameVersion(''))->toBeNull()
        ->and(ModrinthClient::concreteGameVersion(null))->toBeNull();
});

test('failed install backup returns null instead of pretending', function (): void {
    $backups = Mockery::mock(InitiatesBackups::class);
    $backups->shouldReceive('initiate')->once()->andThrow(new \RuntimeException('backup limit reached'));

    expect(installer(['backups' => $backups])->backup(server(), 'paper 26.3 install'))->toBeNull();
});

test('software install swaps staged jar in and cleans staging and previous', function (): void {
    // Stateful fake Wings root: regression for staged-but-not-swapped jar.
    $files = ['server.jar' => 'old'];
    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once()->andReturnUsing(function ($s, $url, $dir, $params) use (&$files): void {
        $files[$params['filename']] = 'new';
    });
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturnUsing(function () use (&$files): array {
        return array_map(fn (string $name): array => ['name' => $name, 'file' => true], array_keys($files));
    });
    $rename = Mockery::mock(RenamesFiles::class);
    $rename->shouldReceive('rename')->andReturnUsing(function ($s, $root, array $moves) use (&$files): void {
        foreach ($moves as $move) {
            // Wings rename onto an existing file is unreliable: fail like live.
            if (isset($files[$move['to']])) {
                throw new RuntimeException('destination exists');
            }
            $files[$move['to']] = $files[$move['from']];
            unset($files[$move['from']]);
        }
    });
    $delete = Mockery::mock(DeletesFiles::class);
    $delete->shouldReceive('delete')->andReturnUsing(function ($s, $root, array $names) use (&$files): void {
        foreach ($names as $name) {
            unset($files[$name]);
        }
    });
    $write = Mockery::mock(WritesFileContents::class);
    $write->shouldReceive('write')->once(); // .hostimet-software.json record

    $variables = Mockery::mock(UpdatesServerVariable::class);
    $variables->shouldReceive('update')->zeroOrMoreTimes();
    $installer = installer(['pull' => $pull, 'list' => $list, 'rename' => $rename, 'delete' => $delete, 'write' => $write, 'variables' => $variables]);
    $result = (new CatalogInstaller(new ModrinthClient, $installer, Mockery::mock(ModrinthInstallTracker::class)->shouldIgnoreMissing()))->installSoftware(
        server(),
        'paper',
        '26.3',
        ['url' => 'https://example.test/paper.jar', 'build' => '273', 'checksum' => null, 'game_version' => '26.3', 'proxy' => false],
        'server.jar',
        false,
    );

    expect($result['jar'])->toBe('server.jar')
        ->and($files)->toBe(['server.jar' => 'new']);
});

test('software install restores old jar and removes staging when swap fails', function (): void {
    $files = ['server.jar' => 'old'];
    $pull = Mockery::mock(PullsFiles::class);
    $pull->shouldReceive('pull')->once()->andReturnUsing(function ($s, $url, $dir, $params) use (&$files): void {
        $files[$params['filename']] = 'new';
    });
    $list = Mockery::mock(ListsDirectories::class);
    $list->shouldReceive('list')->andReturnUsing(function () use (&$files): array {
        return array_map(fn (string $name): array => ['name' => $name, 'file' => true], array_keys($files));
    });
    $rename = Mockery::mock(RenamesFiles::class);
    $rename->shouldReceive('rename')->andReturnUsing(function ($s, $root, array $moves) use (&$files): void {
        foreach ($moves as $move) {
            if ($move['from'] === '.hostimet-server.jar') {
                throw new RuntimeException('wings rename refused');
            }
            $files[$move['to']] = $files[$move['from']];
            unset($files[$move['from']]);
        }
    });
    $delete = Mockery::mock(DeletesFiles::class);
    $delete->shouldReceive('delete')->andReturnUsing(function ($s, $root, array $names) use (&$files): void {
        foreach ($names as $name) {
            unset($files[$name]);
        }
    });

    $installer = installer(['pull' => $pull, 'list' => $list, 'rename' => $rename, 'delete' => $delete]);

    expect(fn () => (new CatalogInstaller(new ModrinthClient, $installer, Mockery::mock(ModrinthInstallTracker::class)->shouldIgnoreMissing()))->installSoftware(
        server(),
        'paper',
        '26.3',
        ['url' => 'https://example.test/paper.jar', 'build' => '273', 'checksum' => null, 'game_version' => '26.3', 'proxy' => false],
        'server.jar',
        false,
    ))->toThrow(HttpException::class, 'Jar swap failed');

    expect($files)->toBe(['server.jar' => 'old']);
});
