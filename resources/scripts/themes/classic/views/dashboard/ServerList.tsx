import { Server as ServerIcon } from 'lucide-react';
import {
    cn,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    ListRow,
    NewLinkButton,
    Pagination,
    Spinner,
    Switch,
} from '@/sdk';
import { Slot, View, type ServerListItem, type ServerListModel, type UiTone, type ViewProps } from '@/sdk/theme';
import { glassCard, sectionLabel } from '../shared/Hostimet';

/** Running is good, starting and stopping are on their way, and anything else is down. */
function status({ state }: ServerListItem): UiTone {
    if (state.kind !== 'ready' || state.power === 'offline') {
        return 'danger';
    }

    return state.power === 'running' ? 'success' : 'warning';
}

function ServerRow({ item, className }: { item: ServerListItem; className?: string }) {
    const { server } = item;

    return (
        <ListRow
            destination={{ to: '/server/$id', params: { id: item.identifier } }}
            aria-label={item.name}
            status={status(item)}
            className={cn('block h-full p-0 hover:border-primary/50', className)}
        >
            <Slot name='dashboard.serverRow.before' data={server} />
            <div className='h-full'>
                <View name='dashboard.serverCard' server={server} />
            </div>
            <Slot name='dashboard.serverRow.metrics.after' data={server} />
            <Slot name='dashboard.serverRow.after' data={server} />
        </ListRow>
    );
}

function NoServers({ model }: { model: ServerListModel }) {
    const others = model.scope === 'others';

    return (
        <Empty className={cn(glassCard, 'border-dashed px-6 py-14')}>
            <EmptyHeader>
                <EmptyMedia
                    variant='icon'
                    className='size-12 rounded-2xl border border-primary/50 bg-primary/15 text-primary [&_svg]:size-6'
                >
                    <ServerIcon />
                </EmptyMedia>
                <EmptyTitle>{others ? 'No other servers' : 'No servers yet'}</EmptyTitle>
                <EmptyDescription>
                    {others
                        ? 'There are no servers owned by other users.'
                        : 'Servers you own or are invited to will appear here.'}
                </EmptyDescription>
            </EmptyHeader>
            {model.canCreateServers && (
                <EmptyContent>
                    <NewLinkButton to='/panel/servers/new'>New server</NewLinkButton>
                </EmptyContent>
            )}
        </Empty>
    );
}

export default function ServerList({ model, className }: ViewProps<'dashboard.serverList'>) {
    const others = model.scope === 'others';
    const { pagination } = model;

    return (
        <div className={className}>
            <section className={cn(glassCard, 'mb-6 px-6 py-7 sm:px-8')}>
                <div className='flex flex-wrap items-center justify-between gap-x-8 gap-y-5'>
                    <div className='min-w-0'>
                        <p className={sectionLabel}>{others ? "Others' servers" : 'Your servers'}</p>
                        <h1 className='mt-2 font-header text-4xl font-bold tracking-wide text-foreground sm:text-5xl'>
                            Welcome back
                        </h1>
                        <p className='mt-2 text-sm text-muted-foreground sm:text-base'>
                            Here you can see all the servers you have access to.
                        </p>
                    </div>
                    {model.canViewOthers && (
                        <Switch
                            checked={others}
                            onChange={() => model.actions.setScope(others ? 'mine' : 'others')}
                            label={others ? "Showing others' servers" : 'Showing your servers'}
                            controlPosition='end'
                            className='gap-3 [&_[data-part=label]]:text-[11px] [&_[data-part=label]]:font-semibold [&_[data-part=label]]:tracking-[0.22em] [&_[data-part=label]]:text-muted-foreground [&_[data-part=label]]:uppercase'
                        />
                    )}
                </div>
            </section>
            <Slot name='dashboard.before' />
            {pagination ? (
                <Pagination
                    data={{
                        data: [...model.servers],
                        meta: {
                            pagination: {
                                total: pagination.total,
                                count: pagination.count,
                                per_page: pagination.perPage,
                                current_page: pagination.currentPage,
                                total_pages: pagination.totalPages,
                            },
                        },
                    }}
                    onPageSelect={model.actions.setPage}
                >
                    {({ items }) =>
                        items.length > 0 ? (
                            <div className='grid grid-cols-1 gap-5 lg:grid-cols-2'>
                                {items.map((item) => (
                                    <ServerRow key={item.uuid} item={item} />
                                ))}
                            </div>
                        ) : (
                            <NoServers model={model} />
                        )
                    }
                </Pagination>
            ) : (
                <Spinner centered size='large' />
            )}
            <Slot name='dashboard.after' />
        </div>
    );
}
