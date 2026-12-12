import { useMemo } from 'react';
import { Archive, ArrowLeft, Info, Lock } from 'lucide-react';
import {
    actionsColumn,
    Badge,
    bytesToString,
    cn,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    formatDate,
    Icon,
    NewButton,
    Spinner,
    SpinnerOverlay,
    Table,
    type BackupListModel,
    type BackupSummary,
    type TableColumn,
} from '@/sdk';
import type { ViewProps } from '@/sdk/theme';
import { glassCard, InfoStrip } from '@/components/elements/Hostimet';
import BackupActions from './BackupActions';
import CreateBackupButton from './CreateBackupButton';

const backupUsage = (model: BackupListModel): string | null => {
    const { limit, count } = model;

    if (limit === 0 && model.backups.length > 0) {
        return 'Backups cannot be created for this server because the backup limit is set to 0.';
    }

    if (model.permissions.create && limit > 0) {
        return `${count} of ${limit} backups have been created for this server.`;
    }

    return null;
};

const canAddBackup = (model: BackupListModel): boolean => model.permissions.create && model.limit > model.count;

function BackupIdentity({ backup }: { backup: BackupSummary }) {
    return (
        <div className='flex min-w-44 items-center gap-3'>
            {backup.completedAt === null ? (
                <span className='flex size-9 shrink-0 items-center justify-center'>
                    <Spinner size='small' />
                </span>
            ) : (
                <span className='flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary'>
                    <Icon icon={backup.locked ? Lock : Archive} aria-hidden className='size-4' />
                </span>
            )}
            <div className='flex min-w-0 items-center gap-2'>
                {backup.completedAt !== null && !backup.successful ? (
                    <Badge tone='danger' size='sm'>
                        Failed
                    </Badge>
                ) : null}
                {backup.locked ? (
                    <Badge tone='warning' size='sm'>
                        Locked
                    </Badge>
                ) : null}
                <p className='truncate font-mono text-sm font-medium'>{backup.name}</p>
            </div>
        </div>
    );
}

function columns(model: BackupListModel): TableColumn<BackupSummary>[] {
    const { permissions } = model;
    const hasActions = permissions.download || permissions.restore || permissions.delete;

    return [
        { id: 'name', label: 'Name', cell: (backup) => <BackupIdentity backup={backup} /> },
        {
            id: 'bytes',
            label: 'Size',
            cell: (backup) => (
                <span className='whitespace-nowrap font-mono text-sm text-muted-foreground'>
                    {backup.completedAt && backup.successful ? bytesToString(backup.bytes) : '—'}
                </span>
            ),
            headerClassName: 'hidden md:table-cell w-28',
            cellClassName: 'hidden md:table-cell w-28',
        },
        {
            id: 'created_at',
            label: 'Creation date',
            cell: (backup) => (
                <time
                    dateTime={backup.createdAt}
                    title={formatDate(backup.createdAt, 'ddd, MMMM D, YYYY HH:mm:ss')}
                    className='whitespace-nowrap text-sm text-muted-foreground'
                >
                    {formatDate(backup.createdAt, 'MMM Do, YYYY h:mmA')}
                </time>
            ),
            headerClassName: 'hidden sm:table-cell w-44',
            cellClassName: 'hidden sm:table-cell w-44',
        },
        {
            id: 'checksum',
            label: 'Checksum',
            cell: (backup) =>
                backup.checksum ? (
                    <span
                        title={backup.checksum}
                        className='inline-block max-w-36 truncate align-middle rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1.5 font-mono text-xs text-primary'
                    >
                        {backup.checksum}
                    </span>
                ) : (
                    <span className='text-muted-foreground'>—</span>
                ),
            headerClassName: 'hidden lg:table-cell w-44',
            cellClassName: 'hidden lg:table-cell w-44',
        },
        actionsColumn(
            3,
            (backup) => (hasActions && backup.completedAt ? <BackupActions model={model} backup={backup} /> : null),
            'w-52'
        ),
    ];
}

function EmptyBackups({ model }: { model: BackupListModel }) {
    if (model.pagination.page > 1) {
        return (
            <Empty size='compact'>
                <EmptyHeader>
                    <EmptyMedia variant='icon'>
                        <Archive />
                    </EmptyMedia>
                    <EmptyTitle>No backups on this page</EmptyTitle>
                    <EmptyDescription>This page is past the end of the backup list.</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                    <NewButton isSecondary icon={ArrowLeft} onClick={() => model.actions.setPage(1)}>
                        First page
                    </NewButton>
                </EmptyContent>
            </Empty>
        );
    }

    return (
        <Empty size='compact'>
            <EmptyHeader>
                <EmptyMedia variant='icon'>
                    <Archive />
                </EmptyMedia>
                <EmptyTitle>No backups</EmptyTitle>
                <EmptyDescription>
                    {model.limit > 0
                        ? "This server doesn't have any backups yet."
                        : "Backups can't be created because this server's backup limit is 0."}
                </EmptyDescription>
            </EmptyHeader>
        </Empty>
    );
}

export default function BackupList({ model, className }: ViewProps<'server.backups'>) {
    const tableColumns = useMemo(() => columns(model), [model]);
    const usage = backupUsage(model);
    const canAdd = canAddBackup(model);
    const { pending } = model;
    const showProgress = model.permissions.create && model.limit > 0;

    return (
        <div className={className}>
            <div className={cn(glassCard, 'overflow-hidden')}>
                <div className='flex flex-wrap items-start gap-4 px-5 py-5'>
                    <div className='min-w-0 flex-1'>
                        <h2 className='text-lg font-semibold text-foreground'>Manage backups</h2>
                        {usage && <p className='mt-1 text-sm text-muted-foreground'>{usage}</p>}
                        {showProgress && (
                            <div
                                className='mt-3 h-1.5 max-w-xl overflow-hidden rounded-full bg-muted'
                                role='progressbar'
                                aria-label='Backups stored'
                                aria-valuemin={0}
                                aria-valuemax={model.limit}
                                aria-valuenow={Math.min(model.count, model.limit)}
                            >
                                <div
                                    className='h-full rounded-full bg-primary'
                                    style={{ width: `${Math.min(100, (model.count / model.limit) * 100)}%` }}
                                />
                            </div>
                        )}
                    </div>
                    {canAdd && <CreateBackupButton model={model} />}
                </div>
                <SpinnerOverlay visible={pending.download || pending.remove || pending.restore || pending.lock} fixed />
                {/* The table's pager is its second child; pad it inside the card. */}
                <div className='pb-4 [&>div:nth-child(2)]:px-5'>
                    <Table
                        rows={model.backups}
                        columns={tableColumns}
                        keyOf={(backup) => backup.uuid}
                        emptyState={<EmptyBackups model={model} />}
                        className='rounded-none border-0 bg-transparent'
                        pagination={{
                            ...model.pagination,
                            itemLabel: 'backups',
                            onPageSelect: model.actions.setPage,
                        }}
                    />
                </div>
            </div>
            <InfoStrip>
                <Icon icon={Info} aria-hidden className='size-5 shrink-0 text-primary' />
                <p>
                    <strong className='font-semibold text-foreground'>Locked backups</strong> will not be deleted when
                    creating a new backup.
                </p>
            </InfoStrip>
        </div>
    );
}
