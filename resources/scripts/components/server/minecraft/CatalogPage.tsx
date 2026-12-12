import { useState, type ReactNode } from 'react';
import {
    Blocks,
    Download,
    ExternalLink,
    Info,
    Package,
    Puzzle,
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
    type CatalogHit,
    type CatalogType,
    type CatalogVersion,
    type InstalledItem,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { InfoStrip, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { ConfirmDialog, MinecraftPage } from './MinecraftShell';

const catalogIcons = { plugin: Puzzle, mod: Blocks, modpack: Package } satisfies Record<CatalogType, LucideIcon>;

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
    onDelete,
}: {
    items: InstalledItem[];
    loading: boolean;
    emptyText: string;
    deleting: boolean;
    onDelete: (item: InstalledItem) => void;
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
                {items.map((item) => (
                    <li key={item.name} className='flex items-center justify-between gap-3 px-5 py-3.5'>
                        <span className='min-w-0'>
                            <span className='block truncate text-sm font-medium text-foreground'>{item.name}</span>
                            <span className='block text-xs text-muted-foreground'>
                                {item.size === null ? '' : `${compact(item.size)}B`}
                                {item.modified_at ? ` · ${new Date(item.modified_at).toLocaleDateString()}` : ''}
                            </span>
                        </span>
                        <button
                            type='button'
                            aria-label={`Delete ${item.name}`}
                            className='rounded-lg border border-destructive/50 bg-destructive/15 p-2 text-destructive transition-colors hover:bg-destructive/25'
                            disabled={deleting}
                            onClick={() => onDelete(item)}
                        >
                            <Trash2 className='size-4' aria-hidden />
                        </button>
                    </li>
                ))}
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

function CatalogDialogs({
    selectedTitle,
    pendingInstall,
    pendingDelete,
    installing,
    deleting,
    onInstall,
    onDelete,
    onCancelInstall,
    onCancelDelete,
}: {
    selectedTitle: string;
    pendingInstall: CatalogVersion | null;
    pendingDelete: InstalledItem | null;
    installing: boolean;
    deleting: boolean;
    onInstall: (version: CatalogVersion) => void;
    onDelete: (item: InstalledItem) => void;
    onCancelInstall: () => void;
    onCancelDelete: () => void;
}) {
    return (
        <>
            {pendingInstall && (
                <ConfirmDialog
                    title={`Install ${selectedTitle} ${pendingInstall.version_number}?`}
                    message='Your mods folder will be replaced. A backup will be started first if your backup limit allows it.'
                    confirmLabel='Install modpack'
                    busy={installing}
                    onConfirm={() => onInstall(pendingInstall)}
                    onCancel={onCancelInstall}
                />
            )}
            {pendingDelete && (
                <ConfirmDialog
                    title={`Delete ${pendingDelete.name}?`}
                    message='The jar will be deleted from the server. Restart the server to apply.'
                    confirmLabel='Delete'
                    busy={deleting}
                    onConfirm={() => onDelete(pendingDelete)}
                    onCancel={onCancelDelete}
                />
            )}{' '}
        </>
    );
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
}: {
    type: CatalogType;
    noun: string;
    label: string;
    title: string;
    icon: LucideIcon;
    loaders: { value: string; label: string }[];
    defaultLoader: string;
    notice: ReactNode;
}) {
    const uuid = useCurrentServerUuid() ?? '';
    const [tab, setTab] = useState<'browse' | 'installed'>('browse');
    const [query, setQuery] = useState('');
    const [submitted, setSubmitted] = useState('');
    const [loader, setLoader] = useState(defaultLoader);
    const [gameVersion, setGameVersion] = useState('');
    const [selected, setSelected] = useState<CatalogHit | null>(null);
    const [pendingInstall, setPendingInstall] = useState<CatalogVersion | null>(null);
    const [pendingDelete, setPendingDelete] = useState<InstalledItem | null>(null);

    const search = useCatalogSearch(uuid, type, submitted, loader, gameVersion, tab === 'browse');
    const versions = useCatalogVersions(uuid, type, selected?.project_id ?? null, loader, gameVersion);
    const installed = useInstalled(uuid, type === 'modpack' ? 'mod' : type, tab === 'installed');
    const install = useInstallCatalog(uuid);
    const remove = useDeleteInstalled(uuid);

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
            },
            {
                onSuccess: (result) => {
                    if (type === 'modpack') {
                        toast.success(
                            `Modpack installed: ${result.installed_files} files. Restart the server to apply.`
                        );
                    } else {
                        toast.success(`Installed ${result.installed.join(', ')}. Restart the server to apply.`);
                    }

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
        if (type === 'modpack') {
            setPendingInstall(version);

            return;
        }

        runInstall(version);
    };

    const hits = search.data?.data ?? [];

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

            {tab === 'browse' && (
                <>
                    <form
                        className='mt-4 flex flex-wrap gap-3'
                        onSubmit={(event) => {
                            event.preventDefault();
                            setSubmitted(query.trim());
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

                    <CatalogResults
                        loading={search.isLoading}
                        error={search.isError}
                        hits={hits}
                        type={type}
                        noun={noun}
                        selected={selected}
                        onSelect={(hit) => setSelected(selected?.project_id === hit.project_id ? null : hit)}
                        versions={versions.data ?? []}
                        versionsLoading={versions.isLoading}
                        installing={install.isPending}
                        onInstall={doInstall}
                    />
                </>
            )}

            {tab === 'installed' && (
                <InstalledList
                    items={installed.data ?? []}
                    loading={installed.isLoading}
                    emptyText={
                        type === 'modpack' ? 'Nothing installed yet in the mods folder.' : 'Nothing installed yet.'
                    }
                    deleting={remove.isPending}
                    onDelete={(item) => setPendingDelete(item)}
                />
            )}

            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>{notice}</span>
            </InfoStrip>
            <CatalogDialogs
                selectedTitle={selected?.title ?? 'this modpack'}
                pendingInstall={pendingInstall}
                pendingDelete={pendingDelete}
                installing={install.isPending}
                deleting={remove.isPending}
                onInstall={runInstall}
                onDelete={(item) => {
                    remove.mutate(
                        { type: type === 'modpack' ? 'mod' : type, filename: item.name },
                        {
                            onSuccess: () => {
                                toast.success(`Deleted ${item.name}`);
                                setPendingDelete(null);
                            },
                        }
                    );
                }}
                onCancelInstall={() => setPendingInstall(null)}
                onCancelDelete={() => setPendingDelete(null)}
            />
        </MinecraftPage>
    );
}
