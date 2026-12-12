<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Controllers\Api\Client\Servers;

use Illuminate\Http\JsonResponse;
use Knuckles\Scribe\Attributes\BodyParam;
use Knuckles\Scribe\Attributes\Endpoint;
use Knuckles\Scribe\Attributes\Group;
use Knuckles\Scribe\Attributes\QueryParam;
use Knuckles\Scribe\Attributes\Response as ScribeResponse;
use Knuckles\Scribe\Attributes\Subgroup;
use Knuckles\Scribe\Attributes\UrlParam;
use Pterodactyl\Contracts\Servers\UpdatesServerDockerImage;
use Pterodactyl\Enum\Permissions;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Http\Controllers\Api\Client\ClientApiController;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftAccessWriteRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftConsoleRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftCrashSettingsRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftIconDeleteRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftIconReadRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftIconWriteRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftInstallRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftJavaRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftMotdReadRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftMotdWriteRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftReadRequest;
use Pterodactyl\Jobs\InstallMinecraftSoftwareJob;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Minecraft\AccessLists;
use Pterodactyl\Services\Minecraft\CatalogInstaller;
use Pterodactyl\Services\Minecraft\CrashWatch;
use Pterodactyl\Services\Minecraft\JavaImages;
use Pterodactyl\Services\Minecraft\LuckPermsHelper;
use Pterodactyl\Services\Minecraft\MinecraftInstaller;
use Pterodactyl\Services\Minecraft\MinecraftPlayers;
use Pterodactyl\Services\Minecraft\ModrinthClient;
use Pterodactyl\Services\Minecraft\ModrinthInstallTracker;
use Pterodactyl\Services\Minecraft\ServerIcon;
use Pterodactyl\Services\Minecraft\ServerPowerGuard;
use Pterodactyl\Services\Minecraft\ServerProperties;
use Pterodactyl\Services\Minecraft\SoftwareCatalog;
use Pterodactyl\Services\Minecraft\SoftwareInstallStatus;
use Pterodactyl\Services\Minecraft\SubdomainService;
use Pterodactyl\Services\Minecraft\WorldRollback;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Real Minecraft backends for the Hostimet pages: version switcher, Modrinth
 * plugins/mods/modpacks, world installer and (config-gated) subdomains.
 * Every install lands real files on Wings; unavailable features say so.
 */
#[Group('Client API', 'Endpoints authenticated as a panel user using a client API token.')]
#[Subgroup('Server Minecraft', 'Real Minecraft installers: server software versions, Modrinth plugins/mods/modpacks, worlds and subdomains.')]
class MinecraftController extends ClientApiController
{
    public function __construct(
        private SoftwareCatalog $software,
        private ModrinthClient $modrinth,
        private CatalogInstaller $catalog,
        private MinecraftInstaller $installer,
        private SubdomainService $subdomains,
        private ModrinthInstallTracker $tracker,
        private UpdatesServerDockerImage $dockerImage,
        private ServerPowerGuard $power,
        private WorldRollback $worlds,
        private MinecraftPlayers $players,
        private AccessLists $access,
        private LuckPermsHelper $luckperms,
        private CrashWatch $crash,
    ) {}

    /** Software list with honest availability + the server's current jar. */
    #[Endpoint('List Minecraft server software', 'Lists installable server software with honest availability and the current jar.')]
    #[ScribeResponse(['data' => [['id' => 'paper', 'name' => 'Paper', 'description' => 'High performance plugins', 'proxy' => false, 'available' => true, 'reason' => null]], 'meta' => ['current_jar' => 'server.jar', 'game_version' => '1.21.4', 'current_software' => 'paper', 'current_version' => '1.21.4', 'backup_limit' => 5]], status: 200)]
    public function softwareIndex(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        $recorded = $this->installer->recordedSoftware($server);

        return new JsonResponse([
            'data' => $this->software->software(),
            'meta' => [
                'current_jar' => $this->installer->variable($server, 'SERVER_JARFILE') ?? 'server.jar',
                'game_version' => $this->installer->variable($server, 'MINECRAFT_VERSION'),
                'current_software' => $recorded['software'] ?? null,
                'current_version' => $recorded['version'] ?? null,
                'backup_limit' => (int) ($server->backup_limit ?? 0),
                'install_status' => SoftwareInstallStatus::get($server),
            ],
        ]);
    }

    #[Endpoint('List Minecraft software versions', 'Lists versions from the software project official download API, newest first.')]
    #[ScribeResponse(['data' => [['version' => '1.21.4', 'stable' => true]]], status: 200)]
    #[UrlParam('software', 'string', 'Software id, e.g. paper.', example: 'paper')]
    public function softwareVersions(MinecraftReadRequest $request, Server $server, string $software): JsonResponse
    {
        return new JsonResponse(['data' => $this->software->versions($software)]);
    }

    #[Endpoint('List Minecraft software builds', 'Lists builds for one software version from the official download API.')]
    #[ScribeResponse(['data' => [['build' => '232', 'channel' => 'STABLE', 'date' => '2026-01-01']]], status: 200)]
    #[UrlParam('software', 'string', 'Software id, e.g. paper.', example: 'paper')]
    #[UrlParam('version', 'string', 'Software version.', example: '1.21.4')]
    public function softwareBuilds(MinecraftReadRequest $request, Server $server, string $software, string $version): JsonResponse
    {
        return new JsonResponse(['data' => $this->software->builds($software, $version)]);
    }

    /** Download the chosen jar and install it as the server jar. */
    #[Endpoint('Install Minecraft server software', 'Downloads the chosen jar from the official source and installs it as the server jar after starting a backup.')]
    #[ScribeResponse(['data' => ['software' => 'paper', 'version' => '1.21.4', 'build' => '232', 'jar' => 'server.jar', 'backup' => null, 'warning' => null, 'proxy' => false]], status: 200)]
    public function softwareInstall(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $software = $request->string('software')->toString();
        $version = $request->string('version')->toString();
        throw_if($software === '' || $version === '', HttpException::class, 422, 'Choose a software and version first.');

        $resolved = $this->software->resolve($software, $version, $request->input('build'));
        $jar = $this->installer->variable($server, 'SERVER_JARFILE') ?? 'server.jar';
        $jar = MinecraftInstaller::safeFilename($jar);

        // Java gate: block before touching anything if the egg image is too old.
        $imageJava = MinecraftInstaller::javaFromImage($server->image ?? null);
        if (($resolved['java_min'] ?? null) !== null && $imageJava !== null && $imageJava < $resolved['java_min']) {
            throw new HttpException(422, $software.' '.$version.' needs Java '.$resolved['java_min'].', but this server image is Java '.$imageJava.'. Change the Docker image in Startup first.');
        }

        // The job stops the server for the swap and restarts it after;
        // refuse up front when it is online and this user cannot power it.
        $this->assertPowerPermission($request, $server);

        // Queue the long part (checksum download, backup, Wings pull, swap,
        // or a 10–30 minute BuildTools compile for Spigot): holding this
        // request open let proxy/FPM timeouts kill it after the jar was
        // staged but before the swap. UI polls install_status.
        SoftwareInstallStatus::put($server, [
            'state' => 'queued',
            'software' => $software,
            'version' => $version,
            'message' => $resolved['buildtools']
                ? 'Spigot compile queued — BuildTools takes 10–30 minutes…'
                : 'Install queued…',
        ]);
        InstallMinecraftSoftwareJob::dispatch(
            $server,
            $software,
            $version,
            $resolved,
            $jar,
            $request->boolean('backup', true),
            $this->canChangeStartup($request, $server),
        );

        return new JsonResponse([
            'data' => [
                'software' => $software,
                'version' => $version,
                'build' => $resolved['build'] ?? null,
                'jar' => $jar,
                'backup' => null,
                'warning' => null,
                'proxy' => $resolved['proxy'],
                'state' => 'queued',
            ],
        ], 202);
    }

