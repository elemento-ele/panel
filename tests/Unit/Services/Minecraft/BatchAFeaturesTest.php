<?php

declare(strict_types=1);

namespace Pterodactyl\Tests\Pest\Unit\Services\Minecraft\BatchAFeaturesTest;

use Illuminate\Http\Client\Request;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Mockery;
use Pterodactyl\Http\Requests\Api\Admin\Settings\UpdateCloudflareSettingsRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftIconWriteRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftJavaRequest;
use Pterodactyl\Models\Allocation;
use Pterodactyl\Models\CloudflareDnsSetting;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;
use Pterodactyl\Services\Minecraft\CloudflareSettings;
use Pterodactyl\Services\Minecraft\JavaImages;
use Pterodactyl\Services\Minecraft\ServerIcon;
use Pterodactyl\Services\Minecraft\ServerProperties;
use Pterodactyl\Services\Minecraft\SubdomainService;
use Pterodactyl\Tests\TestCase;
use Symfony\Component\HttpKernel\Exception\HttpException;

uses(TestCase::class);

/** Point the app at a fresh in-memory SQLite DB with the settings table. */
function useSettingsDatabase(): void
{
    config()->set('database.default', 'sqlite');
    config()->set('database.connections.sqlite.database', ':memory:');
    DB::purge('sqlite');
    DB::reconnect('sqlite');

    $migration = require database_path('migrations/2026_12_12_000001_create_cloudflare_dns_settings_table.php');
    $migration->up();
}

function pngBytes(int $width, int $height): string
{
    $ihdr = pack('NNCCCCC', $width, $height, 8, 6, 0, 0, 0);
    $chunk = fn (string $type, string $data): string => pack('N', mb_strlen($data, '8bit')).$type.$data.pack('N', crc32($type.$data));

    return "\x89PNG\r\n\x1a\n".$chunk('IHDR', $ihdr).$chunk('IEND', '');
}

test('cloudflare settings migration is reversible', function (): void {
    useSettingsDatabase();
    expect(Schema::hasTable('cloudflare_dns_settings'))->toBeTrue();

    $migration = require database_path('migrations/2026_12_12_000001_create_cloudflare_dns_settings_table.php');
    $migration->down();
    expect(Schema::hasTable('cloudflare_dns_settings'))->toBeFalse();

    $migration->up();
    expect(Schema::hasTable('cloudflare_dns_settings'))->toBeTrue();
});

test('cloudflare token is stored encrypted and never returned', function (): void {
    useSettingsDatabase();
    config()->set('minecraft.cloudflare', ['api_token' => null, 'zone_id' => null, 'zone_name' => null, 'game_target' => null]);

    $settings = new CloudflareSettings;
    $status = $settings->update([
        'enabled' => true,
        'api_token' => 'cfut_secret_token_value_123',
        'zone_id' => 'zone123',
        'zone_name' => 'Example.COM',
        'game_target' => 'node.example.com',
    ]);

    $raw = CloudflareDnsSetting::query()->first()?->api_token_encrypted;
    expect($raw)->not->toBeNull()
        ->and($raw)->not->toContain('cfut_secret_token_value_123')
        ->and($status['token_configured'])->toBeTrue()
        ->and($status['configured'])->toBeTrue()
        ->and($status['zone_name'])->toBe('example.com')
        ->and(json_encode($status))->not->toContain('cfut_secret')
        ->and($settings->effective()['api_token'])->toBe('cfut_secret_token_value_123');

    // Blank token keeps the stored one; clear_token removes it.
    $settings->update(['api_token' => '']);
    expect($settings->effective()['api_token'])->toBe('cfut_secret_token_value_123');
    $settings->update(['clear_token' => true]);
    expect($settings->publicStatus()['token_configured'])->toBeFalse()
        ->and($settings->configured())->toBeFalse();
});

