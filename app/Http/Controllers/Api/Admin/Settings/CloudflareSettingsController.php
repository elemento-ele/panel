<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Controllers\Api\Admin\Settings;

use Illuminate\Http\JsonResponse;
use Knuckles\Scribe\Attributes\BodyParam;
use Knuckles\Scribe\Attributes\Endpoint;
use Knuckles\Scribe\Attributes\Group;
use Knuckles\Scribe\Attributes\Response as ScribeResponse;
use Knuckles\Scribe\Attributes\Subgroup;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Http\Controllers\Api\Admin\AdminApiController;
use Pterodactyl\Http\Requests\Api\Admin\Settings\GetCloudflareSettingsRequest;
use Pterodactyl\Http\Requests\Api\Admin\Settings\TestCloudflareSettingsRequest;
use Pterodactyl\Http\Requests\Api\Admin\Settings\UpdateCloudflareSettingsRequest;
use Pterodactyl\Services\Minecraft\CloudflareSettings;

/**
 * Admin Cloudflare DNS (subdomains) settings. The API token is write-only:
 * stored encrypted, never returned — responses only say whether one is set.
 */
#[Group('Admin API', 'Root administrator endpoints for managing panel configuration and resources.')]
#[Subgroup('Settings', 'View and update global panel settings.')]
class CloudflareSettingsController extends AdminApiController
{
    private const array STATUS_EXAMPLE = [
        'enabled' => true,
        'configured' => true,
        'token_configured' => true,
        'zone_id' => '023e105f4ecef8ad9ca31a8372d0c353',
        'zone_name' => 'example.com',
        'game_target' => 'node.example.com',
        'source' => 'database',
        'warnings' => ['Game target is proxied by Cloudflare.'],
    ];

    public function __construct(private CloudflareSettings $settings) {}

    #[Endpoint('Get Cloudflare subdomain settings', 'Returns masked Cloudflare DNS settings for subdomains. The API token is never returned.')]
    #[ScribeResponse(self::STATUS_EXAMPLE, description: 'Cloudflare settings returned.')]
    public function index(GetCloudflareSettingsRequest $request): JsonResponse
    {
        return new JsonResponse($this->settings->publicStatus());
    }

    #[Endpoint('Update Cloudflare subdomain settings', 'Saves Cloudflare DNS settings. A blank token keeps the stored one; the token is stored encrypted and never returned.')]
    #[BodyParam('enabled', 'boolean', 'Whether subdomains are enabled.', required: false, example: true)]
    #[BodyParam('api_token', 'string', 'Cloudflare API token with DNS edit permission for the zone. Write-only.', required: false, example: 'cfut_example_token_value')]
    #[BodyParam('clear_token', 'boolean', 'Remove the stored token.', required: false, example: false)]
    #[BodyParam('zone_id', 'string', 'Cloudflare zone ID.', required: false, example: '023e105f4ecef8ad9ca31a8372d0c353')]
    #[BodyParam('zone_name', 'string', 'Zone name subdomains are created under.', required: false, example: 'example.com')]
    #[BodyParam('game_target', 'string', 'DNS-only hostname or public IP subdomains point at instead of the allocation.', required: false, example: 'node.example.com')]
    #[ScribeResponse(self::STATUS_EXAMPLE, description: 'Cloudflare settings updated.')]
    public function update(UpdateCloudflareSettingsRequest $request): JsonResponse
    {
        $status = $this->settings->update($request->validated());

        // Audit what changed without ever logging the token itself.
        Activity::event('admin:cloudflare-settings.update')
            ->property([
                'enabled' => $status['enabled'],
                'zone_name' => $status['zone_name'],
                'game_target' => $status['game_target'],
                'token_changed' => $request->filled('api_token') || $request->boolean('clear_token'),
            ])
            ->log();

        return new JsonResponse($status);
    }

    #[Endpoint('Test Cloudflare subdomain settings', 'Verifies the stored token can read the zone and warns if the game target is proxied.')]
    #[ScribeResponse(['ok' => true, 'zone_name' => 'example.com', 'zone_status' => 'active', 'warnings' => ['Game target is proxied by Cloudflare.']], description: 'Cloudflare connection verified.')]
    public function test(TestCloudflareSettingsRequest $request): JsonResponse
    {
        $result = $this->settings->testConnection();

        Activity::event('admin:cloudflare-settings.test')
            ->property(['zone_name' => $result['zone_name'], 'warnings' => count($result['warnings'])])
            ->log();

        return new JsonResponse($result);
    }
}