    /** Modrinth search for plugins / mods / modpacks. */
    #[Endpoint('Search Modrinth catalog', 'Searches the live Modrinth catalog for plugins, mods or modpacks.')]
    #[ScribeResponse(['data' => [['project_id' => 'Vebnzrzj', 'slug' => 'luckperms', 'title' => 'LuckPerms', 'description' => 'Permissions', 'author' => 'Luck', 'icon_url' => null, 'downloads' => 100, 'follows' => 10, 'date_modified' => '2026-01-01', 'environment' => ['server_only']]], 'meta' => ['total_hits' => 1, 'offset' => 0, 'limit' => 20]], status: 200)]
    #[QueryParam('type', 'string', 'plugin, mod, modpack, datapack or resourcepack.', required: false, example: 'plugin')]
    #[QueryParam('query', 'string', 'Search text.', required: false, example: 'luckperms', nullable: true)]
    #[QueryParam('loader', 'string', 'Server loader, e.g. paper or fabric.', required: false, example: 'paper', nullable: true)]
    #[QueryParam('game_version', 'string', 'Minecraft version.', required: false, example: '1.21.4', nullable: true)]
    #[QueryParam('offset', 'integer', 'Result offset.', required: false, example: 0)]
    public function catalogSearch(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        $type = $request->string('type', 'plugin')->toString();
        $loaders = $this->loadersFor($type, $request->input('loader'));

        $result = $this->modrinth->search(
            $type,
            $request->string('query')->toString(),
            $loaders,
            $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION'),
            $request->integer('offset'),
        );

        return new JsonResponse([
            'data' => array_map(fn (array $hit): array => [
                'project_id' => $hit['project_id'] ?? null,
                'slug' => $hit['slug'] ?? null,
                'title' => $hit['title'] ?? null,
                'description' => $hit['description'] ?? null,
                'author' => $hit['author'] ?? null,
                'icon_url' => $hit['icon_url'] ?? null,
                'downloads' => $hit['downloads'] ?? 0,
                'follows' => $hit['follows'] ?? 0,
                'date_modified' => $hit['date_modified'] ?? null,
                'environment' => $hit['environment'] ?? [],
            ], $result['hits']),
            'meta' => ['total_hits' => $result['total_hits'], 'offset' => $result['offset'], 'limit' => $result['limit']],
        ]);
    }

    /** Installable versions of one Modrinth project. */
    #[Endpoint('List Modrinth project versions', 'Lists installable versions of one Modrinth project for the loader and game version.')]
    #[ScribeResponse(['data' => [['id' => 'abc', 'name' => 'v1', 'version_number' => '1.0', 'version_type' => 'release', 'date_published' => '2026-01-01', 'game_versions' => ['1.21.4'], 'loaders' => ['paper'], 'environment' => 'server_only', 'server_safe' => true, 'filename' => 'plugin.jar', 'size' => 123]]], status: 200)]
    #[QueryParam('type', 'string', 'plugin, mod, modpack, datapack or resourcepack.', required: false, example: 'plugin')]
    #[QueryParam('loader', 'string', 'Server loader.', required: false, example: 'paper', nullable: true)]
    #[QueryParam('game_version', 'string', 'Minecraft version.', required: false, example: '1.21.4', nullable: true)]
    #[UrlParam('project', 'string', 'Modrinth project id or slug.', example: 'luckperms')]
    public function catalogVersions(MinecraftReadRequest $request, Server $server, string $project): JsonResponse
    {
        $type = $request->string('type', 'plugin')->toString();
        $loaders = $this->versionLoadersFor($type, $request->input('loader'));
        $gameVersion = $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION');
        $extension = ModrinthClient::extensionFor($type);

        $candidates = $this->modrinth->versions($project, $loaders, $type === 'modpack' ? null : $gameVersion);
        if ($candidates === [] && in_array($type, ['datapack', 'resourcepack'], true)) {
            // Pseudo-loader naming varies for packs; retry unfiltered rather
            // than showing an empty list for a project that has versions.
            $candidates = $this->modrinth->versions($project, [], $gameVersion);
        }

        $versions = [];
        foreach ($candidates as $version) {
            $file = ModrinthClient::primaryFile($version, $extension);
            if ($file === null) {
                continue;
            }
            $versions[] = [
                'id' => $version['id'] ?? null,
                'name' => $version['name'] ?? null,
                'version_number' => $version['version_number'] ?? null,
                'version_type' => $version['version_type'] ?? null,
                'date_published' => $version['date_published'] ?? null,
                'game_versions' => $version['game_versions'] ?? [],
                'loaders' => $version['loaders'] ?? [],
                'environment' => $version['environment'] ?? 'unknown',
                'server_safe' => ModrinthClient::installable($type, $version),
                'filename' => $file['filename'] ?? null,
                'size' => $file['size'] ?? null,
            ];
        }

        return new JsonResponse(['data' => array_slice($versions, 0, 30)]);
    }