test('database cloudflare settings win over environment and toggle disables', function (): void {
    useSettingsDatabase();
    config()->set('minecraft.cloudflare', [
        'api_token' => 'env-token-value', 'zone_id' => 'envzone', 'zone_name' => 'env.example', 'game_target' => null,
    ]);

    $settings = new CloudflareSettings;
    // No row yet: environment fallback keeps old panels working.
    expect($settings->configured())->toBeTrue()
        ->and($settings->effective()['source'])->toBe('environment');

    $settings->update(['enabled' => true, 'zone_id' => 'dbzone', 'zone_name' => 'db.example']);
    expect($settings->effective()['zone_name'])->toBe('db.example')
        ->and($settings->effective()['api_token'])->toBe('env-token-value'); // per-field fallback

    $settings->update(['enabled' => false]);
    expect($settings->configured())->toBeFalse();
});

test('cloudflare test connection verifies zone and warns about proxied target', function (): void {
    useSettingsDatabase();
    config()->set('minecraft.cloudflare', ['api_token' => null, 'zone_id' => null, 'zone_name' => null, 'game_target' => null]);
    Http::fake([
        'api.cloudflare.com/client/v4/zones/zone123/dns_records*' => Http::response([
            'success' => true,
            'result' => [['name' => 'node.example.com', 'type' => 'CNAME', 'proxied' => true]],
        ]),
        'api.cloudflare.com/client/v4/zones/zone123' => Http::response([
            'success' => true,
            'result' => ['name' => 'example.com', 'status' => 'active'],
        ]),
    ]);

    $settings = new CloudflareSettings;
    $settings->update([
        'enabled' => true, 'api_token' => 'cfut_secret_token_value_123',
        'zone_id' => 'zone123', 'zone_name' => 'example.com', 'game_target' => 'node.example.com',
    ]);

    $result = $settings->testConnection();

    expect($result['ok'])->toBeTrue()
        ->and($result['zone_status'])->toBe('active')
        ->and(collect($result['warnings'])->contains(fn (string $w): bool => str_contains($w, 'proxied')))->toBeTrue();

    Http::assertSent(fn (Request $request): bool => $request->header('Authorization')[0] === 'Bearer cfut_secret_token_value_123');
});

test('cloudflare test connection fails honestly without token or on rejection', function (): void {
    useSettingsDatabase();
    config()->set('minecraft.cloudflare', ['api_token' => null, 'zone_id' => null, 'zone_name' => null, 'game_target' => null]);

    expect(fn () => (new CloudflareSettings)->testConnection())
        ->toThrow(HttpException::class, 'Add a Cloudflare API token');

    Http::fake(['api.cloudflare.com/*' => Http::response([
        'success' => false, 'errors' => [['message' => 'Invalid access token']],
    ], 403)]);
    $settings = new CloudflareSettings;
    $settings->update(['enabled' => true, 'api_token' => 'cfut_bad_token_value_12345', 'zone_id' => 'zone123', 'zone_name' => 'example.com']);

    expect(fn () => $settings->testConnection())->toThrow(HttpException::class, 'Invalid access token');
});

test('subdomain create uses database game target override', function (): void {
    useSettingsDatabase();
    config()->set('minecraft.cloudflare', ['api_token' => null, 'zone_id' => null, 'zone_name' => null, 'game_target' => null]);
    Http::fake(['api.cloudflare.com/*' => Http::response(['success' => true, 'result' => []])]);

    (new CloudflareSettings)->update([
        'enabled' => true, 'api_token' => 'cfut_secret_token_value_123',
        'zone_id' => 'zone123', 'zone_name' => 'example.com', 'game_target' => 'node.flarelax.qzz.io',
    ]);

    $server = Server::factory()->make(['owner_id' => 1, 'node_id' => 1, 'egg_id' => 1, 'allocation_id' => 1]);
    $allocation = new Allocation;
    $allocation->forceFill(['ip' => '0.0.0.0', 'ip_alias' => null, 'port' => 25566, 'is_default' => true]);
    $server->setRelation('allocations', collect([$allocation]));

    $result = (new SubdomainService)->create($server, 'play');

    expect($result)->toMatchArray(['name' => 'play.example.com', 'ip' => 'node.flarelax.qzz.io', 'port' => 25566, 'type' => 'CNAME']);
    $bodies = collect(Http::recorded())->map(fn (array $pair): array => $pair[0]->data())->all();
    expect($bodies[0])->toMatchArray(['type' => 'CNAME', 'content' => 'node.flarelax.qzz.io', 'proxied' => false]);
});

