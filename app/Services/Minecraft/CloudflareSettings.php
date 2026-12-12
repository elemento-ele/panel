<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Pterodactyl\Models\CloudflareDnsSetting;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Admin-managed Cloudflare DNS configuration for subdomains.
 *
 * Values saved in the admin UI (database) win; the panel environment
 * (config/minecraft.php) is only a fallback for panels configured before
 * the UI existed. The API token is stored encrypted with Laravel Crypt
 * (APP_KEY) and is never returned to any frontend — status only reports
 * whether a token is configured.
 */
class CloudflareSettings
{
    /**
     * Effective configuration, token included. Server-side use only.
     *
     * @return array{enabled: bool, api_token: string|null, zone_id: string|null, zone_name: string|null, game_target: string|null, source: 'database'|'environment'|'none'}
     */
    public function effective(): array
    {
        $row = $this->row();
        $env = [
            'api_token' => $this->clean(config('minecraft.cloudflare.api_token')),
            'zone_id' => $this->clean(config('minecraft.cloudflare.zone_id')),
            'zone_name' => $this->clean(config('minecraft.cloudflare.zone_name')),
            'game_target' => $this->clean(config('minecraft.cloudflare.game_target')),
        ];

        if ($row === null) {
            $configured = $env['api_token'] !== null && $env['zone_id'] !== null && $env['zone_name'] !== null;

            return [
                'enabled' => $configured,
                ...$env,
                'source' => $configured || $env['api_token'] !== null ? 'environment' : 'none',
            ];
        }

        return [
            // An explicit admin toggle wins over the environment: turning
            // subdomains off in the UI disables them even if env values exist.
            'enabled' => (bool) $row->enabled,
            'api_token' => $this->decrypt($row->api_token_encrypted) ?? $env['api_token'],
            'zone_id' => $this->clean($row->zone_id) ?? $env['zone_id'],
            'zone_name' => $this->clean($row->zone_name) ?? $env['zone_name'],
            'game_target' => $this->clean($row->game_target) ?? $env['game_target'],
            'source' => 'database',
        ];
    }

    public function configured(): bool
    {
        $config = $this->effective();

        return $config['enabled']
            && $config['api_token'] !== null
            && $config['zone_id'] !== null
            && $config['zone_name'] !== null;
    }

    /**
     * Masked status safe to send to the admin frontend. Never contains
     * the token (not even a suffix).
     *
     * @return array{enabled: bool, configured: bool, token_configured: bool, zone_id: string|null, zone_name: string|null, game_target: string|null, source: string, warnings: list<string>}
     */
    public function publicStatus(): array
    {
        $config = $this->effective();

        return [
            'enabled' => $config['enabled'],
            'configured' => $this->configured(),
            'token_configured' => $config['api_token'] !== null,
            'zone_id' => $config['zone_id'],
            'zone_name' => $config['zone_name'],
            'game_target' => $config['game_target'],
            'source' => $config['source'],
            'warnings' => $this->targetWarnings($config['game_target'], $config['zone_name']),
        ];
    }

    /**
     * Save admin settings. A blank/absent token keeps the stored one;
     * clear_token removes it. Returns the masked status.
     *
     * @param  array<string, mixed>  $input  validated admin input (enabled, api_token, clear_token, zone_id, zone_name, game_target)
     * @return array<string, mixed>
     */
    public function update(array $input): array
    {
        $row = CloudflareDnsSetting::query()->first() ?? new CloudflareDnsSetting;

        if (array_key_exists('enabled', $input)) {
            $row->enabled = (bool) $input['enabled'];
        }
        foreach (['zone_id', 'zone_name', 'game_target'] as $field) {
            if (array_key_exists($field, $input)) {
                $value = $this->clean($input[$field]);
                $row->{$field} = $field === 'zone_id' ? $value : ($value === null ? null : mb_strtolower(rtrim($value, '.')));
            }
        }
        if (! empty($input['clear_token'])) {
            $row->api_token_encrypted = null;
        } elseif (($token = $this->clean($input['api_token'] ?? null)) !== null) {
            $row->api_token_encrypted = Crypt::encryptString($token);
        }

        $row->save();

        return $this->publicStatus();
    }

