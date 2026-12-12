import { useRef, useState } from 'react';
import { Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useDeleteServerIcon, useServerIcon, useUploadServerIcon } from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { ConfirmDialog } from './MinecraftShell';

const MAX_SOURCE_BYTES = 5 * 1024 * 1024;

/**
 * Resize/crop any image to an exact 64x64 PNG in the browser (the panel
 * has no server-side image library); the server re-validates the PNG.
 */
export async function resizeToServerIcon(file: File): Promise<File> {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');

    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d');

    if (!context) {
        throw new Error('Could not process the image in this browser.');
    }

    // Center-crop to a square, then scale to 64x64.
    const side = Math.min(bitmap.width, bitmap.height);

    context.imageSmoothingEnabled = false;
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 64, 64);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));

    if (!blob) {
        throw new Error('Could not create a PNG from that image.');
    }

    return new File([blob], 'server-icon.png', { type: 'image/png' });
}

function IconPreview({ loading, icon }: { loading: boolean; icon: string | null }) {
    if (loading) {
        return <Spinner />;
    }

    if (icon) {
        return (
            <img
                src={icon}
                alt='Current server icon'
                width={64}
                height={64}
                className='size-16 shrink-0 rounded-lg border border-border [image-rendering:pixelated]'
            />
        );
    }

    return (
        <span className='flex size-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground'>
            No icon
        </span>
    );
}

export default function ServerIconCard() {
    const uuid = useCurrentServerUuid() ?? '';
    const icon = useServerIcon(uuid);
    const upload = useUploadServerIcon(uuid);
    const remove = useDeleteServerIcon(uuid);
    const input = useRef<HTMLInputElement>(null);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [processing, setProcessing] = useState(false);

    const onFile = async (file: File | undefined) => {
        if (!file) {
            return;
        }

        if (!file.type.startsWith('image/')) {
            toast.error('Choose an image file (PNG, JPG, WebP…).');

            return;
        }

        if (file.size > MAX_SOURCE_BYTES) {
            toast.error('Image is too large. Choose one under 5 MiB.');

            return;
        }

        setProcessing(true);
        try {
            const resized = await resizeToServerIcon(file);

            upload.mutate(resized, {
                onSuccess: () =>
                    toast.success('Server icon saved as server-icon.png. Restart to show it in the server list.'),
            });
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not process that image.');
        } finally {
            setProcessing(false);
            if (input.current) {
                input.current.value = '';
            }
        }
    };

    const busy = processing || upload.isPending || remove.isPending;
    const uploadLabel = busy ? 'Working…' : `${icon.data?.exists ? 'Replace' : 'Upload'} icon`;

    return (
        <section className={`${glassCard} p-5`}>
            <div className='flex items-center gap-3'>
                <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'>
                    <ImageIcon className='size-5' aria-hidden />
                </span>
                <div>
                    <h2 className='text-base font-semibold text-foreground'>Server Icon</h2>
                    <p className='text-sm text-muted-foreground'>Shown in the Minecraft server list (64x64 PNG).</p>
                </div>
            </div>
            <div className='mt-4 flex items-center gap-4'>
                <IconPreview loading={icon.isLoading} icon={icon.data?.exists ? icon.data.icon : null} />
                <div className='flex flex-wrap gap-2'>
                    <button
                        type='button'
                        className={orangeButton}
                        disabled={busy}
                        onClick={() => input.current?.click()}
                    >
                        <Upload className='size-4' aria-hidden />
                        {uploadLabel}
                    </button>
                    {icon.data?.exists && (
                        <button
                            type='button'
                            className={darkButton}
                            disabled={busy}
                            onClick={() => setConfirmDelete(true)}
                        >
                            <Trash2 className='size-4' aria-hidden />
                            Delete
                        </button>
                    )}
                </div>
                <input
                    ref={input}
                    type='file'
                    accept='image/png,image/jpeg,image/webp,image/gif'
                    className='hidden'
                    aria-label='Server icon image'
                    onChange={(event) => void onFile(event.target.files?.[0])}
                />
            </div>
            <p className='mt-3 text-sm text-muted-foreground'>
                Your image is center-cropped and resized to 64x64 PNG, then saved as{' '}
                <code className='font-mono text-xs'>server-icon.png</code>. Restart the server to apply.
            </p>
            {confirmDelete && (
                <ConfirmDialog
                    title='Delete server icon?'
                    message='server-icon.png will be removed from the server. Restart to apply.'
                    confirmLabel='Delete'
                    busy={remove.isPending}
                    onConfirm={() =>
                        remove.mutate({
                            onSuccess: () => {
                                toast.success('Server icon deleted.');
                                setConfirmDelete(false);
                            },
                            onError: () => setConfirmDelete(false),
                        })
                    }
                    onCancel={() => setConfirmDelete(false)}
                />
            )}
        </section>
    );
}
