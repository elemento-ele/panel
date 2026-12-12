import { useMemo } from 'react';
import { Info, Users } from 'lucide-react';
import {
    actionsColumn,
    Badge,
    DeleteAction,
    Dialog,
    EditAction,
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    Icon,
    PanelLink,
    RowActions,
    SpinnerOverlay,
    Table,
    type SubuserListModel,
    type SubuserSummary,
    type TableColumn,
} from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { glassCard, InfoStrip, orangeButton } from '../../shared/Hostimet';

const NewUserButton = ({ model }: { model: SubuserListModel }) => (
    <PanelLink destination={{ to: '/server/$id/users/new', params: { id: model.serverId } }} className={orangeButton}>
        New user
    </PanelLink>
);

function SubuserActions({ model, subuser }: { model: SubuserListModel; subuser: SubuserSummary }) {
    if (subuser.self) {
        return null;
    }

    return (
        <RowActions>
            {model.canUpdate && (
                <Dialog.Trigger
                    trigger={({ onClick }) => <EditAction aria-label={`Edit ${subuser.email}`} onClick={onClick} />}
                >
                    {({ open, onClose }) =>
                        open && <View name='server.subuserForm' subuser={subuser} onClose={onClose} />
                    }
                </Dialog.Trigger>
            )}
            {model.canDelete && (
                <Dialog.ConfirmTrigger
                    title='Delete this subuser?'
                    confirm='Yes, remove subuser'
                    preventExternalClose={model.deleting}
                    pending={model.deleting}
                    onConfirmed={(_event, close) => {
                        void model.remove(subuser.uuid).then(close);
                    }}
                    trigger={({ onClick }) => <DeleteAction aria-label={`Delete ${subuser.email}`} onClick={onClick} />}
                >
                    <SpinnerOverlay visible={model.deleting} />
                    Are you sure you wish to remove this subuser? They will have all access to this server revoked
                    immediately.
                </Dialog.ConfirmTrigger>
            )}
        </RowActions>
    );
}

function columns(model: SubuserListModel): TableColumn<SubuserSummary>[] {
    return [
        {
            id: 'name',
            label: 'Name',
            sortValue: (subuser) => subuser.email,
            cell: (subuser) => {
                const name = subuser.email.split('@')[0] || subuser.email;

                return (
                    <div className='flex min-w-44 items-center gap-3'>
                        <span
                            aria-hidden
                            className='flex size-10 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-sm font-semibold text-primary uppercase'
                        >
                            {name.charAt(0)}
                        </span>
                        <div className='min-w-0'>
                            <p className='truncate font-semibold text-foreground'>{name}</p>
                            <p className='truncate text-xs text-muted-foreground'>{subuser.email}</p>
                        </div>
                    </div>
                );
            },
        },
        {
            id: 'email',
            label: 'Email',
            sortValue: (subuser) => subuser.email,
            cell: (subuser) => <span className='text-sm text-foreground/90'>{subuser.email}</span>,
            headerClassName: 'hidden lg:table-cell',
            cellClassName: 'hidden lg:table-cell',
        },
        {
            id: 'permissions',
            label: 'Permissions',
            sortValue: (subuser) => subuser.permissionCount,
            cell: (subuser) => <span className='text-sm text-muted-foreground'>{subuser.permissionCount}</span>,
            headerClassName: 'hidden md:table-cell w-32',
            cellClassName: 'hidden md:table-cell w-32',
        },
        {
            id: '2fa_enabled',
            label: '2FA Enabled',
            sortValue: (subuser) => subuser.twoFactor,
            cell: (subuser) => (
                <Badge
                    tone={subuser.twoFactor ? 'success' : 'neutral'}
                    variant='soft'
                    className='inline-flex min-w-16 items-center justify-center rounded-md px-2.5 py-1 font-semibold'
                >
                    {subuser.twoFactor ? 'Yes' : 'No'}
                </Badge>
            ),
            headerClassName: 'hidden sm:table-cell w-32',
            cellClassName: 'hidden sm:table-cell w-32',
        },
        {
            ...actionsColumn(2, (subuser) => <SubuserActions model={model} subuser={subuser} />),
            label: 'Actions',
        },
    ];
}

export default function SubuserList({ model, className }: ViewProps<'server.subusers'>) {
    const tableColumns = useMemo(() => columns(model), [model]);

    return (
        <div className={className}>
            <section className={`${glassCard} overflow-hidden`}>
                <div className='flex flex-wrap items-center gap-3 border-b border-border px-5 py-4'>
                    <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-5'>
                        <Icon icon={Users} aria-hidden />
                    </span>
                    <div className='min-w-0 flex-1'>
                        <h2 className='text-base font-semibold text-foreground'>Manage subusers</h2>
                        <p className='mt-0.5 text-sm text-muted-foreground'>
                            {model.subusers.length} {model.subusers.length === 1 ? 'subuser has' : 'subusers have'}{' '}
                            access to this server.
                        </p>
                    </div>
                    {model.canCreate && <NewUserButton model={model} />}
                </div>
                <Table
                    rows={model.subusers}
                    columns={tableColumns}
                    keyOf={(subuser) => subuser.uuid}
                    className='rounded-none border-0 bg-transparent [&_td]:px-5 [&_td]:py-3.5 [&_th]:px-5 [&_th]:text-sm [&_th]:font-medium [&_th]:tracking-normal [&_th]:normal-case'
                    emptyState={
                        <Empty size='compact'>
                            <EmptyHeader>
                                <EmptyMedia variant='icon'>
                                    <Users />
                                </EmptyMedia>
                                <EmptyTitle>No subusers</EmptyTitle>
                                <EmptyDescription>
                                    Add users to give them access to this server with the permissions you choose.
                                </EmptyDescription>
                            </EmptyHeader>
                            {model.canCreate && (
                                <EmptyContent>
                                    <NewUserButton model={model} />
                                </EmptyContent>
                            )}
                        </Empty>
                    }
                />
            </section>
            <InfoStrip>
                <Icon icon={Info} aria-hidden className='size-5 shrink-0 text-primary' />
                <span className='text-foreground/90'>Subusers only get the permissions you give them.</span>
            </InfoStrip>
        </div>
    );
}
