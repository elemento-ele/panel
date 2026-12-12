import { useState } from 'react';
import { Info, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
    useAccessAction,
    useAccessLists,
    type AccessEntry,
    type AccessListId,
    type AccessState,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { InfoStrip, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { ConfirmDialog, MinecraftPage } from './MinecraftShell';

const LISTS: { id: AccessListId; label: string; file: string; placeholder: string; hint: string }[] = [
    {
        id: 'whitelist',
        label: 'Whitelist',
        file: 'whitelist.json',
        placeholder: 'Player name',
        hint: 'Only these players can join when white-list is on in Properties.',
    },
    {
        id: 'ops',
        label: 'Operators',
        file: 'ops.json',
        placeholder: 'Player name',
        hint: 'Operators have full in-game admin commands. Offline adds use level 4.',
    },
    {
        id: 'banned-players',
        label: 'Banned players',
        file: 'banned-players.json',
        placeholder: 'Player name',
        hint: 'Banned players cannot join until pardoned.',
    },
    {
        id: 'banned-ips',
        label: 'Banned IPs',
        file: 'banned-ips.json',
        placeholder: 'IP address, e.g. 203.0.113.9',
        hint: 'Every player connecting from a banned IP is blocked.',
    },
];

type ActiveList = (typeof LISTS)[number];

const entryTarget = (list: AccessListId, entry: AccessEntry): string =>
    list === 'banned-ips' ? (entry.ip ?? '') : (entry.name ?? '');

const statusLine = (data: AccessState | undefined): string => {
    if (!data) {
        return '';
    }

    if (data.online) {
        return ' · Server online: changes send console commands.';
    }

    return ` · Server ${data.state}: changes edit the file directly${data.onlineMode ? ' (UUID looked up from Mojang)' : ' (offline-mode UUID)'}.`;
};

function EntryRow({
    list,
    entry,
    disabled,
    onRemove,
}: {
    list: AccessListId;
    entry: AccessEntry;
    disabled: boolean;
    onRemove: (target: string) => void;
}) {
    const name = entryTarget(list, entry);
    const details =
        [entry.uuid, entry.reason, entry.expires ? `expires ${entry.expires}` : null].filter(Boolean).join(' · ') ||
        'No details recorded';

    return (
        <li className='flex flex-wrap items-center gap-3 px-5 py-3'>
            <span className='min-w-0 flex-1'>
                <span className='block truncate text-sm font-semibold text-foreground'>
                    {name || 'Unknown entry'}
                    {entry.level === null ? '' : ` · level ${entry.level}`}
                </span>
                <span className='block truncate text-xs text-muted-foreground'>{details}</span>
            </span>
            <button
                type='button'
                className={darkButton}
                disabled={disabled || name === ''}
                onClick={() => onRemove(name)}
            >
                <Trash2 className='size-3.5' aria-hidden /> Remove
            </button>
        </li>
    );
}

function EntriesBody({
    data,
    active,
    isLoading,
    isError,
    actPending,
    onRemove,
}: {
    data: AccessState | undefined;
    active: ActiveList;
    isLoading: boolean;
    isError: boolean;
    actPending: boolean;
    onRemove: (target: string) => void;
}) {
    if (isLoading) {
        return (
            <div className='py-10'>
                <Spinner centered size='large' />
            </div>
        );
    }

    if (isError || !data) {
        return (
            <p className='px-5 py-10 text-center text-sm text-muted-foreground'>
                Could not load the access lists. You may not have file.read permission on this server.
            </p>
        );
    }

    const entries = data.lists[active.id].entries;

    if (entries.length === 0) {
        return (
            <p className='px-5 py-10 text-center text-sm text-muted-foreground'>
                {data.lists[active.id].exists
                    ? `Nobody is in ${active.file} yet.`
                    : `${active.file} does not exist yet — the server creates it on first start or first change. Adding someone here creates it.`}
            </p>
        );
    }

    return (
        <ul className='divide-y divide-border'>
            {entries.map((entry) => (
                <EntryRow
                    key={`${entryTarget(active.id, entry)}-${entry.uuid ?? entry.ip ?? ''}`}
                    list={active.id}
                    entry={entry}
                    disabled={actPending}
                    onRemove={onRemove}
                />
            ))}
        </ul>
    );
}

/**
 * Whitelist / ops / bans over the real vanilla JSON files. Online changes
 * go through console commands (the running server owns the files); offline
 * changes edit the JSON with a resolved UUID.
 */
export default function AccessPage() {
    const uuid = useCurrentServerUuid() ?? '';
    const access = useAccessLists(uuid);
    const act = useAccessAction(uuid);
    const [tab, setTab] = useState<AccessListId>('whitelist');
    const [target, setTarget] = useState('');
    const [reason, setReason] = useState('');
    const [pending, setPending] = useState<{ operation: 'add' | 'remove'; target: string } | null>(null);
    const data = access.data;
    const active = LISTS.find((list) => list.id === tab) ?? LISTS[0];
    const needsReason = tab === 'banned-players' || tab === 'banned-ips';

    const run = () => {
        if (!pending) {
            return;
        }

        act.mutate(
            {
                list: tab,
                operation: pending.operation,
                target: pending.target,
                reason: pending.operation === 'add' && reason.trim() ? reason.trim() : undefined,
                confirm: true,
            },
            {
                onSuccess: ({ via, command }) => {
                    toast.success(
                        via === 'console'
                            ? `Sent: ${command}`
                            : `${pending.operation === 'add' ? 'Added' : 'Removed'} ${pending.target} in ${active.file}. It applies on next start.`
                    );
                    setPending(null);
                    setTarget('');
                    setReason('');
                },
                onError: () => setPending(null),
            }
        );
    };

    return (
        <MinecraftPage label='Minecraft access' title='Whitelist & Bans' icon={ShieldCheck}>
            <div className='mt-4 flex flex-wrap gap-6 border-b border-border'>
                {LISTS.map((list) => (
                    <button
                        key={list.id}
                        type='button'
                        onClick={() => setTab(list.id)}
                        className={cn(
                            'cursor-pointer border-0 bg-transparent pb-3 text-sm font-semibold transition-colors',
                            tab === list.id ? 'hostimet-tab-active' : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        {list.label}
                        {data ? ` (${data.lists[list.id].entries.length})` : ''}
                    </button>
                ))}
            </div>

            <div className={cn(glassCard, 'mt-4')}>
                <div className='border-b border-border px-5 py-4'>
                    <p className='font-semibold text-foreground'>{active.label}</p>
                    <p className='mt-1 text-sm text-muted-foreground'>
                        {active.hint} Real file: <span className='font-mono text-xs'>{active.file}</span>
                        {statusLine(data)}
                    </p>
                    <div className='mt-4 flex flex-wrap gap-2'>
                        <input
                            value={target}
                            onChange={(event) => setTarget(event.target.value)}
                            placeholder={active.placeholder}
                            aria-label={active.placeholder}
                            className='min-w-52 flex-1 rounded-lg border border-input-border bg-input px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/70'
                        />
                        {needsReason && (
                            <input
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                placeholder='Reason (optional)'
                                aria-label='Ban reason'
                                maxLength={100}
                                className='min-w-52 flex-1 rounded-lg border border-input-border bg-input px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/70'
                            />
                        )}
                        <button
                            type='button'
                            className={orangeButton}
                            disabled={act.isPending || target.trim() === ''}
                            onClick={() => setPending({ operation: 'add', target: target.trim() })}
                        >
                            Add
                        </button>
                    </div>
                </div>
                <EntriesBody
                    data={data}
                    active={active}
                    isLoading={access.isLoading}
                    isError={access.isError}
                    actPending={act.isPending}
                    onRemove={(name) => setPending({ operation: 'remove', target: name })}
                />
            </div>
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    Changes need control.console and file.update permission. While the server runs, the panel sends the
                    matching command so the server itself updates the file — direct edits would be overwritten on
                    shutdown.
                </span>
            </InfoStrip>

            {pending && (
                <ConfirmDialog
                    title={`${pending.operation === 'add' ? 'Add' : 'Remove'} ${pending.target}?`}
                    message={
                        data?.online
                            ? 'The server is online, so this sends the matching console command now.'
                            : `The server is offline, so ${active.file} will be edited directly and applies on next start.`
                    }
                    confirmLabel={pending.operation === 'add' ? 'Add' : 'Remove'}
                    busy={act.isPending}
                    busyLabel='Working…'
                    onConfirm={run}
                    onCancel={() => setPending(null)}
                />
            )}
        </MinecraftPage>
    );
}
