import { cn, ListRow } from '@/sdk';
import { Slot, type ServerCardState, type ViewProps } from '@/sdk/theme';
import { StatusPill } from '../shared/Hostimet';

/**
 * The banner's pill: green while running, red otherwise. Why an unavailable
 * server is down is named by the badge in the card body, not repeated here.
 */
function StatePill({ state }: { state: ServerCardState }) {
    if (state.kind === 'loading') {
        return (
            <span className='inline-flex shrink-0 items-center gap-1.5 rounded-md border border-border bg-popover px-2.5 py-1 text-xs font-semibold text-muted-foreground'>
                <span className='size-1.5 rounded-full bg-muted-foreground' />
                Loading
            </span>
        );
    }

    if (state.kind === 'unavailable') {
        return <StatusPill online={false} />;
    }

    const labels = { running: 'Online', offline: 'Offline', starting: 'Starting', stopping: 'Stopping' } as const;

    return <StatusPill online={state.power === 'running'} label={labels[state.power]} />;
}

export default function ServerCardIdentity({ model, server, className }: ViewProps<'dashboard.serverCard.identity'>) {
    return (
        <div className={cn('relative z-10 flex items-start justify-between gap-4 px-5 py-4', className)}>
            <div className='min-w-0'>
                <ListRow.Title className='truncate text-lg font-bold text-foreground'>{model.name}</ListRow.Title>
                {!!model.description && (
                    <ListRow.Description className='mt-0.5 text-foreground/70'>{model.description}</ListRow.Description>
                )}
            </div>
            <Slot name='dashboard.serverRow.name.after' data={server} />
            <StatePill state={model.state} />
        </div>
    );
}
