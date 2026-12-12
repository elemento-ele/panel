import { useEffect, useRef, useState } from 'react';
import {
    Blocks,
    Box,
    Combine,
    Cpu,
    Droplets,
    FileText,
    Fish,
    Gauge,
    Info,
    Layers,
    Network,
    Puzzle,
    Server,
    WavesHorizontal,
    type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    useInstallSoftware,
    useSoftware,
    useSoftwareBuilds,
    useSoftwareVersions,
    type InstallStatus,
    type Software,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { InfoStrip, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { ConfirmDialog, MinecraftPage } from './MinecraftShell';

/** One proper SVG glyph per server software, instead of a letter chip. */
const softwareIcons = {
    purpur: Blocks,
    pufferfish: Fish,
    paper: FileText,
    spigot: Droplets,
    vanilla: Box,
    folia: Cpu,
    velocity: Gauge,
    waterfall: WavesHorizontal,
    bungeecord: Network,
    mohist: Puzzle,
    arclight: Combine,
} satisfies Record<string, LucideIcon>;

const selectClass =
    'w-full rounded-lg border border-border bg-input px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary/60';

function VersionPicker({
    item,
    versions,
    versionsLoading,
    versionsError,
    builds,
    version,
    build,
    onVersionChange,
    onBuildChange,
    installing,
    onInstall,
}: {
    item: Software;
    versions: { version: string; stable: boolean }[] | undefined;
    versionsLoading: boolean;
    versionsError: boolean;
    builds: { build: string; channel: string | null; date: string | null }[] | undefined;
    version: string;
    build: string;
    onVersionChange: (version: string) => void;
    onBuildChange: (build: string) => void;
    installing: boolean;
    onInstall: () => void;
}) {
    return (
        <div className='mt-4 space-y-3 border-t border-border pt-4'>
            {versionsLoading && <Spinner centered />}
            {versionsError && (
                <p className='text-sm text-muted-foreground'>
                    Could not reach the official {item.name} download API. Try again later.
                </p>
            )}
            {!versionsLoading && !versionsError && (
                <>
                    <select
                        aria-label='Version'
                        className={selectClass}
                        value={version}
                        onChange={(event) => onVersionChange(event.target.value)}
                    >
                        <option value=''>Select version</option>
                        {(versions ?? []).map((entry) => (
                            <option key={entry.version} value={entry.version}>
                                {entry.version}
                                {entry.stable ? '' : ' (unstable)'}
                            </option>
                        ))}
                    </select>
                    {version && (builds ?? []).length > 1 && (
                        <select
                            aria-label='Build'
                            className={selectClass}
                            value={build}
                            onChange={(event) => onBuildChange(event.target.value)}
                        >
                            <option value=''>Latest build</option>
                            {(builds ?? []).map((entry) => (
                                <option key={entry.build} value={entry.build}>
                                    Build {entry.build}
                                    {entry.channel ? ` · ${entry.channel}` : ''}
                                </option>
                            ))}
                        </select>
                    )}
                    <button
                        type='button'
                        className={cn(orangeButton, 'w-full')}
                        disabled={!version || installing}
                        onClick={onInstall}
                    >
                        {installing ? 'Installing…' : 'Install'}
                    </button>
                </>
            )}
        </div>
    );
}

function SoftwareCard({
    item,
    selected,
    onPick,
    versions,
    versionsLoading,
    versionsError,
    builds,
    version,
    build,
    onVersionChange,
    onBuildChange,
    installing,
    onInstall,
}: {
    item: Software;
    selected: boolean;
    onPick: () => void;
    versions: { version: string; stable: boolean }[] | undefined;
    versionsLoading: boolean;
    versionsError: boolean;
    builds: { build: string; channel: string | null; date: string | null }[] | undefined;
    version: string;
    build: string;
    onVersionChange: (version: string) => void;
    onBuildChange: (build: string) => void;
    installing: boolean;
    onInstall: () => void;
}) {
    const Glyph = softwareIcons[item.id as keyof typeof softwareIcons] ?? (item.proxy ? Network : Server);

    return (
        <div className={cn(glassCard, 'p-4')}>
            <div className='flex items-center gap-4'>
                <span className='flex size-11 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary [&_svg]:size-5'>
                    <Glyph aria-hidden />
                </span>
                <span className='min-w-0 flex-1'>
                    <span className='block truncate font-semibold text-foreground'>
                        {item.name}
                        {item.proxy && (
                            <span className='ml-2 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-primary'>
                                Proxy
                            </span>
                        )}
                    </span>
                    <span className='block truncate text-xs text-muted-foreground'>{item.description}</span>
                </span>
                <button
                    type='button'
                    className={selected ? orangeButton : darkButton}
                    disabled={!item.available}
                    title={item.available ? undefined : (item.reason ?? 'Not available')}
                    onClick={onPick}
                >
                    Browse
                </button>
            </div>
            {item.reason && <p className='mt-3 text-xs text-muted-foreground'>{item.reason}</p>}
            {selected && (
                <VersionPicker
                    item={item}
                    versions={versions}
                    versionsLoading={versionsLoading}
                    versionsError={versionsError}
                    builds={builds}
                    version={version}
                    build={build}
                    onVersionChange={onVersionChange}
                    onBuildChange={onBuildChange}
                    installing={installing}
                    onInstall={onInstall}
                />
            )}
        </div>
    );
}

function CurrentLine({
    meta,
}: {
    meta: {
        current_jar: string;
        current_software: string | null;
        current_version: string | null;
        game_version: string | null;
    };
}) {
    return (
        <>
            {' '}
            Current jar: <span className='text-foreground'>{meta.current_jar}</span>
            {meta.current_software && (
                <>
                    {' '}
                    · Current: {meta.current_software} {meta.current_version}
                </>
            )}
            {meta.game_version && <> · Minecraft {meta.game_version}</>}
        </>
    );
}

function installMessage(selected: Software, version: string, build: string, jar: string, noBackup: boolean): string {
    const backup = noBackup
        ? 'Your backup limit is 0, so NO backup will be made before replacing the jar.'
        : 'A backup will be started first.';
    const proxy = selected.proxy
        ? ' This is proxy software, not a game server — it will not host a world by itself.'
        : '';
    const buildTools =
        selected.id === 'spigot'
            ? ' Spigot has no official jar, so it is compiled with BuildTools — this takes 10–30 minutes. Your server keeps running while it compiles, then stops briefly for the swap.'
            : '';

    return `Install ${selected.name} ${version}${build ? ` build ${build}` : ''}? It replaces your current server jar (${jar}). ${backup} If the server is online it will be stopped for the swap and restarted after.${proxy}${buildTools}`;
}

function useInstallFlow(
    uuid: string,
    selected: Software | null,
    version: string,
    build: string,
    meta: { current_jar: string; backup_limit: number | null; install_status?: InstallStatus | null } | undefined,
    onInstalled: () => void,
    onPoll: () => void
) {
    const noBackup = meta?.backup_limit !== null && meta?.backup_limit !== undefined && meta.backup_limit <= 0;
    const confirmMessage = selected
        ? installMessage(selected, version, build, meta?.current_jar ?? 'server.jar', noBackup)
        : '';
    const install = useInstallSoftware(uuid);
    const [confirming, setConfirming] = useState(false);
    const [waiting, setWaiting] = useState(false);
    const waitingSince = useRef<string | null>(null);
    const callbacks = useRef({ onInstalled, onPoll });

    callbacks.current = { onInstalled, onPoll };

    // Install runs as a queued job; poll status until done/error so the
    // result toast reflects the real swap, not just the queue acceptance.
    useEffect(() => {
        if (!waiting) {
            return;
        }

        const timer = setInterval(() => callbacks.current.onPoll(), 3000);

        return () => clearInterval(timer);
    }, [waiting]);

    useEffect(() => {
        if (!waiting) {
            return;
        }

        const status = meta?.install_status;

        if (!status || (waitingSince.current && status.updated_at && status.updated_at < waitingSince.current)) {
            return;
        }

        if (status.state === 'done') {
            setWaiting(false);
            toast.success(status.message ?? 'Installed. Restart the server to apply.');
            if (status.warning) {
                toast.warning(status.warning);
            }

            callbacks.current.onInstalled();
        } else if (status.state === 'error') {
            setWaiting(false);
            toast.error(`Install failed: ${status.message ?? 'unknown error'}`);
        }
    }, [waiting, meta?.install_status]);

    const doInstall = () => {
        if (!selected || !version) {
            toast.error('Select a version first.');

            return;
        }

        setConfirming(true);
    };

    const confirmInstall = () => {
        if (!selected || !version) {
            setConfirming(false);

            return;
        }

        const name = selected.name;

        toast.info(
            selected.id === 'spigot'
                ? `Compiling Spigot ${version} with BuildTools… this takes 10–30 minutes.`
                : `Installing ${name} ${version}… downloading the official jar, this can take a minute.`
        );
        install.mutate(
            { software: selected.id, version, build: build || undefined, backup: true, confirm: true },
            {
                onSuccess: () => {
                    setConfirming(false);
                    waitingSince.current = new Date().toISOString();
                    setWaiting(true);
                    callbacks.current.onPoll();
                },
                onError: (error) => {
                    setConfirming(false);
                    toast.error(`Install failed: ${error.message}`);
                },
            }
        );
    };

    return {
        confirming,
        setConfirming,
        doInstall,
        confirmInstall,
        installing: install.isPending || waiting,
        noBackup,
        confirmMessage,
    };
}

function SoftwareGrid({
    software,
    selected,
    versions,
    builds,
    version,
    build,
    installing,
    onPick,
    onVersionChange,
    onBuildChange,
    onInstall,
}: {
    software: ReturnType<typeof useSoftware>;
    selected: Software | null;
    versions: ReturnType<typeof useSoftwareVersions>;
    builds: ReturnType<typeof useSoftwareBuilds>;
    version: string;
    build: string;
    installing: boolean;
    onPick: (item: Software) => void;
    onVersionChange: (value: string) => void;
    onBuildChange: (value: string) => void;
    onInstall: () => void;
}) {
    return (
        <>
            {software.isLoading && (
                <div className='py-16'>
                    <Spinner centered size='large' />
                </div>
            )}
            {software.isError && (
                <div className={cn(glassCard, 'px-6 py-14 text-center text-sm text-muted-foreground')}>
                    Could not load the software list. Try again in a moment.
                </div>
            )}
            {!software.isLoading && !software.isError && (
                <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
                    {(software.data?.data ?? []).map((item) => (
                        <SoftwareCard
                            key={item.id}
                            item={item}
                            selected={selected?.id === item.id}
                            onPick={() => onPick(item)}
                            versions={versions.data}
                            versionsLoading={versions.isLoading}
                            versionsError={versions.isError}
                            builds={builds.data}
                            version={version}
                            build={build}
                            onVersionChange={onVersionChange}
                            onBuildChange={onBuildChange}
                            installing={installing}
                            onInstall={onInstall}
                        />
                    ))}
                </div>
            )}
        </>
    );
}

function useSoftwarePicker() {
    const [selected, setSelected] = useState<Software | null>(null);
    const [version, setVersion] = useState('');
    const [build, setBuild] = useState('');

    const pick = (item: Software) => {
        setSelected(selected?.id === item.id ? null : item);
        setVersion('');
        setBuild('');
    };

    return { selected, setSelected, version, setVersion, build, setBuild, pick };
}

export default function VersionsPage() {
    const uuid = useCurrentServerUuid() ?? '';
    const software = useSoftware(uuid);
    const { selected, setSelected, version, setVersion, build, setBuild, pick } = useSoftwarePicker();
    const versions = useSoftwareVersions(uuid, selected?.id ?? null);
    const builds = useSoftwareBuilds(uuid, selected?.id ?? null, version || null);

    const { confirming, setConfirming, doInstall, confirmInstall, installing, noBackup, confirmMessage } =
        useInstallFlow(
            uuid,
            selected,
            version,
            build,
            software.data?.meta,
            () => setSelected(null),
            () => void software.refetch()
        );

    return (
        <MinecraftPage label='Minecraft versions' title='Versions' icon={Layers}>
            <p className='-mt-3 mb-5 text-sm text-muted-foreground'>
                Choose your server software.
                {software.data && <CurrentLine meta={software.data.meta} />}
            </p>
            <SoftwareGrid
                software={software}
                selected={selected}
                versions={versions}
                builds={builds}
                version={version}
                build={build}
                installing={installing}
                onPick={pick}
                onVersionChange={(value) => {
                    setVersion(value);
                    setBuild('');
                }}
                onBuildChange={setBuild}
                onInstall={doInstall}
            />
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    Jars come from each project&apos;s official download API and replace your server jar after a backup
                    starts. If the server is online it is stopped for the swap and restarted after; Spigot is compiled
                    with BuildTools (10–30 minutes). Proxy software (Velocity, Waterfall, BungeeCord) does not host a
                    world by itself.
                </span>
            </InfoStrip>
            {confirming && selected && (
                <ConfirmDialog
                    title={`Install ${selected.name} ${version}?`}
                    message={confirmMessage}
                    confirmLabel={noBackup ? 'Install without backup' : 'Install'}
                    busy={installing}
                    onConfirm={confirmInstall}
                    onCancel={() => setConfirming(false)}
                />
            )}
        </MinecraftPage>
    );
}
