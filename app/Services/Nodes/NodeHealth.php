<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Nodes;

use Illuminate\Support\Arr;
use Pterodactyl\Facades\Daemon;
use Pterodactyl\Models\Node;
use Pterodactyl\Services\Helpers\SoftwareVersionService;
use Throwable;

/**
 * Real per-node health for the admin area (Hostimet batch E).
 *
 * Live facts come from the Wings `/api/system` endpoint (v2 shape, with the
 * flat v1 shape accepted as a fallback). Wings does not report live host
 * memory/disk usage there, so the memory/disk percentages are the panel's
 * allocated amounts against the node's configured capacity — labelled as
 * allocated, never presented as live usage. A node Wings cannot be reached
 * on is reported unreachable with the connection error, not hidden.
 */
class NodeHealth
{
    public const float DISK_ALERT_PERCENT = 85.0;

    public const float MEMORY_ALERT_PERCENT = 90.0;

    public function __construct(private SoftwareVersionService $versions) {}

    /**
     * @return array{latest_daemon_version: string|null, nodes: list<array<string, mixed>>}
     */
    public function collect(): array
    {
        $latest = $this->latestDaemonVersion();

        $nodes = array_values(Node::query()
            ->withCount(['servers', 'allocations'])
            ->orderBy('name')
            ->get()
            ->map(fn (Node $node): array => $this->nodeHealth($node, $latest))
            ->all());

        return ['latest_daemon_version' => $latest, 'nodes' => $nodes];
    }

    /**
     * Normalize the Wings system payload. v2 nests host facts under
     * `system`; v1 reported them flat. Missing facts stay null.
     *
     * @param  array<mixed>  $info
     * @return array{version: string|null, os: string|null, architecture: string|null, kernel_version: string|null, cpu_threads: int|null, memory_bytes: int|null}
     */
    public function parseSystemInformation(array $info): array
    {
        $system = is_array($info['system'] ?? null) ? $info['system'] : $info;

        return [
            'version' => $this->stringOrNull($info['version'] ?? null),
            'os' => $this->stringOrNull(Arr::get($system, 'os')),
            'architecture' => $this->stringOrNull(Arr::get($system, 'architecture')),
            'kernel_version' => $this->stringOrNull(Arr::get($system, 'kernel_version')),
            'cpu_threads' => $this->intOrNull(Arr::get($system, 'cpu_threads') ?? Arr::get($system, 'cpu_count')),
            'memory_bytes' => $this->intOrNull(Arr::get($system, 'memory_bytes')),
        ];
    }

    /** The latest Wings release the panel knows about, or null when unknown. */
    private function latestDaemonVersion(): ?string
    {
        try {
            $version = $this->versions->getDaemon();
        } catch (Throwable) {
            return null;
        }

        return $version === '' || $version === 'error' ? null : $version;
    }

    /** @return array<string, mixed> */
    private function nodeHealth(Node $node, ?string $latestDaemon): array
    {
        $utilization = $node->utilization();
        $allocationsUsed = $node->allocations()->whereNotNull('server_id')->count();
        $allocationsTotal = (int) $node->allocations_count;

        $system = null;
        $error = null;
        try {
            $system = $this->parseSystemInformation(Daemon::node($node)->systemInformation(2));
        } catch (Throwable $exception) {
            $error = $exception->getMessage();
        }

        $alerts = $this->alerts($node, $system, $error, $utilization, $allocationsUsed, $allocationsTotal, $latestDaemon);

        return [
            'id' => $node->id,
            'name' => $node->name,
            'fqdn' => $node->fqdn,
            'maintenance_mode' => (bool) $node->maintenance_mode,
            'reachable' => $system !== null,
            'error' => $error,
            'daemon_version' => $system['version'] ?? null,
            'os' => $system['os'] ?? null,
            'architecture' => $system['architecture'] ?? null,
            'kernel_version' => $system['kernel_version'] ?? null,
            'cpu_threads' => $system['cpu_threads'] ?? null,
            'memory_bytes' => $system['memory_bytes'] ?? null,
            'servers_count' => (int) $node->servers_count,
            'allocations_total' => $allocationsTotal,
            'allocations_used' => $allocationsUsed,
            // Allocated (panel) amounts against configured capacity, in MiB.
            'memory_allocated_percent' => round((float) $utilization['memory']['percent'], 1),
            'disk_allocated_percent' => round((float) $utilization['disk']['percent'], 1),
            'memory_capacity_mib' => $node->memory,
            'disk_capacity_mib' => $node->disk,
            'alerts' => $alerts,
        ];
    }

    /**
     * @param  array<string, mixed>|null  $system
     * @param  array<string, array{value: string, max: string, percent: float|int, css: string}>  $utilization
     * @return list<array{level: string, message: string}>
     */
    private function alerts(
        Node $node,
        ?array $system,
        ?string $error,
        array $utilization,
        int $allocationsUsed,
        int $allocationsTotal,
        ?string $latestDaemon,
    ): array {
        $alerts = [];

        if ($system === null) {
            $alerts[] = ['level' => 'critical', 'message' => 'Wings is unreachable'.($error ? ': '.$error : '.')];
        }
        if ($node->maintenance_mode) {
            $alerts[] = ['level' => 'warning', 'message' => 'Node is in maintenance mode; new servers will not deploy here.'];
        }

        $diskPercent = (float) $utilization['disk']['percent'];
        if ($diskPercent > self::DISK_ALERT_PERCENT) {
            $alerts[] = ['level' => 'warning', 'message' => 'Allocated disk is at '.round($diskPercent, 1).'% of capacity (over '.self::DISK_ALERT_PERCENT.'%).'];
        }
        $memoryPercent = (float) $utilization['memory']['percent'];
        if ($memoryPercent > self::MEMORY_ALERT_PERCENT) {
            $alerts[] = ['level' => 'warning', 'message' => 'Allocated memory is at '.round($memoryPercent, 1).'% of capacity (over '.self::MEMORY_ALERT_PERCENT.'%).'];
        }
        if ($allocationsTotal > 0 && $allocationsUsed >= $allocationsTotal) {
            $alerts[] = ['level' => 'warning', 'message' => 'All '.$allocationsTotal.' allocations are in use.'];
        }

        $version = $system['version'] ?? null;
        if (is_string($version) && $latestDaemon !== null && version_compare($version, $latestDaemon, '<')) {
            $alerts[] = ['level' => 'warning', 'message' => 'Wings '.$version.' is older than the latest known release '.$latestDaemon.'.'];
        }

        return $alerts;
    }

    private function stringOrNull(mixed $value): ?string
    {
        return is_string($value) && $value !== '' ? $value : null;
    }

    private function intOrNull(mixed $value): ?int
    {
        return is_numeric($value) && (int) $value > 0 ? (int) $value : null;
    }
}
