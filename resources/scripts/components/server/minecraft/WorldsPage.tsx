import { useRef, useState } from 'react';
import { History, Info, Map, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import {
    useDeletePreviousWorld,
    useInstalled,
    useInstallWorldFile,
    useInstallWorldUrl,
    useRestorePreviousWorld,
    useRestoreWorldBackup,
    useWorldRollbacks,
    type InstalledItem,
    type PowerNote,
    type PreviousWorld,
    type WorldBackup,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import { useUploadFiles } from '@/api/server/files/queries';
import Spinner from '@/components/elements/Spinner';
import { InfoStrip, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { ConfirmDialog, MinecraftPage } from './MinecraftShell';

const inputClass =
    'min-w-0 flex-1 rounded-lg border border-border bg-input px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60';

function InstalledWorlds({ loading, worlds }: { loading: boolean; worlds: InstalledItem[] }) {
    return (
        <div className={cn(glassCard, 'mt-4')}>
            {loading && (
                <div className='py-14'>
                    <Spinner centered size='large' />
                </div>
            )}
            {!loading && worlds.length === 0 && (
                <p className='px-6 py-14 text-center text-sm text-muted-foreground'>
                    No world folders found yet. Start the server once or install a world.
                </p>
            )}
            {!loading && worlds.length > 0 && (
                <ul className='divide-y divide-border'>
                    {worlds.map((world) => (
                        <li key={world.name} className='flex items-center justify-between gap-3 px-5 py-3.5'>
                            <span className='flex items-center gap-3'>
                                <Map className='size-4 text-primary' aria-hidden />
                                <span className='text-sm font-medium text-foreground'>{world.name}</span>
                            </span>
                            {world.modified_at && (
                                <span className='text-xs text-muted-foreground'>
                                    {new Date(world.modified_at).toLocaleDateString()}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

function powerSuffix(power: PowerNote | null): string {
    if (power?.restarted) {
        return ' The server was stopped for the install and started again.';
    }

    if (power?.note) {
        return ` ${power.note}`;
    }

    return ' Restart the server to load it.';
}

function formatBytes(bytes: number): string {
    if (bytes <= 0) {
        return '';
    }

    const units = ['B', 'KiB', 'MiB', 'GiB'];
    const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));

    return `${(bytes / 1024 ** index).toFixed(1)} ${units[index]}`;
}

function PreviousWorldsList({
    loading,
    previous,
    busy,
    onRestore,
    onDelete,
}: {
    loading: boolean;
    previous: PreviousWorld[];
    busy: boolean;
    onRestore: (world: PreviousWorld) => void;
    onDelete: (world: PreviousWorld) => void;
}) {
    if (loading) {
        return (
            <div className='py-10'>
                <Spinner centered />
            </div>
        );
    }

    if (previous.length === 0) {
        return (
            <p className='px-5 py-8 text-center text-sm text-muted-foreground'>
                No previous worlds yet. Installing a world keeps the old one here.
            </p>
        );
    }

    return (
        <ul className='divide-y divide-border'>
            {previous.map((world) => (
                <li key={world.name} className='flex flex-wrap items-center gap-3 px-5 py-3.5'>
                    <Map className='size-4 shrink-0 text-primary' aria-hidden />
                    <span className='min-w-0 flex-1'>
                        <span className='block truncate text-sm font-medium text-foreground'>{world.name}</span>
                        {world.saved_at && (
                            <span className='block text-xs text-muted-foreground'>
                                Saved {new Date(world.saved_at).toLocaleString()}
                            </span>
                        )}
                    </span>
                    <button type='button' className={darkButton} disabled={busy} onClick={() => onDelete(world)}>
                        <Trash2 className='size-4' aria-hidden />
                    </button>
                    <button type='button' className={orangeButton} disabled={busy} onClick={() => onRestore(world)}>
                        Restore
                    </button>
                </li>
            ))}
        </ul>
    );
}

function BackupsList({
    loading,
    backups,
    busy,
    onRestore,
}: {
    loading: boolean;
    backups: WorldBackup[];
    busy: boolean;
    onRestore: (backup: WorldBackup) => void;
}) {
    if (!loading && backups.length === 0) {
        return <p className='px-5 py-8 text-center text-sm text-muted-foreground'>No completed backups yet.</p>;
    }

    return (
        <ul className='divide-y divide-border'>
            {backups.map((backup) => (
                <li key={backup.uuid} className='flex flex-wrap items-center gap-3 px-5 py-3.5'>
                    <span className='min-w-0 flex-1'>
                        <span className='block truncate text-sm font-medium text-foreground'>{backup.name}</span>
                        <span className='block text-xs text-muted-foreground'>
                            {backup.created_at ? new Date(backup.created_at).toLocaleString() : ''}
                            {backup.bytes > 0 ? ` · ${formatBytes(backup.bytes)}` : ''}
                        </span>
                    </span>
                    <button type='button' className={darkButton} disabled={busy} onClick={() => onRestore(backup)}>
                        Restore backup
                    </button>
                </li>
            ))}
        </ul>
    );
}

function RollbackSection({ uuid }: { uuid: string }) {
    const rollbacks = useWorldRollbacks(uuid, true);
    const restore = useRestorePreviousWorld(uuid);
    const restoreBackup = useRestoreWorldBackup(uuid);
    const deletePrevious = useDeletePreviousWorld(uuid);
    const [pendingWorld, setPendingWorld] = useState<PreviousWorld | null>(null);
    const [pendingBackup, setPendingBackup] = useState<WorldBackup | null>(null);
    const [pendingDelete, setPendingDelete] = useState<PreviousWorld | null>(null);
    const [deleteCurrentAfter, setDeleteCurrentAfter] = useState(false);
    const busy = restore.isPending || restoreBackup.isPending || deletePrevious.isPending;
    const previous = rollbacks.data?.previous ?? [];
    const backups = rollbacks.data?.backups ?? [];

    return (
        <div className='mt-4 space-y-4'>
            <div className={cn(glassCard)}>
                <p className='flex items-center gap-2 px-5 pt-4 font-semibold text-foreground'>
                    <History className='size-4 text-primary' aria-hidden />
                    Previous worlds
                </p>
                <p className='px-5 pb-2 text-sm text-muted-foreground'>
                    World folders moved aside by earlier world installs. Restoring stops the server, starts a backup,
                    moves your current world aside, then restarts the server if it was online.
                </p>
                <PreviousWorldsList
                    loading={rollbacks.isLoading}
                    previous={previous}
                    busy={busy}
                    onRestore={setPendingWorld}
                    onDelete={setPendingDelete}
                />
                <label className='flex items-center gap-2.5 px-5 py-4 text-sm text-muted-foreground'>
                    <input
                        type='checkbox'
                        checked={deleteCurrentAfter}
                        onChange={(event) => setDeleteCurrentAfter(event.target.checked)}
                        className='size-4 accent-primary'
                    />
                    Delete the current world after restoring instead of keeping it as a previous world
                </label>
            </div>

            <div className={cn(glassCard)}>
                <p className='px-5 pt-4 font-semibold text-foreground'>Panel backups</p>
                <p className='px-5 pb-2 text-sm text-muted-foreground'>
                    Restoring a backup replaces all server files, not just the world. The server is stopped first and
                    stays stopped until you start it after the restore finishes.
                </p>
                <BackupsList loading={rollbacks.isLoading} backups={backups} busy={busy} onRestore={setPendingBackup} />
            </div>

            {pendingWorld && (
                <ConfirmDialog
                    title='Restore this world?'
                    message={`Restore ${pendingWorld.name}? A backup will be started first, your current world will be ${
                        deleteCurrentAfter ? 'deleted after the restore' : 'kept as a previous world'
                    }, and the server will be stopped for the swap and restarted if it was online.`}
                    confirmLabel='Restore world'
                    busy={busy}
                    onConfirm={() => {
                        const world = pendingWorld;

                        setPendingWorld(null);
                        toast.info('Restoring world…');
                        restore.mutate(
                            {
                                folder: world.name,
                                backup: true,
                                delete_current_after: deleteCurrentAfter,
                                confirm: true,
                            },
                            {
                                onSuccess: (result) =>
                                    toast.success(`World restored as ${result.world}.${powerSuffix(result.power)}`),
                                onError: (error) => toast.error(`World restore failed: ${error.message}`),
                            }
                        );
                    }}
                    onCancel={() => setPendingWorld(null)}
                />
            )}
            {pendingBackup && (
                <ConfirmDialog
                    title='Restore this backup?'
                    message={`Restore "${pendingBackup.name}"? This replaces ALL server files. A fresh backup will be started first if your limit allows, the server will be stopped, and you start it manually when the restore finishes.`}
                    confirmLabel='Restore backup'
                    busy={busy}
                    onConfirm={() => {
                        const backup = pendingBackup;

                        setPendingBackup(null);
                        toast.info('Starting backup restore…');
                        restoreBackup.mutate(
                            { backup_uuid: backup.uuid, backup: true, confirm: true },
                            {
                                onSuccess: (result) =>
                                    toast.success(
                                        `Restore of "${result.backup}" started. Start the server manually when it finishes.`
                                    ),
                                onError: (error) => toast.error(`Backup restore failed: ${error.message}`),
                            }
                        );
                    }}
                    onCancel={() => setPendingBackup(null)}
                />
            )}
            {pendingDelete && (
                <ConfirmDialog
                    title='Delete this previous world?'
                    message={`Delete ${pendingDelete.name} permanently? This cannot be undone.`}
                    confirmLabel='Delete world'
                    busy={busy}
                    onConfirm={() => {
                        const world = pendingDelete;

                        setPendingDelete(null);
                        deletePrevious.mutate(world.name, {
                            onSuccess: () => toast.success(`Deleted ${world.name}`),
                            onError: (error) => toast.error(`Delete failed: ${error.message}`),
                        });
                    }}
                    onCancel={() => setPendingDelete(null)}
                />
            )}
        </div>
    );
}

function WorldsTabs({
    tab,
    onChange,
}: {
    tab: 'install' | 'installed' | 'rollback';
    onChange: (tab: 'install' | 'installed' | 'rollback') => void;
}) {
    return (
        <div className='flex gap-6 border-b border-border'>
            {(
                [
                    ['install', 'Install world'],
                    ['installed', 'Installed worlds'],
                    ['rollback', 'Rollback'],
                ] as const
            ).map(([id, text]) => (
                <button
                    key={id}
                    type='button'
                    onClick={() => onChange(id)}
                    className={cn(
                        'cursor-pointer border-0 bg-transparent pb-3 text-sm font-semibold transition-colors',
                        tab === id ? 'hostimet-tab-active' : 'text-muted-foreground hover:text-foreground'
                    )}
                >
                    {text}
                </button>
            ))}
        </div>
    );
}

/**
 * Worlds has no honest public catalog (Modrinth has no world project type),
 * so this page installs a real world zip from a URL or an upload instead of
 * faking a browse list. The backend validates level.dat, backs up, and moves
 * the old world folder aside before swapping.
 */
function useWorldInstall(uuid: string, onInstalled: () => void) {
    const [url, setUrl] = useState('');
    const [pending, setPending] = useState<(() => void) | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const installUrl = useInstallWorldUrl(uuid);
    const installFile = useInstallWorldFile(uuid);
    const upload = useUploadFiles();

    const runInstallFromUrl = () => {
        setPending(null);
        toast.info('Installing world from URL…');
        installUrl.mutate(
            { url, backup: true, confirm: true },
            {
                onSuccess: (result) => {
                    toast.success(`World installed as ${String(result.world)}.${powerSuffix(result.power)}`);
                    setUrl('');
                    onInstalled();
                },
                onError: (error) => toast.error(`World install failed: ${error.message}`),
            }
        );
    };

    const installFromUrl = () => {
        if (!url.startsWith('https://')) {
            toast.error('World URL must start with https:// and point to a .zip file.');

            return;
        }

        setPending(() => runInstallFromUrl);
    };

    const runInstallFromFile = (file: File) => {
        setPending(null);
        toast.info('Uploading and installing world…');
        upload.mutate(
            {
                uuid,
                directory: '/',
                files: [file],
                callbacks: {
                    onFileQueued: () => {},
                    onFileProgress: () => {},
                    onFileSettled: () => {},
                },
            },
            {
                onSuccess: (summary) => {
                    if (summary.uploaded.length === 0) {
                        toast.error('Upload failed, so the world was not installed.');

                        return;
                    }

                    installFile.mutate(
                        { filename: file.name, backup: true, confirm: true },
                        {
                            onSuccess: (result) => {
                                toast.success(
                                    `World installed as ${String(result.world)}.${powerSuffix(result.power)}`
                                );
                                onInstalled();
                            },
                            onError: (error) => toast.error(`World install failed: ${error.message}`),
                        }
                    );
                },
            }
        );
    };

    const installFromFile = (file: File) => {
        if (!file.name.toLowerCase().endsWith('.zip')) {
            toast.error('Choose a .zip file containing the world (with level.dat inside).');

            return;
        }

        setPending(() => () => runInstallFromFile(file));
    };

    const installing = installUrl.isPending || installFile.isPending;
    const busy = installing || upload.isPending;

    return {
        url,
        setUrl,
        pending,
        setPending,
        fileInput,
        upload,
        installing,
        busy,
        installFromUrl,
        installFromFile,
    };
}

export default function WorldsPage() {
    const uuid = useCurrentServerUuid() ?? '';
    const [tab, setTab] = useState<'install' | 'installed' | 'rollback'>('install');
    const installed = useInstalled(uuid, 'world', tab === 'installed');
    const { url, setUrl, pending, setPending, fileInput, upload, installing, busy, installFromUrl, installFromFile } =
        useWorldInstall(uuid, () => setTab('installed'));

    return (
        <MinecraftPage label='Minecraft worlds' title='Worlds' icon={Map}>
            <WorldsTabs tab={tab} onChange={setTab} />

            {tab === 'install' && (
                <div className='mt-4 grid gap-4 md:grid-cols-2'>
                    <div className={cn(glassCard, 'p-5')}>
                        <p className='font-semibold text-foreground'>Install from URL</p>
                        <p className='mt-1 text-sm text-muted-foreground'>
                            Direct https link to a world .zip. The zip must contain level.dat.
                        </p>
                        <div className='mt-4 flex gap-3'>
                            <input
                                className={inputClass}
                                value={url}
                                onChange={(event) => setUrl(event.target.value)}
                                placeholder='https://example.com/my-world.zip'
                            />
                            <button
                                type='button'
                                className={orangeButton}
                                disabled={installing}
                                onClick={installFromUrl}
                            >
                                {installing ? 'Installing…' : 'Install'}
                            </button>
                        </div>
                    </div>
                    <div className={cn(glassCard, 'p-5')}>
                        <p className='font-semibold text-foreground'>Upload a world zip</p>
                        <p className='mt-1 text-sm text-muted-foreground'>
                            Upload a .zip with level.dat inside. Your old world is kept as a backup folder.
                        </p>
                        <input
                            ref={fileInput}
                            type='file'
                            accept='.zip'
                            className='hidden'
                            onChange={(event) => {
                                const file = event.target.files?.[0];

                                event.target.value = '';
                                if (file) {
                                    installFromFile(file);
                                }
                            }}
                        />
                        <button
                            type='button'
                            className={cn(darkButton, 'mt-4 flex items-center gap-2')}
                            disabled={busy}
                            onClick={() => fileInput.current?.click()}
                        >
                            <Upload className='size-4' aria-hidden />
                            {upload.isPending ? 'Uploading…' : 'Choose world zip'}
                        </button>
                    </div>
                </div>
            )}

            {tab === 'installed' && (
                <InstalledWorlds loading={installed.isLoading} worlds={installed.data?.items ?? []} />
            )}

            {tab === 'rollback' && <RollbackSection uuid={uuid} />}

            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    There is no official world catalog to browse, so worlds install from your own zip or URL. The old
                    world folder is moved aside, never deleted, and a backup starts first.
                </span>
            </InfoStrip>
            {pending && (
                <ConfirmDialog
                    title='Install this world?'
                    message='Your current world folder will be moved aside (kept as a backup folder), a panel backup will be started first if your backup limit allows it, and the server will be stopped for the swap and restarted if it was online.'
                    confirmLabel='Install world'
                    busy={busy}
                    onConfirm={() => pending()}
                    onCancel={() => setPending(null)}
                />
            )}
        </MinecraftPage>
    );
}
