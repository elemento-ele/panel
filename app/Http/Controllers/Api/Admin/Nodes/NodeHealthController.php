<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Controllers\Api\Admin\Nodes;

use Illuminate\Http\JsonResponse;
use Knuckles\Scribe\Attributes\Endpoint;
use Knuckles\Scribe\Attributes\Group;
use Knuckles\Scribe\Attributes\Response as ScribeResponse;
use Knuckles\Scribe\Attributes\Subgroup;
use Pterodactyl\Http\Controllers\Api\Admin\AdminApiController;
use Pterodactyl\Http\Requests\Api\Admin\Nodes\GetNodeHealthRequest;
use Pterodactyl\Services\Nodes\NodeHealth;

#[Group('Admin API', 'Root administrator endpoints for managing panel configuration and resources.')]
#[Subgroup('Nodes', 'Create, update, retrieve, and delete Wings nodes.')]
class NodeHealthController extends AdminApiController
{
    /**
     * Real health for every node: Wings system information (daemon version,
     * OS/architecture, CPU threads, host memory), server and allocation
     * counts, allocated memory/disk percentages, and threshold alerts.
     * Unreachable nodes are reported with their connection error.
     */
    #[Endpoint('Get node health', 'Returns live Wings system information, counts, allocated percentages and alerts for every node.')]
    #[ScribeResponse(['data' => ['latest_daemon_version' => '1.13.6', 'nodes' => [['id' => 1, 'name' => 'Node 1', 'fqdn' => 'node.example.com', 'maintenance_mode' => false, 'reachable' => true, 'error' => null, 'daemon_version' => '1.13.6', 'os' => 'linux', 'architecture' => 'amd64', 'kernel_version' => '6.8.0', 'cpu_threads' => 8, 'memory_bytes' => 17179869184, 'servers_count' => 3, 'allocations_total' => 10, 'allocations_used' => 3, 'memory_allocated_percent' => 25.0, 'disk_allocated_percent' => 10.0, 'memory_capacity_mib' => 16384, 'disk_capacity_mib' => 102400, 'alerts' => []]]]], status: 200)]
    public function __invoke(GetNodeHealthRequest $request, NodeHealth $health): JsonResponse
    {
        return new JsonResponse(['data' => $health->collect()]);
    }
}
