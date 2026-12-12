import { useMemo } from 'react';
import { CalendarClock, Clock, FileClock, Info } from 'lucide-react';
import {
    actionsColumn,
    Badge,
    Dialog,
    EditLinkAction,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    formatDate,
    fromNow,
    Icon,
    PanelLink,
    RowActions,
    Spinner,
    Table,
    type ScheduleListModel,
    type ScheduleSummary,
    type TableColumn,
} from '@/sdk';
import type { ViewProps } from '@/sdk/theme';
import { glassCard, InfoStrip, orangeButton } from '../../shared/Hostimet';
import ScheduleDialog from './ScheduleDialog';

const scheduleStatus = (schedule: ScheduleSummary): 'Active' | 'Paused' | 'Processing' => {
    if (schedule.processing) {
        return 'Processing';
    }

    return schedule.active ? 'Active' : 'Paused';
};

const scheduleDestination = (model: ScheduleListModel, schedule: ScheduleSummary) =>
    ({
        to: '/server/$id/schedules/$scheduleId',
        params: { id: model.serverId, scheduleId: String(schedule.id) },
    }) as const;

const runAt = (at: string | null): string => (at ? formatDate(at, 'MMM Do YYYY h:mmA') : 'Never');

function columns(model: ScheduleListModel): TableColumn<ScheduleSummary>[] {
    return [
        {
            id: 'name',
            label: 'Name',
            sortValue: (schedule) => schedule.name,
            cell: (schedule) => (
                <div className='flex min-w-44 items-center gap-3'>
                    <span className='flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary [&_svg]:size-5'>
                        <Icon icon={Clock} aria-hidden />
                    </span>
                    <div className='min-w-0'>
                        <PanelLink
                            destination={scheduleDestination(model, schedule)}
                            className='font-semibold text-foreground hover:text-primary'
                        >
                            {schedule.name}
                        </PanelLink>
                        <p className='mt-0.5 text-xs text-muted-foreground md:hidden'>
                            Last run {schedule.lastRunAt ? fromNow(schedule.lastRunAt) : 'never'}
                        </p>
                    </div>
                </div>
            ),
        },
        {
            id: 'cron',
            label: 'Cron',
            cell: (schedule) => (
                <code className='whitespace-nowrap font-mono text-sm text-foreground/90'>
                    {schedule.cron.minute} {schedule.cron.hour} {schedule.cron.dayOfMonth} {schedule.cron.month}{' '}
                    {schedule.cron.dayOfWeek}
                </code>
            ),
            headerClassName: 'hidden lg:table-cell',
            cellClassName: 'hidden lg:table-cell',
        },
        {
            id: 'last_run_at',
            label: 'Last run at',
            sortValue: (schedule) => schedule.lastRunAt ?? '',
            cell: (schedule) => (
                <span className='whitespace-nowrap text-sm text-muted-foreground'>{runAt(schedule.lastRunAt)}</span>
            ),
            headerClassName: 'hidden md:table-cell',
            cellClassName: 'hidden md:table-cell',
        },
        {
            id: 'next_run_at',
            label: 'Next run',
            sortValue: (schedule) => schedule.nextRunAt ?? '',
            cell: (schedule) => (
                <span className='whitespace-nowrap text-sm text-muted-foreground'>{runAt(schedule.nextRunAt)}</span>
            ),
            headerClassName: 'hidden xl:table-cell',
            cellClassName: 'hidden xl:table-cell',
        },
        {
            id: 'status',
            label: 'Status',
            sortValue: scheduleStatus,
            cell: (schedule) => {
                const status = scheduleStatus(schedule);

                return (
                    <Badge
                        tone={status === 'Active' ? 'success' : 'neutral'}
                        variant='soft'
                        className='inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-semibold'
                    >
                        <span
                            aria-hidden
                            className={`size-1.5 rounded-full ${status === 'Active' ? 'bg-success' : 'bg-muted-foreground'}`}
                        />
                        {status}
                    </Badge>
                );
            },
            headerClassName: 'w-32',
            cellClassName: 'w-32',
        },
        actionsColumn(1, (schedule) =>
            model.canUpdate ? (
                <RowActions>
                    <EditLinkAction
                        aria-label={`Edit ${schedule.name}`}
                        destination={scheduleDestination(model, schedule)}
                    />
                </RowActions>
            ) : null
        ),
    ];
}

function CreateScheduleButton({ model }: { model: ScheduleListModel }) {
    return (
        <Dialog.Trigger
            trigger={({ onClick }) => (
                <button type='button' className={orangeButton} onClick={onClick}>
                    Create schedule
                </button>
            )}
        >
            {(dialog) => <ScheduleDialog {...dialog} values={model.defaults} editing={false} onSubmit={model.create} />}
        </Dialog.Trigger>
    );
}

export default function ScheduleList({ model, className }: ViewProps<'server.schedules'>) {
    const tableColumns = useMemo(() => columns(model), [model]);

    if (model.loading) {
        return (
            <div className={className}>
                <Spinner size='large' centered />
            </div>
        );
    }

    return (
        <div className={className}>
            <section className={`${glassCard} overflow-hidden`}>
                <div className='flex flex-wrap items-center gap-3 border-b border-border px-5 py-4'>
                    <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-5'>
                        <Icon icon={FileClock} aria-hidden />
                    </span>
                    <div className='min-w-0 flex-1'>
                        <h2 className='text-base font-semibold text-foreground'>Manage schedules</h2>
                        <p className='mt-0.5 text-sm text-muted-foreground'>
                            {model.schedules.length} {model.schedules.length === 1 ? 'schedule' : 'schedules'}{' '}
                            configured for this server.
                        </p>
                    </div>
                    {model.canCreate && <CreateScheduleButton model={model} />}
                </div>
                <Table
                    rows={model.schedules}
                    columns={tableColumns}
                    keyOf={(schedule) => String(schedule.id)}
                    className='rounded-none border-0 bg-transparent [&_td]:px-5 [&_td]:py-3.5 [&_th]:px-5 [&_th]:text-sm [&_th]:font-medium [&_th]:tracking-normal [&_th]:normal-case'
                    emptyState={
                        <Empty size='compact'>
                            <EmptyHeader>
                                <EmptyMedia variant='icon'>
                                    <CalendarClock />
                                </EmptyMedia>
                                <EmptyTitle>No schedules</EmptyTitle>
                                <EmptyDescription>
                                    Schedules run commands, power actions and backups automatically.
                                </EmptyDescription>
                            </EmptyHeader>
                            {model.canCreate && (
                                <EmptyContent>
                                    <CreateScheduleButton model={model} />
                                </EmptyContent>
                            )}
                        </Empty>
                    }
                />
            </section>
            <InfoStrip>
                <Icon icon={Info} aria-hidden className='size-5 shrink-0 text-primary' />
                <span className='text-foreground/90'>Schedules run automatically, even when you are offline.</span>
            </InfoStrip>
        </div>
    );
}
