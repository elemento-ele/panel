<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Pterodactyl\Models\Server;
use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * Real subdomains via the Cloudflare DNS API. Inert until an admin sets
 * CLOUDFLARE_DNS_API_TOKEN + CLOUDFLARE_ZONE_ID + CLOUDFLARE_ZONE_NAME in the
 * panel environment; the UI shows an honest disabled state until then.
 */
class SubdomainService
{
    public function configured(): bool
    {
        return filled(config('minecraft.cloudflare.api_token'))
            && filled(config('minecraft.cloudflare.zone_id'))
            && filled(config('minecraft.cloudflare.zone_name'));
    }

    public function zoneName(): ?string
    {
        $zone = config('minecraft.cloudflare.zone_name');

        return is_string($zone) && $zone !== '' ? $zone : null;
    }

    /**
     * DNS records in the zone that point at this server's allocations.
     *
     * @return list<array{id: string, type: string, name: string, content: string}>
     */
    public function list(Server $server): array
    {
        if (! $this->configured()) {
            return [];
        }

        $ips = $this->allocationIps($server);
        $records = [];
        foreach (['A', 'SRV'] as $type) {
            foreach ($this->cloudflare('GET', '/dns_records', ['type' => $type, 'per_page' => 100]) as $record) {
                if (! is_array($record)) {
                    continue;
                }
                $content = (string) ($record['content'] ?? '');
                $target = (string) ($record['data']['target'] ?? '');
                if (in_array($content, $ips, true) || str_ends_with($target, '.'.$this->zoneName())) {
                    $records[] = [
                        'id' => (string) ($record['id'] ?? ''),
                        'type' => (string) ($record['type'] ?? $type),
                        'name' => (string) ($record['name'] ?? ''),
                        'content' => $type === 'SRV' ? $target : $content,
                    ];
                }
            }
        }

        return $records;
    }

    /**
     * Create <label>.<zone> A + SRV records pointing at the primary allocation.
     *
     * @return array{name: string, ip: string, port: int}
     */
    public function create(Server $server, string $label): array
    {
        throw_unless($this->configured(), HttpException::class, 409, 'Subdomains are not enabled on this panel yet. An admin must configure Cloudflare DNS first.');
        throw_unless(preg_match('/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/', $label) === 1, HttpException::class, 422, 'Use only lowercase letters, numbers and dashes.');

        $allocation = $server->allocations->firstWhere('is_default', true) ?? $server->allocations->first();
        throw_if($allocation === null, HttpException::class, 422, 'This server has no allocation to point a subdomain at.');

        $fqdn = $label.'.'.$this->zoneName();
        $ip = (string) ($allocation->ip_alias ?: $allocation->ip);
        $port = (int) $allocation->port;

        $this->cloudflare('POST', '/dns_records', [], [
            'type' => 'A', 'name' => $fqdn, 'content' => $ip, 'ttl' => 300, 'proxied' => false,
        ]);
        $this->cloudflare('POST', '/dns_records', [], [
            'type' => 'SRV',
            'name' => '_minecraft._tcp.'.$fqdn,
            'data' => ['priority' => 0, 'weight' => 5, 'port' => $port, 'target' => $fqdn],
            'ttl' => 300,
        ]);

        return ['name' => $fqdn, 'ip' => $ip, 'port' => $port];
    }

    public function delete(string $recordId): void
    {
        throw_unless($this->configured(), HttpException::class, 409, 'Subdomains are not enabled on this panel yet.');
        $this->cloudflare('DELETE', '/dns_records/'.rawurlencode($recordId));
    }

    /** @return list<string> */
    private function allocationIps(Server $server): array
    {
        $ips = [];
        foreach ($server->allocations as $allocation) {
            $ips[] = (string) $allocation->ip;
            if ($allocation->ip_alias) {
                $ips[] = (string) $allocation->ip_alias;
            }
        }

        return array_values(array_unique($ips));
    }

    /**
     * @param  array<string, mixed>  $query
     * @param  array<string, mixed>  $body
     * @return array<mixed>
     */
    private function cloudflare(string $method, string $path, array $query = [], array $body = []): array
    {
        $url = 'https://api.cloudflare.com/client/v4/zones/'.config('minecraft.cloudflare.zone_id').$path;

        try {
            $request = Http::acceptJson()
                ->withToken((string) config('minecraft.cloudflare.api_token'))
                ->connectTimeout(5)->timeout(20);
            $response = $method === 'GET'
                ? $request->get($url, $query)
                : $request->send($method, $url, ['json' => $body]);
        } catch (ConnectionException $exception) {
            throw new HttpException(502, 'Could not reach Cloudflare. Please try again.', $exception);
        }

        $data = $response->json();
        if (! $response->successful() || ! is_array($data) || ($data['success'] ?? false) !== true) {
            $message = is_array($data) && is_array($data['errors'] ?? null) && is_array($data['errors'][0] ?? null)
                ? (string) ($data['errors'][0]['message'] ?? 'Cloudflare rejected the DNS change.')
                : 'Cloudflare rejected the DNS change.';
            throw new HttpException(502, $message);
        }

        $result = $data['result'] ?? [];

        return is_array($result) ? array_values($result) : [];
    }
}
