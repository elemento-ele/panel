import { useState } from 'react';
import { Info, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import {
    useInstallLuckPerms,
    useLuckPerms,
    useLuckPermsCommand,
    type LuckPermsAction,
    type LuckPermsState,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { InfoStrip, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { ConfirmDialog, MinecraftPage } from './MinecraftShell';

const inputClass =
    'w-full rounded-lg border border-input-border bg-input px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/70';

/**
 * LuckPerms helper. Absent jar = one-click Modrinth install. Present +
 * online = structured lp commands. The panel cannot read console output
 * back, so listings are sent to the console and the page says so — no
 * fake group list.
 */

function StatusSection({
    data,
    isLoading,
    isError,
    installPending,
    onInstall,
}: {
    data: LuckPermsState | undefined;
    isLoading: boolean;
    isError: boolean;
    installPending: boolean;
    onInstall: () => void;
}) {
    return (
        <div className={cn(glassCard, 'mt-4 px-5 py-4')}>
            {isLoading && (
                <div className='py-6'>
                    <Spinner centered />
                </div>
            )}
            {!isLoading && isError && (
                <p className='py-6 text-center text-sm text-muted-foreground'>
                    Could not check plugins/. You may not have file.read permission on this server.
                </p>
            )}
            {data && !data.installed && (
                <div className='flex flex-wrap items-center justify-between gap-3'>
                    <div>
                        <p className='font-semibold text-foreground'>LuckPerms is not installed</p>
                        <p className='mt-1 max-w-xl text-sm text-muted-foreground'>
                            No LuckPerms jar in plugins/. Install the latest compatible build from Modrinth — the server
                            stops for the install and restarts if it was online, otherwise start it to load the plugin.
                        </p>
                    </div>
                    <button type='button' className={orangeButton} disabled={installPending} onClick={onInstall}>
                        {installPending ? 'Installing…' : 'Install LuckPerms'}
                    </button>
                </div>
            )}
            {data?.installed && (
                <div>
                    <p className='font-semibold text-foreground'>LuckPerms installed</p>
                    <p className='mt-1 text-sm text-muted-foreground'>
                        <span className='font-mono text-xs'>{data.jar}</span> · server {data.state}
                        {data.online
                            ? ' · Commands below send real lp commands to the console.'
                            : ' · Start the server to run LuckPerms commands.'}
                    </p>
                </div>
            )}
        </div>
    );
}

function CommandPanel({
    canCommand,
    group,
    player,
    permission,
    value,
    onGroup,
    onPlayer,
    onPermission,
    onValue,
    send,
    onDeleteGroup,
}: {
    canCommand: boolean;
    group: string;
    player: string;
    permission: string;
    value: boolean;
    onGroup: (value: string) => void;
    onPlayer: (value: string) => void;
    onPermission: (value: string) => void;
    onValue: (value: boolean) => void;
    send: (action: LuckPermsAction) => void;
    onDeleteGroup: () => void;
}) {
    return (
        <div className={cn(glassCard, 'mt-4 px-5 py-4')}>
            <div className='grid gap-4 md:grid-cols-3'>
                <label className='block text-sm font-semibold text-foreground'>
                    Group
                    <input
                        value={group}
                        onChange={(event) => onGroup(event.target.value)}
                        placeholder='vip'
                        className={cn(inputClass, 'mt-1.5 font-normal')}
                    />
                </label>
                <label className='block text-sm font-semibold text-foreground'>
                    Player
                    <input
                        value={player}
                        onChange={(event) => onPlayer(event.target.value)}
                        placeholder='Steve'
                        className={cn(inputClass, 'mt-1.5 font-normal')}
                    />
                </label>
                <label className='block text-sm font-semibold text-foreground'>
                    Permission node
                    <input
                        value={permission}
                        onChange={(event) => onPermission(event.target.value)}
                        placeholder='essentials.fly'
                        className={cn(inputClass, 'mt-1.5 font-normal')}
                    />
                </label>
            </div>
            <label className='mt-4 flex items-center gap-2 text-sm text-muted-foreground'>
                <input
                    type='checkbox'
                    checked={value}
                    onChange={(event) => onValue(event.target.checked)}
                    className='size-4 accent-primary'
                />
                Permission value is true (uncheck to set false)
            </label>

            <div className='mt-5 grid gap-5 md:grid-cols-3'>
                <div>
                    <p className='text-xs font-bold uppercase tracking-wider text-muted-foreground'>Groups</p>
                    <div className='mt-2 flex flex-wrap gap-1.5'>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand || !group.trim()}
                            onClick={() => send('group-create')}
                        >
                            Create group
                        </button>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand || !group.trim()}
                            onClick={onDeleteGroup}
                        >
                            Delete group
                        </button>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand}
                            onClick={() => send('list-groups')}
                        >
                            List groups in console
                        </button>
                    </div>
                </div>
                <div>
                    <p className='text-xs font-bold uppercase tracking-wider text-muted-foreground'>Group permission</p>
                    <div className='mt-2 flex flex-wrap gap-1.5'>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand || !group.trim() || !permission.trim()}
                            onClick={() => send('group-permission-set')}
                        >
                            Set
                        </button>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand || !group.trim() || !permission.trim()}
                            onClick={() => send('group-permission-unset')}
                        >
                            Unset
                        </button>
                    </div>
                </div>
                <div>
                    <p className='text-xs font-bold uppercase tracking-wider text-muted-foreground'>Player</p>
                    <div className='mt-2 flex flex-wrap gap-1.5'>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand || !player.trim() || !group.trim()}
                            onClick={() => send('user-parent-add')}
                        >
                            Add to group
                        </button>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand || !player.trim() || !group.trim()}
                            onClick={() => send('user-parent-remove')}
                        >
                            Remove from group
                        </button>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand || !player.trim() || !permission.trim()}
                            onClick={() => send('user-permission-set')}
                        >
                            Set permission
                        </button>
                        <button
                            type='button'
                            className={darkButton}
                            disabled={!canCommand || !player.trim() || !permission.trim()}
                            onClick={() => send('user-permission-unset')}
                        >
                            Unset permission
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function LuckPermsPage() {
    const uuid = useCurrentServerUuid() ?? '';
    const status = useLuckPerms(uuid);
    const install = useInstallLuckPerms(uuid);
    const command = useLuckPermsCommand(uuid);
    const [group, setGroup] = useState('');
    const [player, setPlayer] = useState('');
    const [permission, setPermission] = useState('');
    const [value, setValue] = useState(true);
    const [confirmingInstall, setConfirmingInstall] = useState(false);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const data = status.data;
    const canCommand = Boolean(data?.installed && data.online) && !command.isPending;

    const send = (action: LuckPermsAction, extra: { confirm?: boolean } = {}) => {
        command.mutate(
            {
                action,
                group: group.trim() || undefined,
                player: player.trim() || undefined,
                permission: permission.trim() || undefined,
                value,
                ...extra,
            },
            {
                onSuccess: ({ command: sent, note }) => toast.success(`Sent: ${sent}. ${note}`),
            }
        );
    };

    return (
        <MinecraftPage label='Minecraft permissions' title='LuckPerms' icon={KeyRound}>
            <StatusSection
                data={data}
                isLoading={status.isLoading}
                isError={status.isError}
                installPending={install.isPending}
                onInstall={() => setConfirmingInstall(true)}
            />
            {data?.installed && (
                <CommandPanel
                    canCommand={canCommand}
                    group={group}
                    player={player}
                    permission={permission}
                    value={value}
                    onGroup={setGroup}
                    onPlayer={setPlayer}
                    onPermission={setPermission}
                    onValue={setValue}
                    send={send}
                    onDeleteGroup={() => setConfirmingDelete(true)}
                />
            )}
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    The panel sends commands but cannot read LuckPerms output back, so results appear in the Console —
                    check there to verify. Commands need control.console permission.
                </span>
            </InfoStrip>

            {confirmingInstall && (
                <ConfirmDialog
                    title='Install LuckPerms?'
                    message='The latest compatible LuckPerms jar downloads from Modrinth into plugins/. If the server is online it stops for the install and starts again; otherwise start it afterwards to load the plugin.'
                    confirmLabel='Install LuckPerms'
                    busy={install.isPending}
                    onConfirm={() =>
                        install.mutate({
                            onSuccess: ({ note }) => {
                                toast.success(note);
                                setConfirmingInstall(false);
                            },
                            onError: () => setConfirmingInstall(false),
                        })
                    }
                    onCancel={() => setConfirmingInstall(false)}
                />
            )}
            {confirmingDelete && (
                <ConfirmDialog
                    title={`Delete group ${group.trim()}?`}
                    message='LuckPerms deletes the group and its permissions. Players in it lose those permissions. This cannot be undone from here.'
                    confirmLabel='Delete group'
                    busy={command.isPending}
                    busyLabel='Sending…'
                    onConfirm={() => {
                        send('group-delete', { confirm: true });
                        setConfirmingDelete(false);
                    }}
                    onCancel={() => setConfirmingDelete(false)}
                />
            )}
        </MinecraftPage>
    );
}
