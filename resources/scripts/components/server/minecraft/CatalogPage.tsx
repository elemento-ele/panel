import { useState, type ReactNode } from 'react';
import {
    Blocks,
    Database,
    Download,
    ExternalLink,
    Info,
    Package,
    Palette,
    Puzzle,
    RefreshCw,
    Search,
    Star,
    Trash2,
    type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import {
    useCatalogSearch,
    useCatalogVersions,
    useInstalled,
    useDeleteInstalled,
    useInstallCatalog,
    useInstallUpdates,
    useUpdateInstalled,
    type CatalogHit,
    type CatalogType,
    type PowerNote,
    type CatalogVersion,
    type InstalledItem,
    type UpdateCheck,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { InfoStrip, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { ConfirmDialog, MinecraftPage } from './MinecraftShell';

const catalogIcons = {
    plugin: Puzzle,
    mod: Blocks,
    modpack: Package,
    datapack: Database,
    resourcepack: Palette,
} satisfies Record<CatalogType, LucideIcon>;

const compact = (value: number) =>
    new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(value);

const selectClass =
    'rounded-lg border border-border bg-input px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary/60';

function VersionList({
    versions,
    loading,
    installing,
    onInstall,
}: {
    versions: CatalogVersion[];
    loading: boolean;
    installing: boolean;
    onInstall: (version: CatalogVersion) => void;
}) {
    if (loading) {
        return <Spinner centered />;
    }

    if (versions.length === 0) {
        return <p className='text-sm text-muted-foreground'>No compatible versions for this loader / game version.</p>;
    }

    return (
        <ul className='space-y-2'>
            {versions.slice(0, 8).map((version) => (
                <li key={version.id} className='flex items-center justify-between gap-3 text-sm'>
                    <span className='min-w-0'>
                        <span className='block truncate font-medium text-foreground'>
                            {version.version_number}
                            {version.version_type !== 'release' && ` (${version.version_type})`}
                        </span>
                        <span className='block truncate text-xs text-muted-foreground'>
                            {version.loaders.join(', ')} · {version.game_versions.slice(0, 3).join(', ')}
                            {!version.server_safe && ' · client-only'}
                        </span>
                    </span>
                    <button
                        type='button'
                        className={darkButton}
                        disabled={!version.server_safe || installing}
                        title={version.server_safe ? undefined : 'Client-only: cannot run on a server'}
                        onClick={() => onInstall(version)}
                    >
                        {installing ? 'Installing…' : 'Install'}
                    </button>
                </li>
            ))}
        </ul>
    );
}

function HitCard({
    hit,
    type,
    selected,
    onSelect,
    children,
}: {
    hit: CatalogHit;
    type: CatalogType;
    selected: boolean;
    onSelect: () => void;
    children: ReactNode;
}) {
    const Glyph = catalogIcons[type];

    return (
        <div className={cn(glassCard, 'flex flex-col p-5')}>
            <div className='flex items-start gap-3.5'>
                {hit.icon_url ? (
                    <img
                        src={hit.icon_url}
                        alt=''
                        className='size-14 shrink-0 rounded-lg border border-border object-cover'
                    />
                ) : (
                    <span className='flex size-14 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary [&_svg]:size-6'>
                        <Glyph aria-hidden />
                    </span>
                )}
                <div className='min-w-0 flex-1'>
                    <p className='flex items-center gap-1.5 font-semibold text-foreground'>
                        <span className='truncate'>{hit.title}</span>
                        <a
                            href={`https://modrinth.com/${type}/${hit.slug}`}
                            target='_blank'
                            rel='noreferrer'
                            aria-label={`Open ${hit.title} on Modrinth`}
                            className='shrink-0 text-muted-foreground hover:text-primary'
                        >
                            <ExternalLink className='size-3.5' aria-hidden />
                        </a>
                    </p>
                    <p className='text-xs text-muted-foreground'>By {hit.author}</p>
                </div>
            </div>
            <p className='mt-3 line-clamp-2 flex-1 text-sm text-muted-foreground'>{hit.description}</p>
            {hit.date_modified && (
                <p className='mt-3 text-xs text-muted-foreground'>
                    Last updated {new Date(hit.date_modified).toLocaleDateString()}
                </p>
            )}
            <div className='mt-4 flex items-center justify-between gap-3'>
                <span className='flex items-center gap-3 text-xs text-muted-foreground'>
                    <span className='flex items-center gap-1'>
                        <Download className='size-3.5' aria-hidden /> {compact(hit.downloads)}
                    </span>
                    <span className='flex items-center gap-1'>
                        <Star className='size-3.5' aria-hidden /> {compact(hit.follows)}
                    </span>
                </span>
                <button type='button' className={orangeButton} onClick={onSelect}>
                    Select version
                </button>
            </div>
            {selected && <div className='mt-4 border-t border-border pt-3'>{children}</div>}
        </div>
    );
}

function InstalledList({
    items,
    loading,
    emptyText,
    deleting,
    updates,
    updating,
    onDelete,
    onUpdate,
}: {
    items: InstalledItem[];
    loading: boolean;
    emptyText: string;
    deleting: boolean;
    updates: Map<string, UpdateCheck>;
    updating: boolean;
    onDelete: (item: InstalledItem) => void;
    onUpdate: (item: InstalledItem, check: UpdateCheck) => void;
}) {
    if (loading) {
        return (
            <div className={cn(glassCard, 'mt-4 py-14')}>
                <Spinner centered size='large' />
            </div>
        );
    }

    if (items.length === 0) {
        return (
            <div className={cn(glassCard, 'mt-4 px-6 py-14 text-center text-sm text-muted-foreground')}>
                {emptyText}
            </div>
        );
    }

    return (
        <div className={cn(glassCard, 'mt-4')}>
            <ul className='divide-y divide-border'>
                {items.map((item) => {
                    const check = updates.get(item.name);

                    return (
                        <li key={item.name} className='flex items-center justify-between gap-3 px-5 py-3.5'>
                            <span className='min-w-0'>
                                <span className='flex flex-wrap items-center gap-2'>
                                    <span className='truncate text-sm font-medium text-foreground'>{item.name}</span>
                                    {check?.update_available && (
                                        <span className='rounded-md border border-primary/40 bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary'>
                                            Update available
                                            {check.latest_version_number ? `: ${check.latest_version_number}` : ''}
                                        </span>
                                    )}
                                </span>
                                <span className='block text-xs text-muted-foreground'>
                                    {item.tracked
                                        ? `Version ${item.version_number ?? 'unknown'}${item.project_title ? ` · ${item.project_title}` : ''}`
                                        : 'Version unknown — not installed through the panel'}
                                    {item.size === null ? '' : ` · ${compact(item.size)}B`}
                                    {item.modified_at ? ` · ${new Date(item.modified_at).toLocaleDateString()}` : ''}
                                </span>
                            </span>
                            <span className='flex shrink-0 items-center gap-2'>
                                {check?.update_available && (
                                    <button
                                        type='button'
                                        className={darkButton}
                                        disabled={updating}
                                        onClick={() => onUpdate(item, check)}
                                    >
                                        <RefreshCw className='size-3.5' aria-hidden />{' '}
                                        {updating ? 'Updating…' : 'Update'}
                                    </button>
                                )}
                                <button
                                    type='button'
                                    aria-label={`Delete ${item.name}`}
                                    className='rounded-lg border border-destructive/50 bg-destructive/15 p-2 text-destructive transition-colors hover:bg-destructive/25'
                                    disabled={deleting}
                                    onClick={() => onDelete(item)}
                                >
                                    <Trash2 className='size-4' aria-hidden />
                                </button>
                            </span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function CatalogResults({
    loading,
    error,
    hits,
    type,
    noun,
    selected,
    onSelect,
    versions,
    versionsLoading,
    installing,
    onInstall,
}: {
    loading: boolean;
    error: boolean;
    hits: CatalogHit[];
    type: CatalogType;
    noun: string;
    selected: CatalogHit | null;
    onSelect: (hit: CatalogHit) => void;
    versions: CatalogVersion[];
    versionsLoading: boolean;
    installing: boolean;
    onInstall: (version: CatalogVersion) => void;
}) {
    return (
        <>
            {loading && (
                <div className='py-16'>
                    <Spinner centered size='large' />
                </div>
            )}
            {error && (
                <div className={cn(glassCard, 'mt-4 px-6 py-14 text-center text-sm text-muted-foreground')}>
                    Could not load the Modrinth catalog. Check the connection and try again.
                </div>
            )}
            {!loading && !error && (
                <div className='mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
                    {hits.map((hit) => (
                        <HitCard
                            key={hit.project_id}
                            hit={hit}
                            type={type}
                            selected={selected?.project_id === hit.project_id}
                            onSelect={() => onSelect(hit)}
                        >
                            <VersionList
                                versions={versions}
                                loading={versionsLoading}
                                installing={installing}
                                onInstall={onInstall}
                            />
                        </HitCard>
                    ))}
                    {hits.length === 0 && (
                        <div
                            className={cn(
                                glassCard,
                                'px-6 py-14 text-center text-sm text-muted-foreground md:col-span-2 xl:col-span-3'
                            )}
                        >
                            No {noun} found on Modrinth for that search.
                        </div>
                    )}
                </div>
            )}
        </>
    );
}

/**
 * Real Modrinth catalog page (Plugins / Mods / Modpacks designs): live search,
 * real versions, installs land on Wings through the panel backend.
 */

const installConfirmText = {
    modpack: {
        message: 'Your mods folder will be replaced. A backup will be started first if your backup limit allows it.',
        label: 'Install modpack',
    },
    datapack: {
        message:
            'The datapack zip will be downloaded into your world datapacks folder. Run /reload or restart the server to apply.',
        label: 'Install datapack',
    },
    resourcepack: {
        message:
            'This sets resource-pack in server.properties. Players download the pack when they join. Restart the server to apply.',
        label: 'Set resource pack',
    },
} satisfies Partial<Record<CatalogType, { message: string; label: string }>>;

function CatalogDialogs({
    type,
    selectedTitle,
    pendingInstall,
    pendingDelete,
    pendingUpdate,
    installing,
    deleting,
    updating,
    onInstall,
    onDelete,
    onUpdate,
    onCancelInstall,
    onCancelDelete,
    onCancelUpdate,
}: {
    type: CatalogType;
    selectedTitle: string;
    pendingInstall: CatalogVersion | null;
    pendingDelete: InstalledItem | null;
    pendingUpdate: { item: InstalledItem; check: UpdateCheck } | null;
    installing: boolean;
    deleting: boolean;
    updating: boolean;
    onInstall: (version: CatalogVersion) => void;
    onDelete: (item: InstalledItem) => void;
    onUpdate: (item: InstalledItem) => void;
    onCancelInstall: () => void;
    onCancelDelete: () => void;
    onCancelUpdate: () => void;
}) {
    const confirm =
        type in installConfirmText ? installConfirmText[type as keyof typeof installConfirmText] : undefined;

    return (
        <>
            {pendingInstall && confirm && (
                <ConfirmDialog
                    title={`Install ${selectedTitle} ${pendingInstall.version_number}?`}
                    message={confirm.message}
                    confirmLabel={confirm.label}
                    busy={installing}
                    onConfirm={() => onInstall(pendingInstall)}
                    onCancel={onCancelInstall}
                />
            )}
            {pendingDelete && (
                <ConfirmDialog
                    title={`Delete ${pendingDelete.name}?`}
                    message={
                        type === 'datapack'
                            ? 'The datapack will be deleted from your world. Run /reload or restart the server to apply.'
                            : 'The jar will be deleted from the server. Restart the server to apply.'
                    }
                    confirmLabel='Delete'
                    busy={deleting}
                    onConfirm={() => onDelete(pendingDelete)}
                    onCancel={onCancelDelete}
                />
            )}
            {pendingUpdate && (
                <ConfirmDialog
                    title={`Update ${pendingUpdate.item.name}?`}
                    message={`Version ${pendingUpdate.item.version_number ?? 'current'} will be replaced with ${pendingUpdate.check.latest_version_number ?? 'the latest compatible version'}. The download is checksum-verified, a backup is started first if your limit allows it, and the old file is restored if the swap fails. Restart the server to apply.`}
                    confirmLabel='Update'
                    busy={updating}
                    onConfirm={() => onUpdate(pendingUpdate.item)}
                    onCancel={onCancelUpdate}
                />
            )}
        </>
    );
}

type CatalogPageProps = {
    type: CatalogType;
    noun: string;
    label: string;
    title: string;
    icon: LucideIcon;
    loaders: { value: string; label: string }[];
    defaultLoader: string;
    notice: ReactNode;
    headerExtra?: ReactNode;
};

function installedTypeFor(type: CatalogType): 'plugin' | 'mod' | 'datapack' {
    if (type === 'modpack' || type === 'mod') {
        return 'mod';
    }

    return type === 'datapack' ? 'datapack' : 'plugin';
}

function powerSuffix(power: PowerNote | null): string {
    if (power?.restarted) {
        return ' The server was stopped for the install and started again.';
    }

    if (power?.note) {
        return ` ${power.note}`;
    }

    return ' Restart the server to apply.';
}

function installSuccessMessage(
    type: CatalogType,
    result: { installed: string[]; installed_files: number; power: PowerNote | null }
): string {
    switch (type) {
        case 'modpack':
            return `Modpack installed: ${result.installed_files} files.${powerSuffix(result.power)}`;
        case 'resourcepack':
            return `Resource pack set in server.properties.${powerSuffix(result.power)}`;
        case 'datapack':
            return `Installed ${result.installed.join(', ')}.${result.power?.restarted ? powerSuffix(result.power) : ' Run /reload or restart the server to apply.'}`;
        case 'plugin':
        case 'mod':
            return `Installed ${result.installed.join(', ')}.${powerSuffix(result.power)}`;
        default:
            return `Installed ${result.installed.join(', ')}.${powerSuffix(result.power)}`;
    }
}

/** Install / update / delete actions with their toasts and dialog state. */
function useCatalogActions(uuid: string, type: CatalogType, loader: string, gameVersion: string, requirePack: boolean) {
    const [selected, setSelected] = useState<CatalogHit | null>(null);
    const [pendingInstall, setPendingInstall] = useState<CatalogVersion | null>(null);
    const [pendingDelete, setPendingDelete] = useState<InstalledItem | null>(null);
    const [pendingUpdate, setPendingUpdate] = useState<{ item: InstalledItem; check: UpdateCheck } | null>(null);
    const install = useInstallCatalog(uuid);
    const remove = useDeleteInstalled(uuid);
    const update = useUpdateInstalled(uuid);

    const runInstall = (version: CatalogVersion) => {
        toast.info(`Installing ${selected?.title ?? 'project'} ${version.version_number}…`);
        install.mutate(
            {
                type,
                version_id: version.id,
                loader: loader || undefined,
                game_version: gameVersion || undefined,
                backup: true,
                confirm: type === 'modpack',
                require_resource_pack: type === 'resourcepack' ? requirePack : undefined,
            },
            {
                onSuccess: (result) => {
                    toast.success(installSuccessMessage(type, result));
                    for (const warning of result.warnings) {
                        toast.warning(warning);
                    }

                    setSelected(null);
                    setPendingInstall(null);
                },
                onError: (error) => {
                    setPendingInstall(null);
                    toast.error(`Install failed: ${error.message}`);
                },
            }
        );
    };

    const doInstall = (version: CatalogVersion) => {
        if (type === 'modpack' || type === 'datapack' || type === 'resourcepack') {
            setPendingInstall(version);

            return;
        }

        runInstall(version);
    };

    const runUpdate = (item: InstalledItem) => {
        update.mutate(
            {
                type: type === 'modpack' ? 'mod' : type,
                filename: item.name,
                loader: loader || undefined,
                game_version: gameVersion || undefined,
                backup: true,
            },
            {
                onSuccess: (result) => {
                    toast.success(`Updated to ${result.updated_to ?? 'latest'}.${powerSuffix(result.power)}`);
                    setPendingUpdate(null);
                },
                onError: (error) => {
                    setPendingUpdate(null);
                    toast.error(`Update failed: ${error.message}`);
                },
            }
        );
    };

    const runDelete = (item: InstalledItem) => {
        remove.mutate(
            { type: installedTypeFor(type), filename: item.name },
            {
                onSuccess: () => {
                    toast.success(`Deleted ${item.name}`);
                    setPendingDelete(null);
                },
            }
        );
    };

    return {
        selected,
        setSelected,
        pendingInstall,
        setPendingInstall,
        pendingDelete,
        setPendingDelete,
        pendingUpdate,
        setPendingUpdate,
        installing: install.isPending,
        deleting: remove.isPending,
        updating: update.isPending,
        runInstall,
        doInstall,
        runUpdate,
        runDelete,
    };
}

function CatalogBrowseForm({
    type,
    noun,
    loaders,
    loader,
    setLoader,
    gameVersion,
    setGameVersion,
    requirePack,
    setRequirePack,
    onSubmit,
}: {
    type: CatalogType;
    noun: string;
    loaders: { value: string; label: string }[];
    loader: string;
    setLoader: (value: string) => void;
    gameVersion: string;
    setGameVersion: (value: string) => void;
    requirePack: boolean;
    setRequirePack: (value: boolean) => void;
    onSubmit: (query: string) => void;
}) {
    const [query, setQuery] = useState('');

    return (
        <form
            className='mt-4 flex flex-wrap gap-3'
            onSubmit={(event) => {
                event.preventDefault();
                onSubmit(query.trim());
            }}
        >
            <label className='flex min-w-52 flex-1 items-center gap-2.5 rounded-lg border border-border bg-input px-3 py-2.5 focus-within:border-primary/60'>
                <Search className='size-4 shrink-0 text-muted-foreground' aria-hidden />
                <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={`Search for a ${noun.replace(/s$/, '')}`}
                    className='min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground'
                />
            </label>
            {loaders.length > 0 && (
                <select
                    aria-label='Loader'
                    className={selectClass}
                    value={loader}
                    onChange={(event) => setLoader(event.target.value)}
                >
                    <option value=''>Any loader</option>
                    {loaders.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
            )}
            {type === 'resourcepack' && (
                <label className='flex items-center gap-2 rounded-lg border border-border bg-input px-3 py-2.5 text-sm text-foreground'>
                    <input
                        type='checkbox'
                        checked={requirePack}
                        onChange={(event) => setRequirePack(event.target.checked)}
                        className='size-4 accent-primary'
                    />
                    Require pack (kick players who decline)
                </label>
            )}
            <input
                aria-label='Game version'
                className={cn(selectClass, 'w-36')}
                value={gameVersion}
                onChange={(event) => setGameVersion(event.target.value)}
                placeholder='MC version'
            />
            <button type='submit' className={darkButton}>
                Filters
            </button>
        </form>
    );
}

function CatalogInstalledTab({
    type,
    directory,
    items,
    loading,
    checkingUpdates,
    updates,
    deleting,
    updating,
    onDelete,
    onUpdate,
}: {
    type: CatalogType;
    directory: string | null;
    items: InstalledItem[];
    loading: boolean;
    checkingUpdates: boolean;
    updates: Map<string, UpdateCheck>;
    deleting: boolean;
    updating: boolean;
    onDelete: (item: InstalledItem) => void;
    onUpdate: (item: InstalledItem, check: UpdateCheck) => void;
}) {
    if (type === 'resourcepack') {
        return (
            <div className={cn(glassCard, 'mt-4 px-6 py-8 text-sm text-muted-foreground')}>
                The current server resource pack is shown above. Players download it when they join; restart the server
                after changing it.
            </div>
        );
    }

    return (
        <>
            {directory && (
                <p className='mt-4 text-xs text-muted-foreground'>
                    Folder: <span className='font-mono text-foreground'>{directory}</span>
                    {checkingUpdates ? ' · Checking Modrinth for updates…' : ''}
                </p>
            )}
            <InstalledList
                items={items}
                loading={loading}
                emptyText={type === 'modpack' ? 'Nothing installed yet in the mods folder.' : 'Nothing installed yet.'}
                deleting={deleting}
                updates={updates}
                updating={updating}
                onDelete={onDelete}
                onUpdate={onUpdate}
            />
        </>
    );
}

/** Catalog queries for the active tab. */
function useCatalogData(
    uuid: string,
    type: CatalogType,
    tab: 'browse' | 'installed',
    submitted: string,
    loader: string,
    gameVersion: string,
    selectedProject: string | null
) {
    const search = useCatalogSearch(uuid, type, submitted, loader, gameVersion, tab === 'browse');
    const versions = useCatalogVersions(uuid, type, selectedProject, loader, gameVersion);
    const installed = useInstalled(uuid, installedTypeFor(type), tab === 'installed' && type !== 'resourcepack');
    const updates = useInstallUpdates(
        uuid,
        type === 'modpack' ? 'mod' : type,
        loader,
        gameVersion,
        tab === 'installed' && type !== 'resourcepack'
    );

    return {
        search,
        versions,
        installed,
        checkingUpdates: updates.isLoading,
        updateMap: new Map((updates.data ?? []).map((check) => [check.filename, check])),
    };
}

export function CatalogPage({
    type,
    noun,
    label,
    title,
    icon,
    loaders,
    defaultLoader,
    notice,
    headerExtra,
}: CatalogPageProps) {
    const uuid = useCurrentServerUuid() ?? '';
    const [tab, setTab] = useState<'browse' | 'installed'>('browse');
    const [submitted, setSubmitted] = useState('');
    const [loader, setLoader] = useState(defaultLoader);
    const [gameVersion, setGameVersion] = useState('');
    const [requirePack, setRequirePack] = useState(false);
    const actions = useCatalogActions(uuid, type, loader, gameVersion, requirePack);

    const { search, versions, installed, checkingUpdates, updateMap } = useCatalogData(
        uuid,
        type,
        tab,
        submitted,
        loader,
        gameVersion,
        actions.selected?.project_id ?? null
    );

    return (
        <MinecraftPage label={label} title={title} icon={icon}>
            <div className='flex gap-6 border-b border-border'>
                {(
                    [
                        ['browse', `Browse ${noun}`],
                        ['installed', `Installed ${noun}`],
                    ] as const
                ).map(([id, text]) => (
                    <button
                        key={id}
                        type='button'
                        onClick={() => setTab(id)}
                        className={cn(
                            'cursor-pointer border-0 bg-transparent pb-3 text-sm font-semibold transition-colors',
                            tab === id ? 'hostimet-tab-active' : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        {text}
                    </button>
                ))}
            </div>

            {headerExtra}

            {tab === 'browse' && (
                <>
                    <CatalogBrowseForm
                        type={type}
                        noun={noun}
                        loaders={loaders}
                        loader={loader}
                        setLoader={setLoader}
                        gameVersion={gameVersion}
                        setGameVersion={setGameVersion}
                        requirePack={requirePack}
                        setRequirePack={setRequirePack}
                        onSubmit={setSubmitted}
                    />
                    <CatalogResults
                        loading={search.isLoading}
                        error={search.isError}
                        hits={search.data?.data ?? []}
                        type={type}
                        noun={noun}
                        selected={actions.selected}
                        onSelect={(hit) =>
                            actions.setSelected(actions.selected?.project_id === hit.project_id ? null : hit)
                        }
                        versions={versions.data ?? []}
                        versionsLoading={versions.isLoading}
                        installing={actions.installing}
                        onInstall={actions.doInstall}
                    />
                </>
            )}

            {tab === 'installed' && (
                <CatalogInstalledTab
                    type={type}
                    directory={installed.data?.directory ?? null}
                    items={installed.data?.items ?? []}
                    loading={installed.isLoading}
                    checkingUpdates={checkingUpdates}
                    updates={updateMap}
                    deleting={actions.deleting}
                    updating={actions.updating}
                    onDelete={actions.setPendingDelete}
                    onUpdate={(item, check) => actions.setPendingUpdate({ item, check })}
                />
            )}

            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>{notice}</span>
            </InfoStrip>
            <CatalogDialogs
                type={type}
                selectedTitle={actions.selected?.title ?? 'this project'}
                pendingInstall={actions.pendingInstall}
                pendingDelete={actions.pendingDelete}
                pendingUpdate={actions.pendingUpdate}
                installing={actions.installing}
                deleting={actions.deleting}
                updating={actions.updating}
                onInstall={actions.runInstall}
                onUpdate={actions.runUpdate}
                onCancelUpdate={() => actions.setPendingUpdate(null)}
                onDelete={actions.runDelete}
                onCancelInstall={() => actions.setPendingInstall(null)}
                onCancelDelete={() => actions.setPendingDelete(null)}
            />
        </MinecraftPage>
    );
}
