<?php

declare(strict_types=1);

namespace Pterodactyl\Http\Controllers\Api\Client\Servers;

use Illuminate\Http\JsonResponse;
use Knuckles\Scribe\Attributes\Endpoint;
use Knuckles\Scribe\Attributes\Group;
use Knuckles\Scribe\Attributes\QueryParam;
use Knuckles\Scribe\Attributes\Response as ScribeResponse;
use Knuckles\Scribe\Attributes\Subgroup;
use Knuckles\Scribe\Attributes\UrlParam;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Http\Controllers\Api\Client\ClientApiController;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftInstallRequest;
use Pterodactyl\Http\Requests\Api\Client\Servers\Minecraft\MinecraftReadRequest;
use Pterodactyl\Models\Server;
use Pterodactyl\Services\Minecraft\CatalogInstaller;
use Pterodactyl\Services\Minecraft\MinecraftInstaller;
use Pterodactyl\Services\Minecraft\ModrinthClient;
use Pterodactyl\Services\Minecraft\SoftwareCatalog;
use Pterodactyl\Services\Minecraft\SubdomainService;
use Symfony\Component\HttpKernel\Exception\HttpException;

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

        // Verify the published checksum before replacing the live jar.
        $this->installer->verifyDownload($resolved['url'], $resolved['checksum'] ?? null);

        $backup = $request->boolean('backup', true)
            ? $this->installer->backup($server, $software.' '.$version.' install')
            : null;

        // Pull beside the live jar first, then swap, so a failed download
        // never leaves the server without a jar.
        $staging = '.hostimet-'.$jar;
        $this->installer->pullFile($server, $resolved['url'], '/', $staging);
        $this->installer->renameFiles($server, '/', [['from' => $staging, 'to' => $jar]]);
        $this->installer->recordSoftware($server, $software, $version, $resolved['build'] ?? null);
        $this->installer->setVariable($server, 'SERVER_JARFILE', $jar);
        if (($resolved['game_version'] ?? null) !== null) {
            $this->installer->setVariable($server, 'MINECRAFT_VERSION', (string) $resolved['game_version']);
        }

        Activity::event('server:minecraft.version-install')->subject($server)
            ->property(['software' => $software, 'version' => $version, 'build' => $resolved['build'] ?? null])->log();

        return new JsonResponse([
            'data' => [
                'software' => $software,
                'version' => $version,
                'build' => $resolved['build'] ?? null,
                'jar' => $jar,
                'backup' => $backup,
                'warning' => $request->boolean('backup', true) && $backup === null
                    ? 'Installed without a backup: the backup could not be started (backup limit is '.(int) ($server->backup_limit ?? 0).').'
                    : null,
                'proxy' => $resolved['proxy'] ?? false,
            ],
        ]);
    }

    /** Modrinth search for plugins / mods / modpacks. */
    #[Endpoint('Search Modrinth catalog', 'Searches the live Modrinth catalog for plugins, mods or modpacks.')]
    #[ScribeResponse(['data' => [['project_id' => 'Vebnzrzj', 'slug' => 'luckperms', 'title' => 'LuckPerms', 'description' => 'Permissions', 'author' => 'Luck', 'icon_url' => null, 'downloads' => 100, 'follows' => 10, 'date_modified' => '2026-01-01', 'environment' => ['server_only']]], 'meta' => ['total_hits' => 1, 'offset' => 0, 'limit' => 20]], status: 200)]
    #[QueryParam('type', 'string', 'plugin, mod or modpack.', required: false, example: 'plugin')]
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
    #[QueryParam('type', 'string', 'plugin, mod or modpack.', required: false, example: 'plugin')]
    #[QueryParam('loader', 'string', 'Server loader.', required: false, example: 'paper', nullable: true)]
    #[QueryParam('game_version', 'string', 'Minecraft version.', required: false, example: '1.21.4', nullable: true)]
    #[UrlParam('project', 'string', 'Modrinth project id or slug.', example: 'luckperms')]
    public function catalogVersions(MinecraftReadRequest $request, Server $server, string $project): JsonResponse
    {
        $type = $request->string('type', 'plugin')->toString();
        $loaders = $this->loadersFor($type, $request->input('loader'));
        $gameVersion = $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION');
        $extension = $type === 'modpack' ? 'mrpack' : 'jar';

        $versions = [];
        foreach ($this->modrinth->versions($project, $type === 'modpack' ? [] : $loaders, $type === 'modpack' ? null : $gameVersion) as $version) {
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
                'server_safe' => ModrinthClient::serverSafe($version),
                'filename' => $file['filename'] ?? null,
                'size' => $file['size'] ?? null,
            ];
        }

        return new JsonResponse(['data' => array_slice($versions, 0, 30)]);
    }

    /** Install a plugin/mod jar (with required deps) or a whole modpack. */
    #[Endpoint('Install Modrinth project', 'Installs a plugin or mod jar with required dependencies, or a whole modpack, onto Wings.')]
    #[ScribeResponse(['data' => ['installed' => ['plugin.jar'], 'installed_files' => 1, 'skipped_files' => 0, 'overrides' => 0, 'backup' => null, 'directory' => '/plugins', 'dependencies' => ['minecraft' => '1.21.4'], 'warnings' => ['Match the loader before starting.']]], status: 200)]
    public function catalogInstall(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $type = $request->string('type')->toString();
        $versionId = $request->string('version_id')->toString();
        throw_if($type === '' || $versionId === '', HttpException::class, 422, 'Choose a version to install first.');

        if ($type === 'modpack') {
            throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm first: a modpack replaces your mods folder.');
            $result = $this->catalog->installModpack($server, $versionId, $request->boolean('backup', true));
        } else {
            $result = $this->catalog->installJar(
                $server,
                $type,
                $versionId,
                $request->input('loader'),
                $request->input('game_version') ?: $this->installer->variable($server, 'MINECRAFT_VERSION'),
                $request->boolean('backup', false),
            );
        }

        Activity::event('server:minecraft.'.$type.'-install')->subject($server)
            ->property(['version_id' => $versionId])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** Real installed jars / worlds from Wings listings. */
    #[Endpoint('List installed Minecraft files', 'Lists installed plugin or mod jars, or world folders, from the real Wings directory listing.')]
    #[ScribeResponse(['data' => [['name' => 'plugin.jar', 'size' => 123, 'modified_at' => '2026-01-01']]], status: 200)]
    #[QueryParam('type', 'string', 'plugin, mod or world.', required: false, example: 'plugin')]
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

        $directory = $type === 'mod' ? '/mods' : '/plugins';

        return new JsonResponse(['data' => $this->installer->installedJars($server, $directory)]);
    }

    /** Delete one installed jar (plugins/mods). */
    #[Endpoint('Delete installed Minecraft jar', 'Deletes one installed plugin or mod jar from Wings.')]
    #[ScribeResponse(status: 204, description: 'Deleted.')]
    public function installedDelete(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        $type = $request->string('type')->toString();
        throw_unless(in_array($type, ['plugin', 'mod'], true), HttpException::class, 422, 'Only plugin/mod jars can be deleted here.');
        $filename = MinecraftInstaller::safeFilename($request->string('filename')->toString());
        $this->installer->deleteFiles($server, $type === 'mod' ? '/mods' : '/plugins', [$filename]);

        Activity::event('server:minecraft.'.$type.'-delete')->subject($server)
            ->property(['filename' => $filename])->log();

        return new JsonResponse([], 204);
    }

    /** Install a world from an https zip URL (pulled by Wings). */
    #[Endpoint('Install Minecraft world from URL', 'Pulls a world zip from an https URL, validates level.dat, backs up and swaps the world folder.')]
    #[ScribeResponse(['data' => ['world' => 'world', 'previous_world_backup' => null, 'backup' => null]], status: 200)]
    public function worldInstallUrl(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm first: your current world folder will be moved aside.');
        $url = $request->string('url')->toString();
        throw_unless(str_starts_with($url, 'https://'), HttpException::class, 422, 'World URL must start with https://');

        $archive = 'hostimet-world-'.now()->format('YmdHis').'.zip';
        $this->installer->pullFile($server, $url, '/', $archive);
        $result = $this->catalog->installWorldArchive($server, $archive, $request->boolean('backup', true));

        Activity::event('server:minecraft.world-install')->subject($server)
            ->property(['world' => $result['world']])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** Install a world zip already uploaded to the server root via Files. */
    #[Endpoint('Install Minecraft world from file', 'Installs an uploaded world zip after validating level.dat, backing up and swapping the world folder.')]
    #[ScribeResponse(['data' => ['world' => 'world', 'previous_world_backup' => null, 'backup' => null]], status: 200)]
    public function worldInstallFile(MinecraftInstallRequest $request, Server $server): JsonResponse
    {
        throw_unless($request->boolean('confirm'), HttpException::class, 422, 'Confirm first: your current world folder will be moved aside.');
        $result = $this->catalog->installWorldArchive(
            $server,
            $request->string('filename')->toString(),
            $request->boolean('backup', true),
        );

        Activity::event('server:minecraft.world-install')->subject($server)
            ->property(['world' => $result['world']])->log();

        return new JsonResponse(['data' => $result]);
    }

    /** Subdomain status + real Cloudflare records when configured. */
    #[Endpoint('List Minecraft subdomains', 'Lists Cloudflare DNS records for this server when subdomains are configured.')]
    #[ScribeResponse(['data' => [['id' => 'abc', 'type' => 'A', 'name' => 'play.example.com', 'content' => '203.0.113.1']], 'meta' => ['configured' => false, 'zone_name' => null]], status: 200)]
    public function subdomainsIndex(MinecraftReadRequest $request, Server $server): JsonResponse
    {
        return new JsonResponse([
            'data' => $this->subdomains->list($server),
            'meta' => [
                'configured' => $this->subdomains->configured(),
                'zone_name' => $this->subdomains->zoneName(),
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

    /** @return list<string> */
    private function loadersFor(string $type, mixed $loader): array
    {
        if (! is_string($loader) || $loader === '') {
            return [];
        }

        return $type === 'plugin'
            ? (ModrinthClient::PLUGIN_LOADERS[$loader] ?? [$loader])
            : (ModrinthClient::MOD_LOADERS[$loader] ?? [$loader]);
    }
}
