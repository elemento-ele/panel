<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Servers;

use Illuminate\Support\Facades\Validator;
use Pterodactyl\Contracts\Backups\InitiatesBackups;
use Pterodactyl\Contracts\Servers\ChangesServerEgg;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Facades\Daemon;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\EggVariable;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\ServerVariable;
use Pterodactyl\Services\Minecraft\ServerPowerGuard;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

/**
 * Client-facing egg switcher (Hostimet batch E).
 *
 * The actual move reuses the panel's ChangesServerEgg action, which resets
 * the startup command and Docker image to the new egg's defaults and carries
 * over variable values whose environment name still exists on the new egg
 * (when they still satisfy the new variable's rules). This service adds the
 * guards around it: a mapping preview, an offline/auto-stop check against
 * live Wings state, an optional backup started first, a chosen Docker image,
 * a Wings sync afterwards, and an activity log entry.
 *
 * Permission: the endpoints require `startup.update` (the server owner always
 * has it; a subuser needs it granted explicitly). Switching eggs changes the
 * startup command, image and variables, which is exactly what that
 * permission family controls.
 *
 * Server files are not touched by an egg change. A different egg may still
 * be incompatible with the existing files (different game, different file
 * layout), which the preview warnings call out.
 */
class EggChanger
{
    private const array ONLINE_STATES = ['running', 'starting', 'stopping'];

    public function __construct(
        private ChangesServerEgg $eggs,
        private ServerPowerGuard $powerGuard,
        private InitiatesBackups $backups,
    ) {}

    /**
     * Every egg the server could switch to, with the current one marked.
     * Tags are the grouping that replaced nests in panel v2.
     *
     * @return array{current_egg_id: int, image: string|null, startup: string|null, eggs: list<array<string, mixed>>}
     */
    public function index(Server $server): array
    {
        $eggs = Egg::query()->with('tags')->orderBy('name')->get();

        return [
            'current_egg_id' => $server->egg_id,
            'image' => $server->image,
            'startup' => $server->startup,
            'eggs' => array_values($eggs->map(fn (Egg $egg): array => $this->eggSummary($egg, $server))->all()),
        ];
    }

    /**
     * What switching to $egg would do to this server's variables.
     *
     * @return array{egg: array<string, mixed>, same_egg: bool, kept: list<array<string, mixed>>, defaults: list<array<string, mixed>>, reset: list<array<string, mixed>>, dropped: list<array<string, mixed>>, warnings: list<string>}
     */
    public function preview(Server $server, Egg $egg): array
    {
        $stored = $this->storedValues($server);
        $newVariables = $egg->variables()->orderBy('sort_order')->get();
        $newNames = $newVariables->map(fn (EggVariable $variable): string => $variable->env_variable)->all();

        $kept = [];
        $defaults = [];
        $reset = [];
        foreach ($newVariables as $variable) {
            $value = $stored[$variable->env_variable] ?? null;
            if ($value === null) {
                $defaults[] = $this->variableSummary($variable, $variable->default_value);
            } elseif (Validator::make(['value' => $value['value']], ['value' => $variable->rules])->fails()) {
                // The name survives but the stored value breaks the new
                // egg's rules, so the move resets it to the default.
                $reset[] = [
                    ...$this->variableSummary($variable, $variable->default_value),
                    'old_value' => $this->visibleValue($variable, $value['value']),
                ];
            } else {
                $kept[] = $this->variableSummary($variable, $this->visibleValue($variable, $value['value']));
            }
        }

        $dropped = [];
        foreach ($stored as $env => $value) {
            if (! in_array($env, $newNames, true)) {
                $dropped[] = [
                    'env_variable' => $env,
                    'name' => $value['name'],
                    'value' => $value['viewable'] ? $value['value'] : null,
                ];
            }
        }

        return [
            'egg' => $this->eggSummary($egg, $server),
            'same_egg' => $egg->id === $server->egg_id,
            'kept' => $kept,
            'defaults' => $defaults,
            'reset' => $reset,
            'dropped' => $dropped,
            'warnings' => $this->warnings($server, $egg, $dropped, $reset),
        ];
    }

