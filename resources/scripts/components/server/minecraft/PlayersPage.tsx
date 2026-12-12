import { useState } from 'react';
import { Info, RefreshCw, Users } from 'lucide-react';
import { toast } from 'sonner';
import {
    usePlayerAction,
    usePlayers,
    type OnlinePlayer,
    type PlayerAction,
    type PlayersState,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { InfoStrip, darkButton, glassCard } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { MinecraftPage } from './MinecraftShell';

const ACTIONS: { id: PlayerAction; label: string; needsReason?: boolean }[] = [
    { id: 'kick', label: 'Kick', needsReason: true },
    { id: 'ban', label: 'Ban', needsReason: true },
    { id: 'op', label: 'Op' },
    { id: 'deop', label: 'Deop' },
    { id: 'whitelist-add', label: 'Whitelist' },
    { id: 'whitelist-remove', label: 'Unwhitelist' },
];

function Avatar({ name }: { name: string }) {
    const [failed, setFailed] = useState(false);

    if (failed) {
        return (
            <span className='flex size-10 shrink-0 items-center justify-center rounded-md border border-border bg-popover text-sm font-bold text-muted-foreground'>
                {name.charAt(0).toUpperCase()}
            </span>
        );
    }

    return (
        <img
            src={`https://mc-heads.net/avatar/${encodeURIComponent(name)}/40`}
            alt=''
            width={40}
            height={40}
            loading='lazy'
            onError={() => setFailed(true)}
            className='size-10 shrink-0 rounded-md border border-border'
        />
    );
}

function PlayerRow({
    player,
    disabled,
    onAction,
}: {
    player: OnlinePlayer;
    disabled: boolean;
    onAction: (action: PlayerAction, name: string) => void;
}) {
    return (
        <li className='flex flex-wrap items-center gap-3 px-5 py-3'>
            <Avatar name={player.name} />
            <span className='min-w-0 flex-1'>
                <span className='block truncate text-sm font-semibold text-foreground'>{player.name}</span>
                {player.id && (
                    <span className='block truncate font-mono text-xs text-muted-foreground'>{player.id}</span>
                )}
            </span>
            <span className='flex flex-wrap gap-1.5'>
                {ACTIONS.map((action) => (
                    <button
                        key={action.id}
                        type='button'
                        className={darkButton}
                        disabled={disabled}
                        onClick={() => onAction(action.id, player.name)}
                    >
                        {action.label}
                    </button>
                ))}
            </span>
        </li>
    );
}

const notice = (text: string) => <p className='px-5 py-10 text-center text-sm text-muted-foreground'>{text}</p>;

function PlayersBody({
    data,
    isLoading,
    isError,
    actPending,
    onAction,
}: {
    data: PlayersState | undefined;
    isLoading: boolean;
    isError: boolean;
    actPending: boolean;
    onAction: (action: PlayerAction, name: string) => void;
}) {
    if (isLoading) {
        return (
            <div className='py-10'>
                <Spinner centered size='large' />
            </div>
        );
    }

    if (isError || !data) {
        return notice('Could not load players. You may not have file.read permission on this server.');
    }

    if (!data.online) {
        return notice(
            `The server is ${data.state}. Start it to see who is online — player actions need a running server.`
        );
    }

    if (data.pingError) {
        return notice(data.pingError);
    }

    if (!data.players || data.players.online === 0) {
        return notice('Nobody is online right now.');
    }

    if (data.players.sample.length === 0) {
        return notice(
            `${data.players.online} player(s) online, but the server does not publish names in its status ping (a plugin may hide them). Use the console list command for the full roster.`
        );
    }

    return (
        <>
            <ul className='divide-y divide-border'>
                {data.players.sample.map((player) => (
                    <PlayerRow key={player.name} player={player} disabled={actPending} onAction={onAction} />
                ))}
            </ul>
            {data.players.sample.length < data.players.online && (
                <p className='border-t border-border px-5 py-3 text-xs text-muted-foreground'>
                    Showing {data.players.sample.length} of {data.players.online} names — the server caps the names it
                    publishes in its status ping.
                </p>
            )}
        </>
    );
}

function ActionDialog({
    pending,
    reason,
    busy,
    onReason,
    onRun,
    onCancel,
}: {
    pending: { action: PlayerAction; name: string };
    reason: string;
    busy: boolean;
    onReason: (reason: string) => void;
    onRun: () => void;
    onCancel: () => void;
}) {
    const action = ACTIONS.find((candidate) => candidate.id === pending.action);

    return (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4'>
            <div
                role='alertdialog'
                aria-modal='true'
                aria-label={`${action?.label} ${pending.name}`}
                className={cn(glassCard, 'w-full max-w-md bg-popover p-6')}
            >
                <p className='font-header text-lg font-bold text-foreground'>
                    {action?.label} {pending.name}?
                </p>
                <p className='mt-2 text-sm text-muted-foreground'>
                    This sends the console command now. It cannot be undone from here.
                </p>
                {action?.needsReason && (
                    <label className='mt-4 block text-sm font-semibold text-foreground'>
                        Reason (optional)
                        <input
                            value={reason}
                            onChange={(event) => onReason(event.target.value)}
                            maxLength={100}
                            placeholder='Shown to the player'
                            className='mt-1.5 w-full rounded-lg border border-input-border bg-input px-3 py-2 text-sm font-normal text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/70'
                        />
                    </label>
                )}
                <div className='mt-6 flex justify-end gap-3'>
                    <button type='button' className={darkButton} disabled={busy} onClick={onCancel}>
                        Cancel
                    </button>
                    <button
                        type='button'
                        className='inline-flex cursor-pointer items-center gap-2 rounded-lg border border-primary bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50'
                        disabled={busy}
                        onClick={onRun}
                    >
                        {busy ? 'Sending…' : action?.label}
                    </button>
                </div>
            </div>
        </div>
    );
}

const heading = (data: PlayersState | undefined): string => {
    if (!data?.online) {
        return 'Server offline';
    }

    if (!data.players) {
        return 'Server online';
    }

    return `${data.players.online} / ${data.players.max} players online`;
};

/**
 * Live players from a real Server List Ping to the game port. Counts are
 * real; the name sample is whatever the server publishes (plugins can cap
 * or hide it), which the page says plainly instead of faking a roster.
 */
export default function PlayersPage() {
    const uuid = useCurrentServerUuid() ?? '';
    const players = usePlayers(uuid);
    const act = usePlayerAction(uuid);
    const [pending, setPending] = useState<{ action: PlayerAction; name: string } | null>(null);
    const [reason, setReason] = useState('');
    const data = players.data;

    const run = () => {
        if (!pending) {
            return;
        }

        act.mutate(
            { action: pending.action, name: pending.name, reason: reason.trim() || undefined, confirm: true },
            {
                onSuccess: ({ command }) => {
                    toast.success(`Sent: ${command}`);
                    setPending(null);
                    setReason('');
                    void players.refetch();
                },
                onError: () => setPending(null),
            }
        );
    };

    return (
        <MinecraftPage label='Minecraft players' title='Players' icon={Users}>
            <div className={cn(glassCard, 'mt-4')}>
                <div className='flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4'>
                    <div>
                        <p className='font-semibold text-foreground'>{heading(data)}</p>
                        <p className='mt-1 text-sm text-muted-foreground'>
                            {data?.address ?? 'No primary allocation'}
                            {data?.version ? ` · ${data.version}` : ''}
                            {data ? ` · state: ${data.state}` : ''}
                        </p>
                    </div>
                    <button
                        type='button'
                        className={darkButton}
                        disabled={players.isFetching}
                        onClick={() => void players.refetch()}
                    >
                        <RefreshCw className='size-3.5' aria-hidden /> Refresh
                    </button>
                </div>
                <PlayersBody
                    data={data}
                    isLoading={players.isLoading}
                    isError={players.isError}
                    actPending={act.isPending}
                    onAction={(action, name) => {
                        setReason('');
                        setPending({ action, name });
                    }}
                />
            </div>
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    Counts come from a live ping to the game port every 15 seconds. Kick, ban, op and whitelist send
                    real console commands and need control.console permission.
                </span>
            </InfoStrip>
            {pending && (
                <ActionDialog
                    pending={pending}
                    reason={reason}
                    busy={act.isPending}
                    onReason={setReason}
                    onRun={run}
                    onCancel={() => setPending(null)}
                />
            )}
        </MinecraftPage>
    );
}
