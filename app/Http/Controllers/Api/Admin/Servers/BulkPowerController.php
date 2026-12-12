<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Controllers\Api\Admin\Servers;

use Illuminate\Http\JsonResponse;
use Knuckles\Scribe\Attributes\BodyParam;
use Knuckles\Scribe\Attributes\Endpoint;
use Knuckles\Scribe\Attributes\Group;
use Knuckles\Scribe\Attributes\Response as ScribeResponse;
use Knuckles\Scribe\Attributes\Subgroup;
use Pterodactyl\Contracts\Servers\SendsServerPower;
use Pterodactyl\Http\Controllers\Api\Admin\AdminApiController;
use Pterodactyl\Http\Requests\Api\Admin\Servers\BulkPowerRequest;
use Pterodactyl\Models\Server;
use Throwable;

#[Group('Admin API', 'Root administrator endpoints for managing panel configuration and resources.')]
#[Subgroup('Servers', 'Create, update, retrieve, and delete servers.')]
class BulkPowerController extends AdminApiController
{
    /**
     * Send one power signal to many servers. Each server is attempted
     * independently through the normal power action (which logs the usual
     * server:power.* activity entry), and the response reports the real
     * per-server outcome instead of failing the whole batch on one error.
     */
    #[Endpoint('Bulk server power action', 'Sends a start, stop, restart or kill signal to each listed server and reports per-server results.')]
    #[BodyParam('server_ids', 'integer[]', 'Server ids to act on (maximum 50).', required: true, example: [1, 2])]
    #[BodyParam('signal', 'string', 'Power signal: start, stop, restart or kill.', required: true, example: 'restart')]
    #[ScribeResponse(['data' => ['signal' => 'restart', 'results' => [['server_id' => 1, 'name' => 'Survival', 'ok' => true, 'error' => null]]]], status: 200)]
    public function __invoke(BulkPowerRequest $request, SendsServerPower $power): JsonResponse
    {
        $signal = $request->string('signal')->toString();
        /** @var list<int> $ids */
        $ids = array_map(fn (mixed $id): int => is_numeric($id) ? (int) $id : 0, $request->array('server_ids'));
        $servers = Server::query()->whereIn('id', $ids)->get()->keyBy('id');

        $results = [];
        foreach ($ids as $id) {
            $server = $servers->get($id);
            if ($server === null) {
                $results[] = ['server_id' => $id, 'name' => null, 'ok' => false, 'error' => 'Server not found.'];

                continue;
            }

            try {
                $power->send($server, $signal);
                $results[] = ['server_id' => $id, 'name' => $server->name, 'ok' => true, 'error' => null];
            } catch (Throwable $exception) {
                $results[] = ['server_id' => $id, 'name' => $server->name, 'ok' => false, 'error' => $exception->getMessage()];
            }
        }

        return new JsonResponse(['data' => ['signal' => $signal, 'results' => $results]]);
    }
}
