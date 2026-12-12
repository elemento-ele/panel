import { useState } from 'react';
import { ChevronDown, History, ListFilter, XCircle } from 'lucide-react';
import {
    Alert,
    ButtonStyle,
    cn,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    Icon,
    NewButton,
    PaginationFooter,
    Select,
    Spinner,
    type ActivityLogModel,
    type ActivityScope,
} from '@/sdk';
import type { ViewProps } from '@/sdk/theme';
import { darkButton, glassCard } from '@/components/elements/Hostimet';
import ActivityLogEntry from './ActivityLogEntry';
import { activityGridClass } from './grid';

const emptyMessages = {
    account: 'Actions taken on your account will appear here.',
    server: 'Actions taken on this server will appear here.',
    admin: 'Actions taken through the admin panel will appear here.',
} satisfies Record<ActivityScope, string>;

function Results({ model, filtered }: { model: ActivityLogModel; filtered: boolean }) {
    if (model.loading) {
        return (
            <div className='py-10'>
                <Spinner centered />
            </div>
        );
    }

    if (model.entries.length) {
        return (
            <div>
                <div
                    aria-hidden
                    className={cn(
                        activityGridClass,
                        'hidden border-b border-border py-3 text-sm text-muted-foreground md:grid'
                    )}
                >
                    <span>User</span>
                    <span>Event</span>
                    <span>IP Address</span>
                    <span>Timestamp</span>
                    <span className='w-9' />
                </div>
                {model.entries.map((entry) => (
                    <ActivityLogEntry key={entry.id} entry={entry} />
                ))}
            </div>
        );
    }

    return (
        <Empty className='border-0 bg-transparent'>
            <EmptyHeader>
                <EmptyMedia variant='icon'>{filtered ? <ListFilter /> : <History />}</EmptyMedia>
                <EmptyTitle>{filtered ? 'No matching activity' : 'No activity yet'}</EmptyTitle>
                <EmptyDescription>
                    {filtered ? 'No activity matches the selected filters.' : emptyMessages[model.scope]}
                </EmptyDescription>
            </EmptyHeader>
            {filtered && (
                <EmptyContent>
                    <NewButton isSecondary icon={XCircle} onClick={model.actions.clearFilters}>
                        Clear filters
                    </NewButton>
                </EmptyContent>
            )}
        </Empty>
    );
}

function Filters({ model, filtered }: { model: ActivityLogModel; filtered: boolean }) {
    const { actions } = model;

    return (
        <div className='flex flex-col gap-2 border-b border-border px-4 py-4 sm:flex-row sm:items-stretch sm:px-5'>
            {model.users && (
                <div className='w-full sm:max-w-xs'>
                    <Select
                        options={[{ value: '', label: 'All users' }, ...model.users]}
                        value={model.user ?? ''}
                        placeholder='All users'
                        searchPlaceholder='Search users…'
                        emptyMessage='No users have acted here yet.'
                        onChange={(value) => actions.setUser(String(value) || null)}
                    />
                </div>
            )}
            <div className='w-full sm:max-w-sm'>
                <Select
                    groups={[
                        { label: '', options: [{ value: '', label: 'All events' }] },
                        ...model.events.map((group) => ({ label: group.label, options: [...group.options] })),
                    ]}
                    value={model.event ?? ''}
                    placeholder='All events'
                    searchPlaceholder='Search events…'
                    emptyMessage='Nothing has been recorded here yet.'
                    onChange={(value) => actions.setEvent(String(value) || null)}
                />
            </div>
            {filtered && (
                <ButtonStyle
                    type='button'
                    color='grey'
                    className='inline-flex h-auto w-full items-center justify-center sm:w-auto sm:shrink-0'
                    onClick={actions.clearFilters}
                >
                    Clear Filters <XCircle className='ml-2 h-4 w-4' />
                </ButtonStyle>
            )}
        </div>
    );
}

export default function ActivityLog({ model, className }: ViewProps<'activity.log'>) {
    const filtered = model.event !== null || model.user !== null;
    const [filtersOpen, setFiltersOpen] = useState(filtered);

    return (
        <div className={className}>
            {model.error !== null && (
                <div className='mb-4 space-y-3'>
                    <Alert type='danger'>{model.error}</Alert>
                    <ButtonStyle type='button' color='grey' onClick={model.retry}>
                        Retry
                    </ButtonStyle>
                </div>
            )}
            <div className={cn(glassCard, 'overflow-hidden')}>
                <div className='flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-5'>
                    <p className='text-sm text-muted-foreground'>Recent events</p>
                    <button
                        type='button'
                        className={darkButton}
                        aria-expanded={filtersOpen || filtered}
                        onClick={() => setFiltersOpen((open) => !open)}
                    >
                        Activity Filters
                        <Icon
                            icon={ChevronDown}
                            aria-hidden
                            className={cn('size-4 transition-transform', (filtersOpen || filtered) && 'rotate-180')}
                        />
                    </button>
                </div>
                {(filtersOpen || filtered) && (
                    <div className='mt-4'>
                        <Filters model={model} filtered={filtered} />
                    </div>
                )}
                <Results model={model} filtered={filtered} />
            </div>
            {model.pagination && (
                <PaginationFooter pagination={model.pagination} onPageSelect={model.actions.setPage} />
            )}
        </div>
    );
}
