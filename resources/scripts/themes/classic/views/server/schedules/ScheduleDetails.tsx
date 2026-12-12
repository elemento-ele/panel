import { Clock } from 'lucide-react';
import { Badge, Button, Dialog, formatDate, Icon, Spinner, SpinnerOverlay, type ScheduleSummary } from '@/sdk';
import type { ViewProps } from '@/sdk/theme';
import { darkButton, glassCard, glassPanel } from '../../shared/Hostimet';
import NewTaskButton from './NewTaskButton';
import ScheduleCronRow from './ScheduleCronRow';
import ScheduleDialog from './ScheduleDialog';

const CronBox = ({ title, value }: { title: string; value: string }) => (
    <div className={`${glassPanel} p-4`}>
        <p className='text-xs font-semibold tracking-wide text-primary/80 uppercase'>{title}</p>
        <p className='mt-1 font-mono text-xl font-medium text-foreground'>{value}</p>
    </div>
);

function StatusBadge({ schedule }: { schedule: ScheduleSummary }) {
    if (schedule.processing) {
        return (
            <Badge
                variant='soft'
                className='ml-3 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold'
            >
                <Spinner />
                Processing
            </Badge>
        );
    }

    return (
        <Badge
            tone={schedule.active ? 'success' : 'neutral'}
            variant='soft'
            className='ml-3 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold'
        >
            <span
                aria-hidden
                className={`size-1.5 rounded-full ${schedule.active ? 'bg-success' : 'bg-muted-foreground'}`}
            />
            {schedule.active ? 'Active' : 'Paused'}
        </Badge>
    );
}

const RunTime = ({ at }: { at: string | null }) =>
    at ? formatDate(at, 'MMM Do [at] h:mmA') : <span className='text-muted-foreground'>n/a</span>;

/** The schedule's header, cron and actions; `children` (its tasks) render inside the box below the cron. */
export default function ScheduleDetails({ model, className, children }: ViewProps<'server.schedule'>) {
    const { schedule, actions } = model;

    return (
        <div className={className}>
            <ScheduleCronRow cron={schedule.cron} className={`${glassPanel} mb-4 p-4 sm:hidden`} />
            <section className={`${glassCard} overflow-hidden`}>
                <div className='flex flex-wrap items-center gap-4 border-b border-border px-5 py-5'>
                    <span className='flex size-11 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary [&_svg]:size-5'>
                        <Icon icon={Clock} aria-hidden />
                    </span>
                    <div className='min-w-0 flex-1'>
                        <h3 className='flex flex-wrap items-center font-header text-2xl font-bold tracking-wide text-foreground'>
                            {schedule.name}
                            <StatusBadge schedule={schedule} />
                        </h3>
                        <p className='mt-1 text-sm text-muted-foreground'>
                            Last run at:&nbsp;
                            <RunTime at={schedule.lastRunAt} />
                            <span className='ml-4 border-l border-border py-px pl-4'>
                                Next run at:&nbsp;
                                <RunTime at={schedule.nextRunAt} />
                            </span>
                        </p>
                    </div>
                    {model.canUpdate && (
                        <div className='flex gap-2'>
                            <Dialog.Trigger
                                trigger={({ onClick }) => (
                                    <button type='button' className={darkButton} onClick={onClick}>
                                        Edit
                                    </button>
                                )}
                            >
                                {(dialog) => (
                                    <ScheduleDialog
                                        {...dialog}
                                        values={model.values}
                                        editing
                                        onSubmit={actions.update}
                                    />
                                )}
                            </Dialog.Trigger>
                            <NewTaskButton form={model.taskForm} onSubmit={actions.createTask} />
                        </div>
                    )}
                </div>
                <div className='hidden grid-cols-5 gap-4 px-5 pt-5 sm:grid'>
                    <CronBox title='Minute' value={schedule.cron.minute} />
                    <CronBox title='Hour' value={schedule.cron.hour} />
                    <CronBox title='Day (Month)' value={schedule.cron.dayOfMonth} />
                    <CronBox title='Month' value={schedule.cron.month} />
                    <CronBox title='Day (Week)' value={schedule.cron.dayOfWeek} />
                </div>
                <div className='p-5'>{children}</div>
            </section>
            <div className='mt-6 flex gap-3 sm:justify-end'>
                {model.canDelete && (
                    <Dialog.ConfirmTrigger
                        title='Delete Schedule'
                        confirm='Delete'
                        onConfirmed={async (_event, close) => {
                            await actions.remove();
                            close();
                        }}
                        trigger={({ onClick }) => (
                            <Button.Danger isSecondary className='flex-1 sm:flex-none' onClick={onClick}>
                                Delete
                            </Button.Danger>
                        )}
                    >
                        <SpinnerOverlay visible={model.deleting} />
                        All tasks will be removed and any running processes will be terminated.
                    </Dialog.ConfirmTrigger>
                )}
                {model.taskCount > 0 && model.canUpdate && (
                    <>
                        <SpinnerOverlay visible={model.running} size='large' />
                        <Button
                            className='flex-1 sm:flex-none'
                            disabled={schedule.processing || model.running}
                            onClick={() => void actions.run()}
                        >
                            Run Now
                        </Button>
                    </>
                )}
            </div>
        </div>
    );
}
