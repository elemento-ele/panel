import { useState } from 'react';
import { Globe, Info, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateSubdomain, useDeleteSubdomain, useSubdomains } from '@/api/server/minecraft/queries';
import { useCurrentServer, useCurrentServerUuid } from '@/api/server/queries';
import { relationshipData } from '@/api/relationships';
import Spinner from '@/components/elements/Spinner';
import { HostimetHeading, InfoStrip, glassCard, orangeButton } from '@/components/elements/Hostimet';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import { ConfirmDialog } from './MinecraftShell';
import { ip } from '@/lib/formatters';

type SubdomainRecord = { id: string; type: string; name: string; content: string };

function SubdomainsHeader({
    configured,
    recordCount,
    zone,
    label,
    onLabelChange,
    creating,
    onCreate,
}: {
    configured: boolean;
    recordCount: number;
    zone: string | null | undefined;
    label: string;
    onLabelChange: (label: string) => void;
    creating: boolean;
    onCreate: () => void;
}) {
    return (
        <div className='flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4'>
            <div>
                <p className='flex items-center gap-2.5 font-semibold text-foreground'>
                    <Globe className='size-4 text-primary' aria-hidden /> Manage subdomains
                </p>
                <p className='mt-1 text-sm text-muted-foreground'>
                    {configured
                        ? `${recordCount} DNS records point at this server${zone ? ` under ${zone}` : ''}.`
                        : '0 subdomains are currently in use.'}
                </p>
            </div>
            {configured && (
                <div className='flex items-center gap-2'>
                    <input
                        value={label}
                        onChange={(event) => onLabelChange(event.target.value)}
                        placeholder='myserver'
                        aria-label='Subdomain name'
                        className='w-36 rounded-lg border border-border bg-input px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/60'
                    />
                    <span className='text-sm text-muted-foreground'>.{zone}</span>
                    <button type='button' className={orangeButton} disabled={creating} onClick={onCreate}>
                        {creating ? 'Creating…' : 'Create subdomain'}
                    </button>
                </div>
            )}
            {!configured && (
                <button
                    type='button'
                    className={orangeButton}
                    disabled
                    title='Subdomains are not enabled on this panel yet'
                >
                    Create subdomain
                </button>
            )}
        </div>
    );
}

function SubdomainRecords({
    loading,
    records,
    defaultAllocation,
    deleting,
    onDelete,
}: {
    loading: boolean;
    records: SubdomainRecord[];
    defaultAllocation: string;
    deleting: boolean;
    onDelete: (record: SubdomainRecord) => void;
}) {
    const [pendingDelete, setPendingDelete] = useState<SubdomainRecord | null>(null);

    return (
        <>
            {loading && (
                <div className='border-t border-border py-10'>
                    <Spinner centered />
                </div>
            )}
            {!loading && records.length === 0 && (
                <p className='border-t border-border px-5 py-10 text-center text-sm text-muted-foreground'>
                    No subdomains yet. Your server is reachable at {defaultAllocation || 'its allocation'}.
                </p>
            )}
            {!loading && records.length > 0 && (
                <ul className='divide-y divide-border border-t border-border'>
                    {records.map((record) => (
                        <li key={record.id} className='grid grid-cols-3 items-center gap-4 px-5 py-3.5 text-sm'>
                            <span className='truncate font-medium text-foreground'>
                                {record.name} <span className='text-xs text-muted-foreground'>({record.type})</span>
                            </span>
                            <span className='truncate text-muted-foreground'>{record.content}</span>
                            <span className='flex items-center justify-between gap-2'>
                                <span className='rounded-md border border-success/40 bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success'>
                                    Active
                                </span>
                                <button
                                    type='button'
                                    aria-label={`Delete ${record.name}`}
                                    className='rounded-lg border border-destructive/50 bg-destructive/15 p-2 text-destructive transition-colors hover:bg-destructive/25'
                                    disabled={deleting}
                                    onClick={() => setPendingDelete(record)}
                                >
                                    <Trash2 className='size-4' aria-hidden />
                                </button>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {pendingDelete && (
                <ConfirmDialog
                    title={`Delete DNS record ${pendingDelete.name}?`}
                    message='This DNS record will be removed from Cloudflare.'
                    confirmLabel='Delete'
                    busy={deleting}
                    onConfirm={() => {
                        onDelete(pendingDelete);
                        setPendingDelete(null);
                    }}
                    onCancel={() => setPendingDelete(null)}
                />
            )}
        </>
    );
}

export default function SubdomainsPage() {
    const uuid = useCurrentServerUuid() ?? '';
    const server = useCurrentServer();
    const allocations = relationshipData(server?.attributes.relationships?.allocations);
    const subdomains = useSubdomains(uuid);
    const create = useCreateSubdomain(uuid);
    const remove = useDeleteSubdomain(uuid);
    const [label, setLabel] = useState('');

    const configured = subdomains.data?.meta.configured ?? false;
    const zone = subdomains.data?.meta.zone_name;
    const records = subdomains.data?.data ?? [];
    const defaultAllocation = allocations
        .filter(({ attributes }) => attributes.is_default)
        .map(({ attributes }) => `${attributes.ip_alias || ip(attributes.ip)}:${attributes.port}`)
        .join(', ');

    const doCreate = () => {
        if (!label.trim()) {
            toast.error('Enter a subdomain name first.');

            return;
        }

        create.mutate(
            { name: label.trim().toLowerCase() },
            {
                onSuccess: (result) => {
                    toast.success(`Subdomain ${String(result.name)} created. DNS can take a few minutes.`);
                    setLabel('');
                },
            }
        );
    };

    return (
        <ServerContentBlock title='Subdomains'>
            <HostimetHeading label='Server subdomains' title='Subdomains' icon={Globe} />
            <div className={glassCard}>
                <SubdomainsHeader
                    configured={configured}
                    recordCount={records.length}
                    zone={zone}
                    label={label}
                    onLabelChange={setLabel}
                    creating={create.isPending}
                    onCreate={doCreate}
                />
                <div className='grid grid-cols-3 gap-4 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground'>
                    <span>Subdomain</span>
                    <span>Allocation</span>
                    <span>Status</span>
                </div>
                <SubdomainRecords
                    loading={subdomains.isLoading}
                    records={records}
                    defaultAllocation={defaultAllocation}
                    deleting={remove.isPending}
                    onDelete={(record) =>
                        remove.mutate(record.id, {
                            onSuccess: () => toast.success('DNS record deleted'),
                        })
                    }
                />
            </div>
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    {configured
                        ? 'Subdomains create real Cloudflare A or CNAME + SRV records (DNS only, never proxied) pointing at the game server.'
                        : 'Subdomains are not enabled on this panel yet. An admin must enable them in Admin → Settings → Subdomains first — no fake DNS is created here.'}
                </span>
            </InfoStrip>
            {(subdomains.data?.meta.warnings ?? []).map((warning) => (
                <InfoStrip key={warning}>
                    <Info className='size-5 shrink-0 text-primary' aria-hidden />
                    <span>{warning}</span>
                </InfoStrip>
            ))}
        </ServerContentBlock>
    );
}