test('admin cloudflare settings require admin settings permission', function (): void {
    $request = new UpdateCloudflareSettingsRequest;
    $denied = Mockery::mock(User::class);
    $denied->shouldReceive('can')->andReturnFalse();
    $request->setUserResolver(fn () => $denied);
    expect($request->authorize())->toBeFalse();

    $allowed = Mockery::mock(User::class);
    $allowed->shouldReceive('can')->with(['admin:settings.update'])->andReturnTrue();
    $request->setUserResolver(fn () => $allowed);
    expect($request->authorize())->toBeTrue();
});

test('java switcher only allows standard yolks and warns on mismatch', function (): void {
    expect(JavaImages::imageFor(8))->toBe('ghcr.io/pterodactyl/yolks:java_8')
        ->and(JavaImages::imageFor(25))->toBe('ghcr.io/pterodactyl/yolks:java_25')
        ->and(fn () => JavaImages::imageFor(11))->toThrow(HttpException::class, 'Java 8, 17, 21 or 25')
        ->and(JavaImages::warningFor(8, '1.21.4'))->toContain('needs Java 21')
        ->and(JavaImages::warningFor(21, '1.21.4'))->toBeNull()
        ->and(JavaImages::warningFor(21, '1.12.2'))->toContain('Java 8 is the safe choice');

    $request = new MinecraftJavaRequest;
    expect($request->permission())->toBe('startup.docker-image')
        ->and($request->rules()['java'])->not->toBeEmpty();
});

test('server icon validation requires an exact 64x64 png', function (): void {
    expect(ServerIcon::isValid(pngBytes(64, 64)))->toBeTrue()
        ->and(ServerIcon::isValid(pngBytes(32, 32)))->toBeFalse()
        ->and(ServerIcon::isValid('not a png at all'))->toBeFalse()
        ->and(ServerIcon::isValid(''))->toBeFalse()
        ->and(fn () => ServerIcon::assertValid(pngBytes(128, 64)))
        ->toThrow(HttpException::class, 'exactly 64x64');
});

test('icon write requires file create and update permissions', function (): void {
    $server = Server::factory()->make(['owner_id' => 1, 'node_id' => 1, 'egg_id' => 1, 'allocation_id' => 1]);
    $server->exists = true;
    $route = new Route(['POST'], '/servers/{server}/icon', []);
    $request = MinecraftIconWriteRequest::create('/servers/1/icon', 'POST');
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
});

test('motd read and write preserve other properties lines', function (): void {
    $content = "#Minecraft server properties\nserver-port=25565\nmotd=\\u00A7aOld line\\nsecond\nmax-players=20\n";

    expect(ServerProperties::get($content, 'motd'))->toBe("§aOld line\nsecond");

    $updated = ServerProperties::set($content, 'motd', "§cNew\nMOTD");
    expect($updated)->toContain("server-port=25565\n")
        ->and($updated)->toContain("max-players=20\n")
        ->and($updated)->toContain('motd=\\u00A7cNew\\nMOTD')
        ->and(ServerProperties::get($updated, 'motd'))->toBe("§cNew\nMOTD");

    $appended = ServerProperties::set("server-port=25565\n", 'motd', 'Hello');
    expect($appended)->toBe("server-port=25565\nmotd=Hello\n");
});
