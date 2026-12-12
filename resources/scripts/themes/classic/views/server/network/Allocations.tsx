import { useMemo } from 'react';
import { Network, Waypoints } from 'lucide-react';
import {
    actionsColumn,
    Badge,
    Code,
    CopyOnClick,
    DeleteAction,
    Dialog,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    Icon,
    InputSpinner,
    RowActions,
    Spinner,
    SpinnerOverlay,
    Table,
    TextArea,
    useDebouncedCallback,
    type TableColumn,
} from '@/sdk';
import type { ServerAllocationItem, ServerAllocationsModel, ViewProps } from '@/sdk/theme';
import { darkButton, glassCard } from '../../shared/Hostimet';
import { usePending } from '../usePending';

interface CellProps {
    model: ServerAllocationsModel;
    allocation: ServerAllocationItem;
}

function NotesCell({ model, allocation }: CellProps) {
    const [saving, track] = usePending();
    const save = useDebouncedCallback((notes: string) => track(model.actions.setNotes(allocation.id, notes)), 750);

    return (
        <InputSpinner visible={saving}>
            <TextArea
                aria-label={`Notes for ${allocation.ip}:${allocation.port}`}
                className='min-h-10 resize-y rounded-xl border-border bg-popover/60 px-3 py-2 placeholder:text-muted-foreground hover:border-primary/40 focus:border-primary/60'
                placeholder='Notes'
                defaultValue={allocation.notes || undefined}
                onChange={(event) => save(event.currentTarget.value)}
                onBlur={save.flush}
            />
        </InputSpinner>
    );
}

function DeleteAllocationButton({ model, allocation }: CellProps) {
    return (
        <Dialog.ConfirmTrigger
            title='Remove Allocation'
            confirm='Delete'
            onConfirmed={(_event, close) => model.actions.remove(allocation.id).then(close)}
            trigger={({ onClick }) => (
                <DeleteAction
                    aria-label={`Delete allocation ${allocation.address}:${allocation.port}`}
                    onClick={onClick}
                />
            )}
        >
            This allocation will be immediately removed from your server.
        </Dialog.ConfirmTrigger>
    );
}

function ActionsCell({ model, allocation }: CellProps) {
    const [settingPrimary, track] = usePending();

    if (allocation.primary) {
        return (
            <div className='flex justify-end'>
                <Badge
                    tone='info'
                    data-primary='true'
                    className='inline-flex rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-lg'
                >
                    Primary
                </Badge>
            </div>
        );
    }

    return (
        <RowActions>
            {model.permissions.update && (
                <button
                    type='button'
                    className={darkButton}
                    disabled={settingPrimary}
                    onClick={() => track(model.actions.setPrimary(allocation.id))}
                >
                    Make Primary
                </button>
            )}
            {model.permissions.delete && <DeleteAllocationButton model={model} allocation={allocation} />}
        </RowActions>
    );
}

function allocationColumns(model: ServerAllocationsModel): TableColumn<ServerAllocationItem>[] {
    return [
        {
            id: 'address',
            label: 'IP',
            sortValue: (allocation) => allocation.address,
            cell: (allocation) => (
                <CopyOnClick text={allocation.address}>
                    <Code dark className='max-w-64 truncate bg-transparent px-0 py-0 text-sm'>
                        {allocation.address}
                    </Code>
                </CopyOnClick>
            ),
        },
        {
            id: 'port',
            label: 'Port',
            sortValue: (allocation) => allocation.port,
            cell: (allocation) => (
                <Code dark className='bg-transparent px-0 py-0 text-sm'>
                    {allocation.port}
                </Code>
            ),
            headerClassName: 'w-24',
            cellClassName: 'w-24',
        },
        {
            id: 'notes',
            label: 'Notes',
            cell: (allocation) => <NotesCell model={model} allocation={allocation} />,
            headerClassName: 'hidden md:table-cell',
            cellClassName: 'hidden md:table-cell min-w-56',
        },
        actionsColumn(2, (allocation) => <ActionsCell model={model} allocation={allocation} />, 'w-56'),
    ];
}

export default function Allocations({ model, className }: ViewProps<'server.allocations'>) {
    const [creating, track] = usePending();
    const columns = useMemo(() => allocationColumns(model), [model]);

    if (model.loading) {
        return (
            <div className={className}>
                <Spinner size='large' centered />
            </div>
        );
    }

    const createAllocationButton = (
        <button type='button' className={darkButton} disabled={creating} onClick={() => track(model.actions.create())}>
            Create allocation
        </button>
    );

    return (
        <div className={className}>
            <SpinnerOverlay visible={creating} />
            <section className={`${glassCard} overflow-hidden`}>
                <div className='flex flex-wrap items-center gap-3 border-b border-border px-5 py-4'>
                    <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary [&_svg]:size-5'>
                        <Icon icon={Waypoints} aria-hidden />
                    </span>
                    <div className='min-w-0 flex-1'>
                        <h2 className='text-base font-semibold text-foreground'>Manage allocation</h2>
                        <p className='mt-0.5 text-sm text-muted-foreground'>
                            {model.canManage
                                ? `You are currently using ${model.allocations.length} of ${model.limit} allowed allocations for this server.`
                                : 'Allocations assigned to this server.'}
                        </p>
                    </div>
                    {model.canCreate && createAllocationButton}
                </div>
                <Table
                    rows={model.allocations}
                    columns={columns}
                    keyOf={(allocation) => String(allocation.id)}
                    className='rounded-none border-0 bg-transparent [&_td]:px-5 [&_td]:py-3.5 [&_th]:px-5 [&_th]:text-sm [&_th]:font-medium [&_th]:tracking-normal [&_th]:normal-case [&_tr:has([data-primary])]:bg-primary/10'
                    emptyState={
                        <Empty size='compact'>
                            <EmptyHeader>
                                <EmptyMedia variant='icon'>
                                    <Network />
                                </EmptyMedia>
                                <EmptyTitle>No allocations</EmptyTitle>
                                <EmptyDescription>
                                    This server doesn&apos;t have any network allocations assigned.
                                </EmptyDescription>
                            </EmptyHeader>
                            {model.canCreate && <EmptyContent>{createAllocationButton}</EmptyContent>}
                        </Empty>
                    }
                />
            </section>
        </div>
    );
}
