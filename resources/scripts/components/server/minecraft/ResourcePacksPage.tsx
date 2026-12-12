import { useState } from 'react';
import { Palette, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useClearResourcePack, useResourcePack } from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import { darkButton, glassCard } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { CatalogPage } from './CatalogPage';
import { ConfirmDialog } from './MinecraftShell';

/** Current server resource pack, read from the real server.properties. */
function CurrentResourcePack() {
    const uuid = useCurrentServerUuid() ?? '';
    const pack = useResourcePack(uuid);
    const clear = useClearResourcePack(uuid);
    const [confirming, setConfirming] = useState(false);
    const state = pack.data;

    if (pack.isLoading || !state) {
        return null;
    }

    const heading = state.url
        ? `Current pack: ${state.filename ?? 'set in server.properties'}`
        : 'No server resource pack set';
    let detail = 'Install one below and players will download it when they join.';

    if (!state.exists) {
        detail = 'No server.properties yet — start the server once to create it.';
    } else if (state.url) {
        const version = state.tracked
            ? `Version ${state.version_number ?? 'unknown'}`
            : 'Not installed through the panel';
        const requirement = state.require ? 'Required for players' : 'Optional for players';

        detail = `${version} · ${requirement} · ${state.url}`;
    }

    return (
        <div className={cn(glassCard, 'mt-4 flex flex-wrap items-center justify-between gap-3 px-5 py-4')}>
            <span className='min-w-0 text-sm'>
                <span className='block font-semibold text-foreground'>{heading}</span>
                <span className='block truncate text-xs text-muted-foreground'>{detail}</span>
            </span>
            {state.url && (
                <button
                    type='button'
                    className={darkButton}
                    disabled={clear.isPending}
                    onClick={() => setConfirming(true)}
                >
                    <Trash2 className='size-3.5' aria-hidden /> Clear pack
                </button>
            )}
            {confirming && (
                <ConfirmDialog
                    title='Clear the server resource pack?'
                    message='resource-pack and resource-pack-sha1 will be removed from server.properties. Restart the server to apply.'
                    confirmLabel='Clear pack'
                    busy={clear.isPending}
                    onConfirm={() =>
                        clear.mutate({
                            onSuccess: () => {
                                toast.success('Resource pack cleared. Restart the server to apply.');
                                setConfirming(false);
                            },
                            onError: () => setConfirming(false),
                        })
                    }
                    onCancel={() => setConfirming(false)}
                />
            )}
        </div>
    );
}

export default function ResourcePacksPage() {
    return (
        <CatalogPage
            type='resourcepack'
            noun='resource packs'
            label='Minecraft resource packs'
            title='Resource Packs'
            icon={Palette}
            defaultLoader=''
            loaders={[]}
            headerExtra={<CurrentResourcePack />}
            notice='Live Modrinth catalog. Installing sets resource-pack and its sha1 in server.properties — players download the pack when they join. Restart the server to apply.'
        />
    );
}