    /**
     * Real Cloudflare check: verify the token can read the zone, that the
     * zone name matches, and whether the game target record (when it lives
     * in this zone) is proxied — a proxied/tunnel hostname cannot carry
     * Minecraft traffic, and that must be said out loud, not hidden.
     *
     * @return array{ok: bool, zone_name: string|null, zone_status: string|null, warnings: list<string>}
     */
    public function testConnection(): array
    {
        $config = $this->effective();
        throw_if($config['api_token'] === null || $config['zone_id'] === null, HttpException::class, 422, 'Add a Cloudflare API token and zone ID first, then test the connection.');

        $zone = $this->cloudflareGet($config, '/zones/'.rawurlencode((string) $config['zone_id']));
        $zoneName = is_string($zone['name'] ?? null) ? $zone['name'] : null;
        $warnings = $this->targetWarnings($config['game_target'], $config['zone_name']);

        if ($config['zone_name'] !== null && $zoneName !== null && mb_strtolower($config['zone_name']) !== mb_strtolower($zoneName)) {
            $warnings[] = 'Zone name mismatch: Cloudflare says this zone is '.$zoneName.', but the panel is set to '.$config['zone_name'].'. Subdomains would be created under the wrong name.';
        }

        $target = $config['game_target'];
        if ($target !== null && $zoneName !== null && $this->isHostname($target) && str_ends_with(mb_strtolower($target), '.'.mb_strtolower($zoneName))) {
            $records = $this->cloudflareGet($config, '/zones/'.rawurlencode((string) $config['zone_id']).'/dns_records', ['name' => mb_strtolower($target)]);
            foreach ($records as $record) {
                if (is_array($record) && ($record['proxied'] ?? false) === true) {
                    $warnings[] = 'Game target '.$target.' is proxied (orange cloud) in Cloudflare. Minecraft traffic cannot go through the Cloudflare proxy or a tunnel hostname — set that record to DNS only and point it at the game server directly.';
                    break;
                }
            }
        }

        return [
            'ok' => true,
            'zone_name' => $zoneName,
            'zone_status' => is_string($zone['status'] ?? null) ? $zone['status'] : null,
            'warnings' => array_values(array_unique($warnings)),
        ];
    }

    /**
     * Honest limits about the game target that can be stated without (or
     * before) a live Cloudflare check.
     *
     * @return list<string>
     */
    public function targetWarnings(?string $target, ?string $zoneName): array
    {
        if ($target === null) {
            return ['No game target override is set, so subdomains point at each server\'s primary allocation. If that allocation is a tunnel or proxied hostname, Minecraft connections will not reach the server.'];
        }
        if (! $this->isHostname($target)) {
            return [];
        }
        if ($zoneName === null || ! str_ends_with(mb_strtolower($target), '.'.mb_strtolower($zoneName))) {
            return ['Game target '.$target.' is outside the configured zone, so the panel cannot verify whether it is proxied. It must be DNS only (not proxied, not a Cloudflare Tunnel hostname) or Minecraft traffic will not reach the server.'];
        }

        return ['Game target '.$target.' must be DNS only in Cloudflare (grey cloud). Use Test connection to check its proxy status.'];
    }

    public function isHostname(string $value): bool
    {
        return filter_var($value, FILTER_VALIDATE_IP) === false
            && preg_match('/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i', $value) === 1;
    }

    private function row(): ?CloudflareDnsSetting
    {
        try {
            return CloudflareDnsSetting::query()->first();
        } catch (Throwable $exception) {
            // Pre-migration panels (and unit tests without a database) must
            // keep the environment fallback instead of crashing.
            Log::debug('Cloudflare DNS settings table unavailable, using environment fallback', ['error' => $exception->getMessage()]);

            return null;
        }
    }

    private function decrypt(?string $ciphertext): ?string
    {
        if ($ciphertext === null || $ciphertext === '') {
            return null;
        }
        try {
            $plain = Crypt::decryptString($ciphertext);
        } catch (DecryptException) {
            Log::warning('Stored Cloudflare API token could not be decrypted (APP_KEY changed?). An admin must enter it again.');

            return null;
        }

        return $plain === '' ? null : $plain;
    }

    private function clean(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $value = trim($value);

        return $value === '' ? null : $value;
    }

    /**
     * @param  array{api_token: string|null}  $config
     * @param  array<string, string>  $query
     * @return array<mixed>
     */
    private function cloudflareGet(array $config, string $path, array $query = []): array
    {
        try {
            $response = Http::acceptJson()
                ->withToken((string) $config['api_token'])
                ->connectTimeout(5)->timeout(20)
                ->get('https://api.cloudflare.com/client/v4'.$path, $query);
        } catch (ConnectionException $exception) {
            throw new HttpException(502, 'Could not reach Cloudflare. Please try again.', $exception);
        }

        $data = $response->json();
        if (! $response->successful() || ! is_array($data) || ($data['success'] ?? false) !== true) {
            $error = is_array($data) && is_array($data['errors'] ?? null) && is_array($data['errors'][0] ?? null)
                ? ($data['errors'][0]['message'] ?? null)
                : null;
            $message = is_string($error) ? $error : 'Cloudflare rejected the request.';
            throw new HttpException(502, 'Cloudflare test failed: '.$message);
        }

        $result = $data['result'] ?? [];

        return is_array($result) ? $result : [];
    }
}
