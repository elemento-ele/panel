<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Controllers\Api\Client\Servers;

use Illuminate\Http\JsonResponse;
use Knuckles\Scribe\Attributes\BodyParam;
use Knuckles\Scribe\Attributes\Endpoint;
use Knuckles\Scribe\Attributes\Group;
use Knuckles\Scribe\Attributes\Response as ScribeResponse;
use Knuckles\Scribe\Attributes\Subgroup;
use Pterodactyl\Http\Controllers\Api\Client\ClientApiController;
use Pterodactyl\Http\Requests\Api\Client\Servers\Settings\EggChangerRequest;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Servers\EggChanger;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

#[Group('Client API', 'Endpoints authenticated as a panel user using a client API token.')]
#[Subgroup('Server Settings', 'Rename, reinstall, and update Docker image settings for an accessible server.')]
class EggChangerController extends ClientApiController
{
    private const array EGG_EXAMPLE = [
        'id' => 1,
        'name' => 'Paper',
        'description' => 'High performance Minecraft server.',
        'tags' => ['Minecraft'],
        'docker_images' => ['ghcr.io/pterodactyl/yolks:java_21'],
        'startup' => 'java -jar {{SERVER_JARFILE}} nogui',
        'current' => true,
    ];

    /** List every egg this server could switch to. Requires startup.update. */
    #[Endpoint('List switchable eggs', 'Returns all eggs with their tags, Docker images and startup commands, marking the server current egg.')]
    #[ScribeResponse(['data' => ['current_egg_id' => 1, 'image' => 'ghcr.io/pterodactyl/yolks:java_21', 'startup' => 'java -jar server.jar nogui', 'eggs' => [self::EGG_EXAMPLE]]], status: 200)]
    public function index(EggChangerRequest $request, EggChanger $changer, Server $server): JsonResponse
    {
        return new JsonResponse(['data' => $changer->index($server)]);
    }

    /** Preview the variable mapping for switching to one egg. */
    #[Endpoint('Preview egg change', 'Returns which variables are kept, defaulted, reset or dropped when switching to the given egg, with warnings.')]
    #[ScribeResponse(['data' => ['egg' => self::EGG_EXAMPLE, 'same_egg' => false, 'kept' => [], 'defaults' => [], 'reset' => [], 'dropped' => [], 'warnings' => []]], status: 200)]
    public function preview(EggChangerRequest $request, EggChanger $changer, Server $server, Egg $egg): JsonResponse
    {
        return new JsonResponse(['data' => $changer->preview($server, $egg)]);
    }

    /**
     * Switch the server to another egg.
     *
     * @throws Throwable
     */
    #[Endpoint('Change server egg', 'Switches the server to another egg: startup and Docker image reset to the new egg defaults, matching variables are kept, obsolete ones dropped. The server must be offline unless auto_stop is set, and is left offline afterwards.')]
    #[BodyParam('egg_id', 'integer', 'The egg to switch to.', required: true, example: 2)]
    #[BodyParam('docker_image', 'string', 'Docker image offered by the new egg; defaults to its first image.', required: false, example: 'ghcr.io/pterodactyl/yolks:java_21')]
    #[BodyParam('backup_first', 'boolean', 'Start a backup before switching.', required: false, example: true)]
    #[BodyParam('auto_stop', 'boolean', 'Stop the server first when it is online.', required: false, example: false)]
    #[ScribeResponse(['data' => ['egg' => self::EGG_EXAMPLE, 'image' => 'ghcr.io/pterodactyl/yolks:java_21', 'startup' => 'java -jar server.jar nogui', 'kept' => [], 'defaults' => [], 'reset' => [], 'dropped' => [], 'backup_id' => null, 'stopped' => false, 'warnings' => [], 'note' => 'The server was left offline.']], status: 200)]
    public function switch(EggChangerRequest $request, EggChanger $changer, Server $server): JsonResponse
    {
        $eggId = $request->integer('egg_id');
        throw_if($eggId === 0, HttpException::class, 422, 'Choose an egg to switch to.');

        $result = $changer->switch($server, Egg::query()->findOrFail($eggId), [
            'docker_image' => $request->filled('docker_image') ? $request->string('docker_image')->toString() : null,
            'backup_first' => $request->boolean('backup_first'),
            'auto_stop' => $request->boolean('auto_stop'),
        ]);

        return new JsonResponse(['data' => $result]);
    }
}