    /** Install a plugin/mod jar (with required deps) or a whole modpack. */
    #[Endpoint('Install Modrinth project', 'Installs a plugin or mod jar with required dependencies, or a whole modpack, onto Wings.')]
    #[ScribeResponse(['data' => ['installed' => ['plugin.jar'], 'installed_files' => 1, 'skipped_files' => 0, 'overrides' => 0, 'backup' => null, 'directory' => '/plugins', 'dependencies' => ['minecraft' => '1.21.4'], 'warnings' => ['Match the loader before starting.'], 'url' => 'https://cdn.modrinth.com/pack.zip', 'sha1' => 'abc', 'require' => false, 'updated_from' => '1.0', 'updated_to' => '1.1', 'loader' => ['loader' => 'fabric', 'version' => '0.16.0', 'minecraft' => '1.21.4', 'status' => 'installed', 'jar' => 'fabric-server-launch.jar', 'message' => 'Fabric loader installed.'], 'power' => ['was_online' => true, 'restarted' => true, 'note' => 'The server was stopped for the install and started again.']]], status: 200)]
    public function catalogInstall(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $type = $request->string('type')->toString();
        $versionId = $request->string('version_id')->toString();
        throw_if($type === '' || $versionId === '', HttpException::class, 422, 'Choose a version to install first.');

        if ($type === 'modpack') {
            throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm first: a modpack replaces your mods folder.');
        }

        // Stop/start around the install so files never change under a
        // running JVM (and server.properties edits are not overwritten on
        // shutdown). Restarted afterwards when it was online.
        $result = $this->guarded($request, $server, 'the '.$type.' install', fn (): array => match ($type) {
            'modpack' => $this->catalog->installModpack(
                $server,
                $versionId,
                $request->boolean('backup', true),
                $this->canChangeStartup($request, $server),
            ),
            'datapack' => $this->catalog->installDatapack(
                $server,
                $versionId,
                $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION'),
                $request->boolean('backup', false),
            ),
            'resourcepack' => $this->catalog->installResourcePack(
                $server,
                $versionId,
                $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION'),
                $request->has('require_resource_pack') ? $request->boolean('require_resource_pack') : null,
            ),
            default => $this->catalog->installJar(
                $server,
                $type,
                $versionId,
                $request->input('loader'),
                $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION'),
                $request->boolean('backup', false),
            ),
        });

        Activity::event('server:minecraft.'.$type.'-install')->subject($server)
            ->property(['version_id' => $versionId, 'restarted' => $result['power']['restarted']])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** Real installed jars / worlds from Wings listings. */
    #[Endpoint('List installed Minecraft files', 'Lists installed plugin or mod jars, or world folders, from the real Wings directory listing.')]
    #[ScribeResponse(['data' => [['name' => 'plugin.jar', 'size' => 123, 'modified_at' => '2026-01-01', 'tracked' => true, 'tracking_id' => 1, 'project_id' => 'abc', 'project_title' => null, 'version_id' => 'v1', 'version_number' => '1.0', 'loader' => 'paper', 'game_version' => '1.21.4']], 'meta' => ['directory' => '/plugins']], status: 200)]
    #[QueryParam('type', 'string', 'plugin, mod, datapack or world.', required: false, example: 'plugin')]
    public function installed(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        $type = $request->string('type', 'plugin')->toString();

        if ($type === 'world') {
            $worlds = [];
            foreach ($this->installer->listDirectory($server, '/') as $entry) {
                $name = (string) ($entry['name'] ?? '');
                if ($name === '' || ($entry['file'] ?? true) || str_starts_with($name, '.')) {
                    continue;
                }
                foreach ($this->installer->listDirectory($server, '/'.$name) as $child) {
                    if (($child['name'] ?? '') === 'level.dat') {
                        $worlds[] = ['name' => $name, 'size' => null, 'modified_at' => $entry['modified'] ?? null];
                        break;
                    }
                }
            }

            return new JsonResponse(['data' => $worlds]);
        }

        if ($type === 'datapack') {
            $directory = $this->catalog->datapackDirectory($server);
            $packs = [];
            foreach ($this->installer->listDirectory($server, $directory) as $file) {
                $name = (string) ($file['name'] ?? '');
                if (($file['file'] ?? true) && str_ends_with(mb_strtolower($name), '.zip')) {
                    $packs[] = ['name' => $name, 'size' => $file['size'] ?? null, 'modified_at' => $file['modified'] ?? null];
                }
            }
            usort($packs, fn (array $a, array $b): int => strcmp($a['name'], $b['name']));

            return new JsonResponse([
                'data' => $this->tracker->mergeInstalled($server, 'datapack', $packs),
                'meta' => ['directory' => $directory],
            ]);
        }

        $directory = $type === 'mod' ? '/mods' : '/plugins';

        return new JsonResponse([
            'data' => $this->tracker->mergeInstalled($server, $type, $this->installer->installedJars($server, $directory)),
            'meta' => ['directory' => $directory],
        ]);
    }

    /** Delete one installed jar (plugins/mods). */
    #[Endpoint('Delete installed Minecraft jar', 'Deletes one installed plugin or mod jar from Wings.')]
    #[ScribeResponse(status: 204, description: 'Deleted.')]
    public function installedDelete(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $type = $request->string('type')->toString();
        throw_unless(in_array($type, ['plugin', 'mod', 'datapack'], true), HttpException::class, 422, 'Only plugin/mod jars and datapacks can be deleted here.');
        $filename = MinecraftInstaller::safeFilename($request->string('filename')->toString());
        $directory = match ($type) {
            'mod' => '/mods',
            'datapack' => $this->catalog->datapackDirectory($server),
            default => '/plugins',
        };
        $this->installer->deleteFiles($server, $directory, [$filename]);
        $this->tracker->forget($server, $type, $filename);

        Activity::event('server:minecraft.'.$type.'-delete')->subject($server)
            ->property(['filename' => $filename])->log();

        return new JsonResponse([], 204);
    }

    /** Update check for tracked installs of one type (real Modrinth compare). */
    #[Endpoint('Check Minecraft install updates', 'Compares tracked Modrinth installs against the latest compatible Modrinth version. Untracked files have unknown versions and are not checked.')]
    #[ScribeResponse(['data' => [['tracking_id' => 1, 'filename' => 'plugin.jar', 'project_id' => 'abc', 'current_version_id' => 'v1', 'current_version_number' => '1.0', 'update_available' => true, 'latest_version_id' => 'v2', 'latest_version_number' => '1.1']]], status: 200)]
    #[QueryParam('type', 'string', 'plugin, mod, modpack, datapack or resourcepack.', required: false, example: 'plugin')]
    #[QueryParam('loader', 'string', 'Server loader.', required: false, example: 'paper', nullable: true)]
    #[QueryParam('game_version', 'string', 'Minecraft version.', required: false, example: '1.21.4', nullable: true)]
    public function installedUpdates(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        $type = $request->string('type', 'plugin')->toString();

        return new JsonResponse(['data' => $this->catalog->checkUpdates(
            $server,
            $type,
            $request->input('loader'),
            $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION'),
        )]);
    }

    /** One-click update of a tracked install (backup, verified swap, rollback). */
    #[Endpoint('Update tracked Minecraft install', 'Updates a tracked Modrinth install to its latest compatible version with checksum verification, backup and rollback on failure.')]
    #[ScribeResponse(['data' => ['installed' => ['plugin-1.1.jar'], 'backup' => null, 'directory' => '/plugins', 'updated_from' => '1.0', 'updated_to' => '1.1', 'power' => ['was_online' => true, 'restarted' => true, 'note' => 'The server was stopped for the install and started again.']]], status: 200)]
    public function installedUpdate(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $type = $request->string('type')->toString();
        $filename = MinecraftInstaller::safeFilename($request->string('filename')->toString());
        throw_if($type === '', HttpException::class, 422, 'Choose what to update first.');

        $result = $this->guarded($request, $server, 'the '.$type.' update', fn (): array => $this->catalog->updateTracked(
            $server,
            $type,
            $filename,
            $request->input('loader'),
            $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION'),
            $request->boolean('backup', true),
            $this->canChangeStartup($request, $server),
        ));

        Activity::event('server:minecraft.'.$type.'-update')->subject($server)
            ->property(['filename' => $filename, 'updated_to' => $result['updated_to'] ?? null, 'restarted' => $result['power']['restarted']])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** Current server resource pack from server.properties + tracking. */
    #[Endpoint('Get Minecraft resource pack', 'Returns the resource-pack URL, sha1 and require flag from server.properties, plus tracking when installed through the panel.')]
    #[ScribeResponse(['data' => ['exists' => true, 'url' => 'https://cdn.modrinth.com/pack.zip', 'sha1' => 'abc', 'require' => false, 'tracked' => true, 'project_id' => 'abc', 'project_title' => null, 'version_id' => 'v1', 'version_number' => '1.0', 'filename' => 'pack.zip']], status: 200)]
    public function resourcePackIndex(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        return new JsonResponse(['data' => $this->catalog->resourcePackState($server)]);
    }

    /** Clear the server resource pack (removes URL + sha1, drops tracking). */
    #[Endpoint('Clear Minecraft resource pack', 'Removes resource-pack and resource-pack-sha1 from server.properties and deletes tracking. Restart to apply.')]
    #[ScribeResponse(status: 204, description: 'Cleared.')]
    public function resourcePackDelete(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $this->guarded($request, $server, 'clearing the resource pack', function () use ($server): array {
            $this->catalog->clearResourcePack($server);

            return [];
        });

        Activity::event('server:minecraft.resourcepack-clear')->subject($server)->log();

        return new JsonResponse([], 204);
    }

    /** Install a world from an https zip URL (pulled by Wings). */
    #[Endpoint('Install Minecraft world from URL', 'Pulls a world zip from an https URL, validates level.dat, backs up and swaps the world folder.')]
    #[ScribeResponse(['data' => ['world' => 'world', 'previous_world_backup' => null, 'backup' => null, 'power' => ['was_online' => true, 'restarted' => true, 'note' => 'The server was stopped for the install and started again.']]], status: 200)]
    public function worldInstallUrl(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm first: your current world folder will be moved aside.');
        $url = $request->string('url')->toString();
        throw_unless(str_starts_with($url, 'https://'), HttpException::class, 422, 'World URL must start with https://');

        $this->assertPowerPermission($request, $server);
        $archive = 'hostimet-world-'.now()->format('YmdHis').'.zip';
        // Pull while the server keeps running; only the swap stops it.
        $this->installer->pullFile($server, $url, '/', $archive);
        $result = $this->guarded($request, $server, 'the world install', fn (): array => $this->catalog->installWorldArchive($server, $archive, $request->boolean('backup', true)));

        Activity::event('server:minecraft.world-install')->subject($server)
            ->property(['world' => $result['world']])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** Install a world zip already uploaded to the server root via Files. */
    #[Endpoint('Install Minecraft world from file', 'Installs an uploaded world zip after validating level.dat, backing up and swapping the world folder.')]
    #[ScribeResponse(['data' => ['world' => 'world', 'previous_world_backup' => null, 'backup' => null, 'power' => ['was_online' => true, 'restarted' => true, 'note' => 'The server was stopped for the install and started again.']]], status: 200)]
    public function worldInstallFile(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm first: your current world folder will be moved aside.');
        $result = $this->guarded($request, $server, 'the world install', fn (): array => $this->catalog->installWorldArchive(
            $server,
            $request->string('filename')->toString(),
            $request->boolean('backup', true),
        ));

        Activity::event('server:minecraft.world-install')->subject($server)
            ->property(['world' => $result['world']])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** Previous world folders + completed panel backups for rollback. */
    #[Endpoint('List Minecraft world rollbacks', 'Lists previous world folders kept by world installs and completed panel backups that can be restored.')]
    #[ScribeResponse(['data' => ['current_world' => 'world', 'previous' => [['name' => 'world-backup-20261212120000', 'modified_at' => '2026-12-12', 'saved_at' => '2026-12-12T12:00:00']], 'backups' => [['uuid' => 'abc', 'name' => 'Before world install', 'bytes' => 123, 'created_at' => '2026-12-12T12:00:00+00:00']]]], status: 200)]
    public function worldPrevious(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        return new JsonResponse(['data' => $this->worlds->index($server)]);
    }

    /** Restore one previous world folder (stop, backup, swap, restart). */
    #[Endpoint('Restore previous Minecraft world', 'Restores a previous world folder after backing up and moving the current world aside. The server is stopped for the swap and restarted if it was online.')]
    #[ScribeResponse(['data' => ['world' => 'world', 'restored_from' => 'world-backup-20261212120000', 'previous_world_backup' => 'world-backup-20261212130000', 'backup' => null, 'deleted_current' => false, 'power' => ['was_online' => true, 'restarted' => true, 'note' => 'The server was stopped for the install and started again.']]], status: 200)]
    public function worldRollback(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm first: your current world folder will be moved aside.');
        $folder = $request->string('folder')->toString();
        throw_if($folder === '', HttpException::class, 422, 'Choose a previous world to restore first.');

        $result = $this->guarded($request, $server, 'the world rollback', fn (): array => $this->worlds->restoreFolder(
            $server,
            $folder,
            $request->boolean('backup', true),
            $request->boolean('delete_current_after', false),
        ));

        Activity::event('server:minecraft.world-rollback')->subject($server)
            ->property(['restored_from' => $folder, 'restarted' => $result['power']['restarted']])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** Delete one previous world folder. */
    #[Endpoint('Delete previous Minecraft world', 'Deletes one previous world folder kept by a world install. The current world cannot be deleted here.')]
    #[ScribeResponse(status: 204, description: 'Deleted.')]
    public function worldPreviousDelete(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $folder = $request->string('folder')->toString();
        throw_if($folder === '', HttpException::class, 422, 'Choose a previous world to delete first.');
        $this->worlds->deletePrevious($server, $folder);

        Activity::event('server:minecraft.world-previous-delete')->subject($server)
            ->property(['folder' => $folder])->log();

        return new JsonResponse([], 204);
    }

    /**
     * Restore a completed panel backup (all files, not just the world).
     * The restore runs asynchronously on Wings, so the server is stopped
     * first and left stopped until the user starts it after completion.
     */
    #[Endpoint('Restore Minecraft server backup', 'Stops the server, optionally backs up first, then restores a completed panel backup over all server files. Start the server manually when the restore finishes.')]
    #[ScribeResponse(['data' => ['backup' => 'Before world install', 'backup_before' => null, 'power' => ['was_online' => true, 'restarted' => false, 'note' => 'Restore started. Start the server manually when it finishes.']]], status: 200)]
    public function worldRollbackBackup(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm first: restoring a backup replaces all server files.');
        throw_unless(
            $request->user()->can(Permissions::BackupRestore->value, $server),
            HttpException::class,
            403,
            'You do not have permission to restore backups on this server.'
        );
        $uuid = $request->string('backup_uuid')->toString();
        throw_if($uuid === '', HttpException::class, 422, 'Choose a backup to restore first.');

        $this->assertPowerPermission($request, $server);
        $wasOnline = $this->power->stopForInstall($server, 'the backup restore');
        try {
            $result = $this->worlds->restoreBackup($server, $uuid, $request->user(), $request->boolean('backup', true));
        } catch (Throwable $exception) {
            throw new HttpException(
                $exception instanceof HttpException ? $exception->getStatusCode() : 500,
                $exception->getMessage().($wasOnline ? ' The server was stopped for the restore and was left stopped — start it manually when you are ready.' : ''),
                $exception,
            );
        }

        Activity::event('server:minecraft.backup-restore')->subject($server)
            ->property(['backup' => $result['backup']])->log();

        return new JsonResponse(['data' => [
            ...$result,
            'power' => [
                'was_online' => $wasOnline,
                'restarted' => false,
                'note' => 'Restore started on the node. Start the server manually when it finishes.',
            ],
        ]]);
    }

    /** Subdomain status + real Cloudflare records when configured. */
    #[Endpoint('List Minecraft subdomains', 'Lists Cloudflare DNS records for this server when subdomains are configured.')]
    #[ScribeResponse(['data' => [['id' => 'abc', 'type' => 'A', 'name' => 'play.example.com', 'content' => '203.0.113.1']], 'meta' => ['configured' => false, 'zone_name' => null, 'warnings' => ['Subdomains are not configured.']]], status: 200)]
    public function subdomainsIndex(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        return new JsonResponse([
            'data' => $this->subdomains->list($server),
            'meta' => [
                'configured' => $this->subdomains->configured(),
                'zone_name' => $this->subdomains->zoneName(),
                'warnings' => $this->subdomains->warnings(),
            ],
        ]);
    }

    #[Endpoint('Create Minecraft subdomain', 'Creates real Cloudflare A and SRV records pointing at the primary allocation.')]
    #[ScribeResponse(['data' => ['name' => 'play.example.com', 'ip' => '203.0.113.1', 'port' => 25565]], status: 200)]
    public function subdomainsStore(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $result = $this->subdomains->create($server, mb_strtolower($request->string('name')->toString()));

        Activity::event('server:minecraft.subdomain-create')->subject($server)
            ->property(['name' => $result['name']])->log();

        return new JsonResponse(['data' => $result], 201);
    }

    #[Endpoint('Delete Minecraft subdomain', 'Deletes one Cloudflare DNS record.')]
    #[ScribeResponse(status: 204, description: 'Deleted.')]
    #[UrlParam('record', 'string', 'Cloudflare DNS record id.', example: 'abc123')]
    public function subdomainsDelete(MinecraftInstallRequest $request, Server $server, string $record): JsonResponse
    {
        $this->subdomains->delete($record);

        return new JsonResponse([], 204);
    }

    /** Java version switcher state: current image + the standard yolks. */
    #[Endpoint('Get Minecraft Java version', 'Returns the current Docker image Java version and the selectable Java yolks with compatibility warnings.')]
    #[ScribeResponse(['data' => ['image' => 'ghcr.io/pterodactyl/yolks:java_21', 'java' => 21, 'game_version' => '1.21.4', 'custom_image' => false, 'options' => [['java' => 21, 'image' => 'ghcr.io/pterodactyl/yolks:java_21', 'warning' => null]]]], status: 200)]
    public function javaIndex(MinecraftJavaRequest $request, Server $server): JsonResponse
    {
        $gameVersion = $this->installer->variable($server, 'MINECRAFT_VERSION');

        return new JsonResponse(['data' => [
            'image' => $server->image,
            'java' => MinecraftInstaller::javaFromImage($server->image ?? null),
            'game_version' => $gameVersion,
            'custom_image' => $this->hasCustomImage($server),
            'options' => JavaImages::options($gameVersion),
        ]]);
    }

    /** Switch the server Docker image to another standard Java yolk. */
    #[Endpoint('Set Minecraft Java version', 'Updates the server Docker image to the chosen standard Java yolk. Takes effect on next start.')]
    #[BodyParam('java', 'integer', 'Java major version: 8, 17, 21 or 25.', required: true, example: 21)]
    #[ScribeResponse(['data' => ['java' => 21, 'image' => 'ghcr.io/pterodactyl/yolks:java_21', 'warning' => null]], status: 200)]
    public function javaUpdate(MinecraftJavaRequest $request, Server $server): JsonResponse
    {
        $java = $request->integer('java');
        throw_if($java === 0, HttpException::class, 422, 'Choose Java 8, 17, 21 or 25.');
        throw_if($this->hasCustomImage($server), HttpException::class, 400, "This server's Docker image has been manually set by an administrator and cannot be changed here.");

        $image = JavaImages::imageFor($java);
        $this->dockerImage->update($server, $image);

        return new JsonResponse(['data' => [
            'java' => $java,
            'image' => $image,
            'warning' => JavaImages::warningFor($java, $this->installer->variable($server, 'MINECRAFT_VERSION')),
        ]]);
    }

    /** Current server-icon.png preview, when a valid one exists on Wings. */
    #[Endpoint('Get Minecraft server icon', 'Returns the current 64x64 server-icon.png as a data URI when one exists.')]
    #[ScribeResponse(['data' => ['exists' => true, 'icon' => 'data:image/png;base64,iVBORw0KGgo=']], status: 200)]
    public function iconIndex(MinecraftIconReadRequest $request, Server $server): JsonResponse
    {
        $bytes = $this->installer->readFile($server, '/server-icon.png');
        $exists = $bytes !== null && ServerIcon::isValid($bytes);

        return new JsonResponse(['data' => [
            'exists' => $exists,
            'icon' => $exists ? 'data:image/png;base64,'.base64_encode((string) $bytes) : null,
        ]]);
    }

    /** Upload a 64x64 PNG server icon (browser resizes; server validates). */
    #[Endpoint('Upload Minecraft server icon', 'Validates a 64x64 PNG and writes it as server-icon.png on Wings.')]
    #[BodyParam('icon', 'file', '64x64 PNG server icon, at most 256 KiB.', required: true)]
    #[ScribeResponse(['data' => ['exists' => true, 'icon' => 'data:image/png;base64,iVBORw0KGgo=']], status: 200)]
    public function iconStore(MinecraftIconWriteRequest $request, Server $server): JsonResponse
    {
        $file = $request->file('icon');
        throw_if($file === null, HttpException::class, 422, 'Choose an image first.');
        $bytes = (string) file_get_contents($file->getRealPath());
        ServerIcon::assertValid($bytes);

        $this->installer->writeFile($server, '/server-icon.png', $bytes);

        Activity::event('server:minecraft.icon-upload')->subject($server)->log();

        return new JsonResponse(['data' => [
            'exists' => true,
            'icon' => 'data:image/png;base64,'.base64_encode($bytes),
        ]]);
    }

    #[Endpoint('Delete Minecraft server icon', 'Deletes server-icon.png from Wings.')]
    #[ScribeResponse(status: 204, description: 'Deleted.')]
    public function iconDelete(MinecraftIconDeleteRequest $request, Server $server): JsonResponse
    {
        $this->installer->deleteFiles($server, '/', ['server-icon.png']);

        Activity::event('server:minecraft.icon-delete')->subject($server)->log();

        return new JsonResponse([], 204);
    }

    /** Current MOTD from the real server.properties. */
    #[Endpoint('Get Minecraft MOTD', 'Returns the motd value from server.properties with formatting codes decoded.')]
    #[ScribeResponse(['data' => ['exists' => true, 'motd' => '§aWelcome']], status: 200)]
    public function motdIndex(MinecraftMotdReadRequest $request, Server $server): JsonResponse
    {
        $content = $this->installer->readFile($server, '/server.properties');

        return new JsonResponse(['data' => [
            'exists' => $content !== null,
            'motd' => $content === null ? null : (ServerProperties::get($content, 'motd') ?? ''),
        ]]);
    }

    /** Write the MOTD back, preserving every other properties line. */
    #[Endpoint('Set Minecraft MOTD', 'Updates only the motd line in server.properties, preserving all other lines. Restart to apply.')]
    #[BodyParam('motd', 'string', 'MOTD text, Minecraft § formatting codes allowed.', required: true, example: '§aWelcome')]
    #[ScribeResponse(['data' => ['motd' => '§aWelcome']], status: 200)]
    public function motdUpdate(MinecraftMotdWriteRequest $request, Server $server): JsonResponse
    {
        $content = $this->installer->readFile($server, '/server.properties');
        throw_if($content === null, HttpException::class, 422, 'No server.properties file yet. Start the server once to create it, then set the MOTD.');

        $motd = $request->string('motd')->toString();
        $this->installer->writeFile($server, '/server.properties', ServerProperties::set((string) $content, 'motd', $motd));

        Activity::event('server:minecraft.motd-update')->subject($server)->log();

        return new JsonResponse(['data' => ['motd' => $motd]]);
    }

    /** Live player count + published names from a real Server List Ping. */
    #[Endpoint('List Minecraft players', 'Pings the game port (Server List Ping) for the real online/max counts and the player names the server publishes. The name sample can be capped or hidden by plugins; counts are real.')]
    #[ScribeResponse(['data' => ['state' => 'running', 'online' => true, 'address' => '203.0.113.1:25565', 'players' => ['online' => 2, 'max' => 20, 'sample' => [['name' => 'Steve', 'id' => '069a79f4-44e9-4726-a5be-fca90e38aaf5']]], 'version' => 'Paper 1.21.4', 'motd' => 'Welcome', 'ping_error' => null]], status: 200)]
    public function playersIndex(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        return new JsonResponse(['data' => $this->players->index($server)]);
    }

    /** Kick/ban/op/deop/whitelist one player via a real console command. */
    #[Endpoint('Run Minecraft player action', 'Sends kick, ban, op, deop or whitelist add/remove as a console command to the running server.')]
    #[BodyParam('action', 'string', 'kick, ban, op, deop, whitelist-add or whitelist-remove.', required: true, example: 'kick')]
    #[BodyParam('name', 'string', 'Player name, 3-16 letters, numbers or underscores.', required: true, example: 'Steve')]
    #[BodyParam('reason', 'string', 'Optional kick/ban reason, one line.', required: false, example: 'Griefing', nullable: true)]
    #[BodyParam('confirm', 'boolean', 'Must be true; the UI confirms in-page first.', required: true, example: true)]
    #[ScribeResponse(['data' => ['action' => 'kick', 'name' => 'Steve', 'command' => 'kick Steve Griefing']], status: 200)]
    public function playersAction(MinecraftConsoleRequest $request, Server $server): JsonResponse
    {
        throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm the player action first.');
        $action = $request->string('action')->toString();
        $name = $request->string('name')->toString();
        $command = $this->players->act($server, $action, $name, $request->string('reason')->toString());

        Activity::event('server:minecraft.player-'.$action)->subject($server)
            ->property(['player' => $name])->log();

        return new JsonResponse(['data' => ['action' => $action, 'name' => $name, 'command' => $command]]);
    }

    /** Whitelist/ops/banned lists from the real vanilla JSON files. */
    #[Endpoint('List Minecraft access lists', 'Reads whitelist.json, ops.json, banned-players.json and banned-ips.json from Wings, with the live server state.')]
    #[ScribeResponse(['data' => ['state' => 'offline', 'online' => false, 'online_mode' => true, 'lists' => ['whitelist' => ['exists' => true, 'entries' => [['name' => 'Steve', 'uuid' => '069a79f4-44e9-4726-a5be-fca90e38aaf5', 'ip' => null, 'level' => null, 'reason' => null, 'expires' => null, 'source' => null, 'created' => null]]], 'ops' => ['exists' => true, 'entries' => [[['name' => 'Steve', 'uuid' => '069a79f4-44e9-4726-a5be-fca90e38aaf5', 'ip' => null, 'level' => null, 'reason' => null, 'expires' => null, 'source' => null, 'created' => null]]]], 'banned-players' => ['exists' => true, 'entries' => [[['name' => 'Steve', 'uuid' => '069a79f4-44e9-4726-a5be-fca90e38aaf5', 'ip' => null, 'level' => null, 'reason' => null, 'expires' => null, 'source' => null, 'created' => null]]]], 'banned-ips' => ['exists' => true, 'entries' => [[['name' => 'Steve', 'uuid' => '069a79f4-44e9-4726-a5be-fca90e38aaf5', 'ip' => null, 'level' => null, 'reason' => null, 'expires' => null, 'source' => null, 'created' => null]]]]]]], status: 200)]
    public function accessIndex(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        return new JsonResponse(['data' => $this->access->index($server)]);
    }

    /** Add/remove one access-list entry (console online, JSON edit offline). */
    #[Endpoint('Change Minecraft access list', 'Adds or removes a whitelist, ops, banned-player or banned-IP entry. Online servers get the matching console command; offline servers get a direct JSON edit with a resolved UUID.')]
    #[BodyParam('list', 'string', 'whitelist, ops, banned-players or banned-ips.', required: true, example: 'whitelist')]
    #[BodyParam('operation', 'string', 'add or remove.', required: true, example: 'add')]
    #[BodyParam('target', 'string', 'Player name, or IP address for banned-ips.', required: true, example: 'Steve')]
    #[BodyParam('reason', 'string', 'Optional ban reason, one line.', required: false, example: 'Griefing', nullable: true)]
    #[BodyParam('confirm', 'boolean', 'Must be true; the UI confirms in-page first.', required: true, example: true)]
    #[ScribeResponse(['data' => ['list' => 'whitelist', 'operation' => 'add', 'target' => 'Steve', 'via' => 'file', 'command' => null]], status: 200)]
    public function accessAction(MinecraftAccessWriteRequest $request, Server $server): JsonResponse
    {
        throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm the access list change first.');
        $result = $this->access->act(
            $server,
            $request->string('list')->toString(),
            $request->string('operation')->toString(),
            $request->string('target')->toString(),
            $request->string('reason')->toString(),
        );

        Activity::event('server:minecraft.access-'.$result['list'].'-'.$result['operation'])->subject($server)
            ->property(['target' => $result['target'], 'via' => $result['via']])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** LuckPerms jar detection + live state. */
    #[Endpoint('Get Minecraft LuckPerms status', 'Detects a LuckPerms jar in plugins/ and reports the live server state.')]
    #[ScribeResponse(['data' => ['installed' => true, 'jar' => 'LuckPerms-Bukkit-5.4.jar', 'state' => 'running', 'online' => true]], status: 200)]
    public function luckpermsIndex(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        return new JsonResponse(['data' => $this->luckperms->status($server)]);
    }

    /** One-click LuckPerms install from Modrinth (latest compatible jar). */
    #[Endpoint('Install Minecraft LuckPerms', 'Installs the latest compatible LuckPerms plugin jar from Modrinth. The server is stopped for the install and restarted if it was online; otherwise start it to load the plugin.')]
    #[ScribeResponse(['data' => ['installed' => ['LuckPerms-Bukkit-5.4.jar'], 'version_number' => '5.4', 'note' => 'LuckPerms installed. Restart the server to load it.', 'power' => ['was_online' => true, 'restarted' => true, 'note' => 'The server was stopped for the install and started again.']]], status: 200)]
    public function luckpermsInstall(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        throw_if($this->luckperms->jar($server) !== null, HttpException::class, 422, 'LuckPerms is already installed in plugins/.');
        $loader = $this->installer->recordedSoftware($server)['software'] ?? 'paper';
        $gameVersion = $this->installer->variable($server, 'MINECRAFT_VERSION');
        $candidates = $this->modrinth->versions('luckperms', ModrinthClient::compatibleLoaders('plugin', $loader), $gameVersion);
        $chosen = null;
        foreach ($candidates as $candidate) {
            if (ModrinthClient::installable('plugin', $candidate)
                && ModrinthClient::primaryFile($candidate, 'jar') !== null) {
                $chosen = $candidate;
                break;
            }
        }
        throw_if($chosen === null, HttpException::class, 422, 'Modrinth has no LuckPerms build for loader '.$loader.($gameVersion ? ' and Minecraft '.$gameVersion : '').'. Install it from the Plugins page instead.');

        $result = $this->guarded($request, $server, 'the LuckPerms install', fn (): array => $this->catalog->installJar(
            $server,
            'plugin',
            is_string($chosen['id'] ?? null) ? $chosen['id'] : '',
            $loader,
            $gameVersion,
            false,
        ));

        Activity::event('server:minecraft.luckperms-install')->subject($server)
            ->property(['version_number' => $chosen['version_number'] ?? null, 'restarted' => $result['power']['restarted']])->log();

        return new JsonResponse(['data' => [
            'installed' => $result['installed'] ?? [],
            'version_number' => $chosen['version_number'] ?? null,
            'note' => $result['power']['restarted']
                ? 'LuckPerms installed and the server was restarted to load it.'
                : 'LuckPerms installed. Start or restart the server to load it.',
            'power' => $result['power'],
        ]]);
    }

    /** Structured LuckPerms command (groups/permissions), sent to console. */
    #[Endpoint('Run Minecraft LuckPerms command', 'Sends one structured lp command (group create/delete, permission set/unset, user parent add/remove, list groups) to the running server. Command output appears in the console; the panel cannot read it back.')]
    #[BodyParam('action', 'string', 'group-create, group-delete, group-permission-set, group-permission-unset, user-parent-add, user-parent-remove, user-permission-set, user-permission-unset or list-groups.', required: true, example: 'group-create')]
    #[BodyParam('group', 'string', 'Group name.', required: false, example: 'vip', nullable: true)]
    #[BodyParam('player', 'string', 'Player name.', required: false, example: 'Steve', nullable: true)]
    #[BodyParam('permission', 'string', 'Permission node, e.g. essentials.fly.', required: false, example: 'essentials.fly', nullable: true)]
    #[BodyParam('value', 'boolean', 'Permission value for set actions.', required: false, example: true, nullable: true)]
    #[BodyParam('confirm', 'boolean', 'Must be true for group-delete; the UI confirms in-page first.', required: false, example: true)]
    #[ScribeResponse(['data' => ['action' => 'group-create', 'command' => 'lp creategroup vip', 'note' => 'Command sent. LuckPerms output appears in the console — check there to verify.']], status: 200)]
    public function luckpermsCommand(MinecraftConsoleRequest $request, Server $server): JsonResponse
    {
        $action = $request->string('action')->toString();
        if ($action === 'group-delete') {
            throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm deleting the group first.');
        }
        $command = $this->luckperms->act($server, $action, [
            'group' => $request->input('group'),
            'player' => $request->input('player'),
            'permission' => $request->input('permission'),
            'value' => $request->input('value'),
        ]);

        Activity::event('server:minecraft.luckperms-command')->subject($server)
            ->property(['action' => $action, 'command' => $command])->log();

        return new JsonResponse(['data' => [
            'action' => $action,
            'command' => $command,
            'note' => 'Command sent. LuckPerms output appears in the console — check there to verify.',
        ]]);
    }

    /** Crash auto-restart settings + real crash reports + latest.log tail. */
    #[Endpoint('Get Minecraft crash settings and reports', 'Returns crash auto-restart settings, the real crash-reports/*.txt listing and the tail of logs/latest.log.')]
    #[ScribeResponse(['data' => ['settings' => ['enabled' => true, 'max_restarts_per_hour' => 3, 'backoff_seconds' => 30, 'last_state' => 'running', 'restart_count' => 1, 'last_crash_at' => '2026-12-12T12:00:00+00:00', 'last_restart_at' => '2026-12-12T12:01:00+00:00', 'pending_restart_at' => null], 'reports' => [['name' => 'crash-2026-12-12_12.00.00-server.txt', 'size' => 1234, 'modified_at' => '2026-12-12']], 'latest_log' => '[12:00:00] [Server thread/INFO]: Done']], status: 200)]
    public function crashIndex(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        $settings = $this->crash->settings($server);

        return new JsonResponse(['data' => [
            'settings' => [
                'enabled' => (bool) $settings->enabled,
                'max_restarts_per_hour' => (int) $settings->max_restarts_per_hour,
                'backoff_seconds' => (int) $settings->backoff_seconds,
                'last_state' => $settings->last_state,
                'restart_count' => (int) $settings->restart_count,
                'last_crash_at' => $settings->last_crash_at?->toIso8601String(),
                'last_restart_at' => $settings->last_restart_at?->toIso8601String(),
                'pending_restart_at' => $settings->pending_restart_at?->toIso8601String(),
            ],
            'reports' => $this->crash->reports($server),
            'latest_log' => $this->crash->latestLogExcerpt($server),
        ]]);
    }

    /** Save crash auto-restart settings. */
    #[Endpoint('Set Minecraft crash auto-restart', 'Enables or disables crash auto-restart with a per-hour restart cap and exponential backoff.')]
    #[BodyParam('enabled', 'boolean', 'Turn crash auto-restart on or off.', required: true, example: true)]
    #[BodyParam('max_restarts_per_hour', 'integer', 'Restart cap per rolling hour, 1-20.', required: true, example: 3)]
    #[BodyParam('backoff_seconds', 'integer', 'First restart delay in seconds; doubles each attempt. 0-3600.', required: true, example: 30)]
    #[ScribeResponse(['data' => ['enabled' => true, 'max_restarts_per_hour' => 3, 'backoff_seconds' => 30]], status: 200)]
    public function crashSettingsUpdate(MinecraftCrashSettingsRequest $request, Server $server): JsonResponse
    {
        $settings = $this->crash->update(
            $server,
            $request->boolean('enabled'),
            $request->integer('max_restarts_per_hour'),
            $request->integer('backoff_seconds'),
        );

        Activity::event('server:minecraft.crash-settings')->subject($server)
            ->property(['enabled' => $settings->enabled, 'max_per_hour' => $settings->max_restarts_per_hour, 'backoff_seconds' => $settings->backoff_seconds])
            ->log();

        return new JsonResponse(['data' => [
            'enabled' => (bool) $settings->enabled,
            'max_restarts_per_hour' => (int) $settings->max_restarts_per_hour,
            'backoff_seconds' => (int) $settings->backoff_seconds,
        ]]);
    }

    /** One crash report's real content, for viewing/downloading. */
    #[Endpoint('Get Minecraft crash report', 'Returns the real content of one crash-reports/*.txt file.')]
    #[QueryParam('file', 'string', 'Crash report filename.', required: true, example: 'crash-2026-12-12_12.00.00-server.txt')]
    #[ScribeResponse(['data' => ['name' => 'crash-2026-12-12_12.00.00-server.txt', 'content' => '---- Minecraft Crash Report ----']], status: 200)]
    public function crashReport(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        $file = $request->string('file')->toString();
        throw_if($file === '', HttpException::class, 422, 'Choose a crash report first.');

        return new JsonResponse(['data' => [
            'name' => MinecraftInstaller::safeFilename($file),
            'content' => $this->crash->report($server, $file),
        ]]);
    }

    /**
     * Run an install with auto stop/start and merge the power outcome into
     * the result so the UI can say exactly what happened.
     *
     * @param  callable(): array<string, mixed>  $work
     * @return array{power: array{was_online: bool, restarted: bool, note: string|null}, ...<string, mixed>}
     */
    private function guarded(MinecraftInstallRequest $request, Server $server, string $label, callable $work): array
    {
        $this->assertPowerPermission($request, $server);
        $guarded = $this->power->run($server, $label, $work);

        return [...$guarded['result'], 'power' => $guarded['power']];
    }

    /**
     * Installs stop and restart an online server, so the user needs both
     * power permissions when it is online. An offline server installs
     * without them, exactly as before.
     */
    private function assertPowerPermission(MinecraftInstallRequest $request, Server $server): void
    {
        if (! $this->power->isOnline($server)) {
            return;
        }
        throw_unless(
            $request->user()->can(Permissions::ControlStop->value, $server)
                && $request->user()->can(Permissions::ControlStart->value, $server),
            HttpException::class,
            403,
            'This server is online and installs stop and restart it, but you do not have permission to stop and start it. Stop the server first, or ask the owner for control.stop and control.start.'
        );
    }

    /** Loader/BuildTools bootstraps rewrite the startup command. */
    private function canChangeStartup(MinecraftInstallRequest $request, Server $server): bool
    {
        return $request->user()->can(Permissions::StartupUpdate->value, $server);
    }

    /** A manually-set non-Java image stays locked, like the Startup page. */
    private function hasCustomImage(Server $server): bool
    {
        $image = (string) ($server->image ?? '');
        if (in_array($image, JavaImages::IMAGES, true) || MinecraftInstaller::javaFromImage($image) !== null) {
            return false;
        }
        $eggImages = $server->egg->docker_images ?? [];

        return ! in_array($image, array_values($eggImages), true);
    }

    /** @return list<string> */
    private function loadersFor(string $type, mixed $loader): array
    {
        // Search facets: datapack/resourcepack/modpack have no loader facet
        // (their pseudo-loaders are version-level, not search categories).
        if (in_array($type, ['datapack', 'resourcepack', 'modpack'], true)) {
            return [];
        }

        return ModrinthClient::compatibleLoaders($type, is_string($loader) ? $loader : null);
    }

    /** @return list<string> */
    private function versionLoadersFor(string $type, mixed $loader): array
    {
        return ModrinthClient::compatibleLoaders($type, is_string($loader) ? $loader : null);
    }
}
