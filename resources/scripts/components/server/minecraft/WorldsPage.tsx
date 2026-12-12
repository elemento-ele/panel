import { useRef, useState } from 'react';
import { Info, Map, Upload } from 'lucide-react';
import { toast } from 'sonner';
import {
    useInstalled,
    useInstallWorldFile,
    useInstallWorldUrl,
    type InstalledItem,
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

/**
 * Worlds has no honest public catalog (Modrinth has no world project type),
 * so this page installs a real world zip from a URL or an upload instead of
 * faking a browse list. The backend validates level.dat, backs up, and moves
 * the old world folder aside before swapping.
 */
export default function WorldsPage() {
    const uuid = useCurrentServerUuid() ?? '';
    const [tab, setTab] = useState<'install' | 'installed'>('install');
    const [url, setUrl] = useState('');
    const [pending, setPending] = useState<(() => void) | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const installed = useInstalled(uuid, 'world', tab === 'installed');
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
                    toast.success(`World installed as ${String(result.world)}. Restart the server to load it.`);
                    setUrl('');
                    setTab('installed');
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
                                    `World installed as ${String(result.world)}. Restart the server to load it.`
                                );
                                setTab('installed');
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

    return (
        <MinecraftPage label='Minecraft worlds' title='Worlds' icon={Map}>
            <div className='flex gap-6 border-b border-border'>
                {(
                    [
                        ['install', 'Install world'],
                        ['installed', 'Installed worlds'],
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
                                disabled={installUrl.isPending || installFile.isPending}
                                onClick={installFromUrl}
                            >
                                {installUrl.isPending || installFile.isPending ? 'Installing…' : 'Install'}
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
                            disabled={upload.isPending || installUrl.isPending || installFile.isPending}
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
                    message='Your current world folder will be moved aside (kept as a backup folder) and a panel backup will be started first if your backup limit allows it.'
                    confirmLabel='Install world'
                    busy={installUrl.isPending || installFile.isPending || upload.isPending}
                    onConfirm={() => pending()}
                    onCancel={() => setPending(null)}
                />
            )}
        </MinecraftPage>
    );
}
