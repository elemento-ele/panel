import { useState } from 'react';
import { Info, Layers } from 'lucide-react';
import { toast } from 'sonner';
import {
    useInstallSoftware,
    useSoftware,
    useSoftwareBuilds,
    useSoftwareVersions,
    type Software,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { InfoStrip, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { MinecraftPage } from './MinecraftShell';

const selectClass =
    'w-full rounded-xl border border-border bg-input px-3 py-2.5 text-sm text-foreground outline-none backdrop-blur-md focus:border-primary/60';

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
    return (
        <div className={cn(glassCard, 'p-5')}>
            <div className='flex items-center gap-4'>
                <span className='flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/15 font-header text-sm font-bold text-primary'>
                    {item.name.slice(0, 1)}
                </span>
                <span className='min-w-0 flex-1'>
                    <span className='block truncate font-semibold text-foreground'>
                        {item.name}
                        {item.proxy && (
                            <span className='ml-2 rounded-full border border-primary/40 bg-primary/15 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-primary'>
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
            {!item.available && item.reason && <p className='mt-3 text-xs text-muted-foreground'>{item.reason}</p>}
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

export default function VersionsPage() {
    const uuid = useCurrentServerUuid() ?? '';
    const software = useSoftware(uuid);
    const [selected, setSelected] = useState<Software | null>(null);
    const [version, setVersion] = useState('');
    const [build, setBuild] = useState('');
    const versions = useSoftwareVersions(uuid, selected?.id ?? null);
    const builds = useSoftwareBuilds(uuid, selected?.id ?? null, version || null);
    const install = useInstallSoftware(uuid);

    const pick = (item: Software) => {
        setSelected(selected?.id === item.id ? null : item);
        setVersion('');
        setBuild('');
    };

    const doInstall = () => {
        if (!selected || !version) {
            return;
        }

        const proxyWarning = selected.proxy
            ? ' This is proxy software, not a game server — it will not host a world by itself.'
            : '';

        if (
            !window.confirm(
                `Install ${selected.name} ${version}${build ? ` build ${build}` : ''}? It replaces your current server jar (${software.data?.meta.current_jar ?? 'server.jar'}). A backup will be started first.${proxyWarning}`
            )
        ) {
            return;
        }

        install.mutate(
            { software: selected.id, version, build: build || undefined, backup: true, confirm: true },
            {
                onSuccess: (result) => {
                    toast.success(
                        `${selected.name} ${version} installed as ${String(result.jar)}. Restart the server to apply.`
                    );
                    setSelected(null);
                },
            }
        );
    };

    return (
        <MinecraftPage label='Minecraft versions' title='Versions' icon={Layers}>
            <p className='-mt-3 mb-5 text-sm text-muted-foreground'>
                Choose your server software.
                {software.data && <CurrentLine meta={software.data.meta} />}
            </p>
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
                            onPick={() => pick(item)}
                            versions={versions.data}
                            versionsLoading={versions.isLoading}
                            versionsError={versions.isError}
                            builds={builds.data}
                            version={version}
                            build={build}
                            onVersionChange={(value) => {
                                setVersion(value);
                                setBuild('');
                            }}
                            onBuildChange={setBuild}
                            installing={install.isPending}
                            onInstall={doInstall}
                        />
                    ))}
                </div>
            )}
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    Jars come from each project&apos;s official download API and replace your server jar after a backup
                    starts. Restart the server to apply. Proxy software (Velocity, Waterfall, BungeeCord) does not host
                    a world by itself.
                </span>
            </InfoStrip>
        </MinecraftPage>
    );
}