    /**
     * Switch the server to $egg. The server is left offline afterwards so
     * the new startup/variables can be reviewed before the first start.
     *
     * @param  array{docker_image?: string|null, backup_first?: bool, auto_stop?: bool}  $options
     * @return array<string, mixed>
     *
     * @throws Throwable
     */
    public function switch(Server $server, Egg $egg, array $options = []): array
    {
        if ($egg->id === $server->egg_id) {
            throw new HttpException(422, 'This server already uses the '.$egg->name.' egg.');
        }

        $image = $options['docker_image'] ?? null;
        if ($image !== null && ! in_array($image, array_values($egg->docker_images ?? []), true)) {
            throw new HttpException(422, 'The chosen Docker image is not offered by the '.$egg->name.' egg.');
        }

        $preview = $this->preview($server, $egg);
        $oldEgg = $server->egg;

        $state = $this->powerGuard->currentState($server);
        $stopped = false;
        if (in_array($state, self::ONLINE_STATES, true)) {
            if (! ($options['auto_stop'] ?? false)) {
                throw new HttpException(409, 'The server is '.$state.'. Stop it first, or enable auto-stop, before changing its egg.');
            }
            $this->powerGuard->stopForInstall($server, 'the egg change');
            $stopped = true;
        }

        $backupId = null;
        if ($options['backup_first'] ?? false) {
            $backupId = $this->startBackup($server, $egg);
        }

        $server = $this->eggs->change($server, $egg, keepVariables: true);

        if ($image !== null && $image !== $server->image) {
            $server->forceFill(['image' => $image])->save();
        }

        $warnings = $preview['warnings'];
        try {
            Daemon::server($server)->sync();
        } catch (Throwable $exception) {
            $warnings[] = 'The egg was changed in the panel, but Wings could not be synced ('.$exception->getMessage().'). The new egg applies once Wings reconnects or the server is rebuilt from the admin area.';
        }

        Activity::event('server:settings.egg')
            ->subject($server)
            ->property(['old' => $oldEgg->name ?? 'previous egg', 'new' => $egg->name])
            ->log();

        return [
            'egg' => $this->eggSummary($egg, $server),
            'image' => $server->image,
            'startup' => $server->startup,
            'kept' => $preview['kept'],
            'defaults' => $preview['defaults'],
            'reset' => $preview['reset'],
            'dropped' => $preview['dropped'],
            'backup_id' => $backupId,
            'stopped' => $stopped,
            'warnings' => $warnings,
            'note' => 'The server was left offline. Check the startup variables, then start it when ready.',
        ];
    }

    /** @return array<string, mixed> */
    private function eggSummary(Egg $egg, Server $server): array
    {
        return [
            'id' => $egg->id,
            'name' => $egg->name,
            'description' => $egg->description,
            'tags' => $egg->relationLoaded('tags') ? $egg->tags->map(fn ($tag): string => $tag->name)->all() : [],
            'docker_images' => array_values($egg->docker_images ?? []),
            'startup' => $egg->startup,
            'current' => $egg->id === $server->egg_id,
        ];
    }

    /** @return array{env_variable: string, name: string, value: string|null} */
    private function variableSummary(EggVariable $variable, ?string $value): array
    {
        return [
            'env_variable' => $variable->env_variable,
            'name' => $variable->name,
            'value' => $value,
        ];
    }

    /** Values of variables users may not view are never echoed back. */
    private function visibleValue(EggVariable $variable, string $value): ?string
    {
        return $variable->user_viewable ? $value : null;
    }

    /**
     * Stored values keyed by environment name, with the old variable's
     * display name and viewability for the dropped list.
     *
     * @return array<string, array{value: string, name: string, viewable: bool}>
     */
    private function storedValues(Server $server): array
    {
        $values = [];
        $stored = ServerVariable::query()->where('server_id', $server->id)->with('variable')->get();
        foreach ($stored as $row) {
            $values[$row->variable->env_variable] = [
                'value' => (string) $row->variable_value,
                'name' => $row->variable->name,
                'viewable' => (bool) $row->variable->user_viewable,
            ];
        }

        return $values;
    }

    /**
     * @param  list<array<string, mixed>>  $dropped
     * @param  list<array<string, mixed>>  $reset
     * @return list<string>
     */
    private function warnings(Server $server, Egg $egg, array $dropped, array $reset): array
    {
        $warnings = [
            'Server files are not deleted or converted. If the '.$egg->name.' egg expects different files than the current egg, the server may not start until the files match — a reinstall or manual file changes may be needed.',
            'The startup command and Docker image reset to the '.$egg->name.' egg defaults.',
        ];

        if ($dropped !== []) {
            $warnings[] = count($dropped).' variable(s) do not exist on the new egg and will be removed: '.implode(', ', array_map(fn (mixed $env): string => is_scalar($env) ? (string) $env : '', array_column($dropped, 'env_variable'))).'.';
        }
        if ($reset !== []) {
            $warnings[] = count($reset).' kept variable value(s) break the new egg rules and will reset to their defaults: '.implode(', ', array_map(fn (mixed $env): string => is_scalar($env) ? (string) $env : '', array_column($reset, 'env_variable'))).'.';
        }
        if (($egg->docker_images ?? []) === []) {
            $warnings[] = 'The '.$egg->name.' egg offers no Docker images, so the current image ('.($server->image ?? 'none').') is kept.';
        }

        return $warnings;
    }

    /**
     * Start a backup before the switch. Egg changes do not modify files, so
     * the backup captures the pre-switch state even though it runs in the
     * background; its id is returned so the UI can point at it.
     */
    private function startBackup(Server $server, Egg $egg): string
    {
        if ($server->backup_limit <= 0) {
            throw new HttpException(422, 'This server has no backup slots (backup limit is 0), so a backup cannot be created first. Raise the limit or continue without a backup.');
        }
        if ($server->backups()->nonFailed()->count() >= $server->backup_limit) {
            throw new HttpException(422, 'All '.$server->backup_limit.' backup slot(s) are in use. Delete an old backup or continue without a backup.');
        }

        $backup = $this->backups->initiate($server, 'Before egg change to '.$egg->name);

        return $backup->uuid;
    }
}
