import { Play, Power as PowerIcon, RotateCw } from 'lucide-react';
import { Dialog, Icon } from '@/sdk';
import { Slot, type ViewProps } from '@/sdk/theme';

/** The design's power row: green start, dark restart, red stop/kill icon buttons. */
const base =
    'flex h-9 flex-1 cursor-pointer items-center justify-center rounded-xl border backdrop-blur-md transition-[filter,background-color] duration-150 hover:brightness-125 disabled:cursor-default disabled:opacity-40 [&_svg]:size-4';
const startClass = `${base} border-success/50 bg-success/25 text-success`;
const restartClass = `${base} border-border bg-popover/70 text-foreground`;
const stopClass = `${base} border-destructive/50 bg-destructive/25 text-destructive`;

export default function Power({ model, className }: ViewProps<'server.power'>) {
    const { permissions, enabled, actions } = model;

    return (
        <div className={className}>
            <Slot name='server.console.power.before' data={model.server} />
            {(permissions.start || permissions.stop || permissions.restart) && (
                <div className='flex gap-2'>
                    {permissions.start && (
                        <button
                            type='button'
                            aria-label='Start'
                            title='Start'
                            disabled={!enabled.start}
                            onClick={actions.start}
                            className={startClass}
                        >
                            <Icon icon={Play} aria-hidden />
                            <span className='sr-only'>Start</span>
                        </button>
                    )}
                    {permissions.restart && (
                        <button
                            type='button'
                            aria-label='Restart'
                            title='Restart'
                            disabled={!enabled.restart}
                            onClick={actions.restart}
                            className={restartClass}
                        >
                            <Icon icon={RotateCw} aria-hidden />
                            <span className='sr-only'>Restart</span>
                        </button>
                    )}
                    {permissions.stop &&
                        (model.killable ? (
                            <Dialog.ConfirmTrigger
                                key='killable'
                                hideCloseIcon
                                title='Forcibly Stop Process'
                                confirm='Continue'
                                trigger={({ onClick }) => (
                                    <button
                                        type='button'
                                        aria-label='Kill'
                                        title='Kill'
                                        disabled={!enabled.kill}
                                        onClick={onClick}
                                        className={stopClass}
                                    >
                                        <Icon icon={PowerIcon} aria-hidden />
                                        <span className='sr-only'>Kill</span>
                                    </button>
                                )}
                                onConfirmed={(_event, close) => {
                                    close();
                                    actions.kill();
                                }}
                            >
                                Forcibly stopping a server can lead to data corruption.
                            </Dialog.ConfirmTrigger>
                        ) : (
                            <button
                                type='button'
                                aria-label='Stop'
                                title='Stop'
                                disabled={!enabled.stop}
                                onClick={actions.stop}
                                className={stopClass}
                            >
                                <Icon icon={PowerIcon} aria-hidden />
                                <span className='sr-only'>Stop</span>
                            </button>
                        ))}
                </div>
            )}
            <Slot name='server.console.power.after' data={model.server} />
        </div>
    );
}
