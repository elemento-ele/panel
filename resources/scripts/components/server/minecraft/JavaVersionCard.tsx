import { useContext, useState } from 'react';
import { Coffee, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { useJavaVersion, useSetJavaVersion } from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { HostimetServerStateContext, glassCard } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { ConfirmDialog } from './MinecraftShell';

/**
 * Java version switcher: standard Pterodactyl yolks only, real docker
 * image update, compatibility warning for the recorded MC version, and a
 * restart prompt when the server is online.
 */
function JavaOptions({
    options,
    current,
    busy,
    onSelect,
}: {
    options: { java: number; image: string; warning: string | null }[];
    current: number | null;
    busy: boolean;
    onSelect: (java: number) => void;
}) {
    return (
        <div className='mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4'>
            {options.map((option) => {
                const active = current === option.java;

                return (
                    <button
                        key={option.java}
                        type='button'
                        disabled={active || busy}
                        onClick={() => onSelect(option.java)}
                        className={cn(
                            'rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors duration-150',
                            active
                                ? 'border-primary bg-primary/10 text-foreground'
                                : 'border-border bg-popover text-muted-foreground hover:border-primary/50 hover:text-foreground'
                        )}
                    >
                        Java {option.java}
                        {active && <span className='block text-xs font-medium text-primary'>Current</span>}
                    </button>
                );
            })}
        </div>
    );
}

function JavaConfirm({
    pending,
    warning,
    online,
    busy,
    onConfirm,
    onCancel,
}: {
    pending: number;
    warning: string | null;
    online: boolean;
    busy: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}) {
    return (
        <ConfirmDialog
            title={`Switch to Java ${pending}?`}
            message={[
                warning,
                online
                    ? 'The server is online. The new Java version applies after you restart it.'
                    : 'The new Java version applies on next start.',
            ]
                .filter(Boolean)
                .join(' ')}
            confirmLabel={online ? 'Switch (restart needed)' : 'Switch Java'}
            busy={busy}
            onConfirm={onConfirm}
            onCancel={onCancel}
        />
    );
}

function applyJava(setJava: ReturnType<typeof useSetJavaVersion>, online: boolean, version: number, done: () => void) {
    setJava.mutate(version, {
        onSuccess: ({ warning }) => {
            toast.success(
                online
                    ? `Java ${version} selected. Restart the server to use it.`
                    : `Java ${version} selected. It will be used on next start.`
            );
            if (warning) {
                toast.warning(warning);
            }

            done();
        },
        onError: done,
    });
}

function JavaCardHeader({ gameVersion }: { gameVersion: string | null | undefined }) {
    return (
        <div className='flex items-center gap-3'>
            <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'>
                <Coffee className='size-5' aria-hidden />
            </span>
            <div>
                <h2 className='text-base font-semibold text-foreground'>Java Version</h2>
                <p className='text-sm text-muted-foreground'>
                    {gameVersion
                        ? `Minecraft ${gameVersion} on this server.`
                        : 'Docker image used when this server starts.'}
                </p>
            </div>
        </div>
    );
}

function JavaCustomImageNote({ image }: { image: string | null }) {
    return (
        <p className='mt-4 flex gap-2 text-sm text-muted-foreground'>
            <TriangleAlert className='size-4 shrink-0 text-primary' aria-hidden />
            This server&apos;s Docker image was manually set by an administrator
            {image ? ` (${image})` : ''} and cannot be changed here.
        </p>
    );
}

export default function JavaVersionCard() {
    const uuid = useCurrentServerUuid() ?? '';
    const state = useContext(HostimetServerStateContext);
    const java = useJavaVersion(uuid);
    const setJava = useSetJavaVersion(uuid);
    const [pending, setPending] = useState<number | null>(null);

    const online = state === 'running' || state === 'starting';
    const selected = java.data?.options.find((option) => option.java === pending);

    const apply = (version: number) => applyJava(setJava, online, version, () => setPending(null));

    return (
        <section className={`${glassCard} p-5`}>
            <JavaCardHeader gameVersion={java.data?.gameVersion} />
            {java.isLoading && (
                <div className='py-8'>
                    <Spinner centered />
                </div>
            )}
            {java.isError && (
                <p className='mt-4 text-sm text-muted-foreground'>
                    Java version is not available for your permissions on this server.
                </p>
            )}
            {java.data?.customImage && <JavaCustomImageNote image={java.data.image} />}
            {java.data && !java.data.customImage && (
                <>
                    <JavaOptions
                        options={java.data.options}
                        current={java.data.java}
                        busy={setJava.isPending}
                        onSelect={setPending}
                    />
                    {java.data.image && (
                        <p className='mt-3 truncate font-mono text-xs text-muted-foreground'>{java.data.image}</p>
                    )}
                    {online && (
                        <p className='mt-2 text-sm text-muted-foreground'>
                            Server is online — a Java change only applies after a restart.
                        </p>
                    )}
                </>
            )}
            {pending !== null && selected && (
                <JavaConfirm
                    pending={pending}
                    warning={selected.warning}
                    online={online}
                    busy={setJava.isPending}
                    onConfirm={() => apply(pending)}
                    onCancel={() => setPending(null)}
                />
            )}
        </section>
    );
}
