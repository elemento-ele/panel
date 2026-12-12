import { useState } from 'react';
import { RefreshCw, Server, TriangleAlert } from 'lucide-react';
import { useNodeHealth, type NodeHealthEntry } from '@/api/admin/health/queries';
import Spinner from '@/components/elements/Spinner';
import { darkButton, glassCard, sectionLabel } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';

/**
 * Admin node health: live Wings system information per node (daemon
 * version, OS/architecture, CPU threads, host memory), server/allocation
 * counts, allocated memory/disk percentages and threshold alerts.
 * Unreachable nodes show their real connection error.
 */

const formatBytes = (bytes: number | null): string => {
    if (bytes === null) {
        return 'Unknown';
    }

    const gib = bytes / 1024 ** 3;

    return gib >= 1 ? `${gib.toFixed(1)} GiB` : `${Math.round(bytes / 1024 ** 2)} MiB`;
};

function barClass(percent: number): string {
    if (percent > 90) {
        return 'bg-destructive';
    }

    if (percent > 75) {
        return 'bg-primary';
    }

    return 'bg-success';
}

function PercentBar({ label, percent, detail }: { label: string; percent: number; detail: string }) {
    const clamped = Math.min(100, Math.max(0, percent));

    return (
        <div>
            <div className='flex flex-wrap justify-between gap-2 text-xs text-muted-foreground'>
                <span>{label}</span>
                <span>
                    {percent.toFixed(1)}% allocated · {detail}
                </span>
            </div>
            <div className='mt-1 h-1.5 overflow-hidden rounded bg-popover' role='presentation'>
                <div className={cn('h-full rounded', barClass(percent))} style={{ width: `${clamped}%` }} />
            </div>
        </div>
    );
}

function NodeHealthCard({ node }: { node: NodeHealthEntry }) {
    return (
        <section className={`${glassCard} p-4`}>
            <div className='flex flex-wrap items-center gap-2'>
                <h3 className='min-w-0 flex-1 truncate text-base font-semibold text-foreground'>{node.name}</h3>
                <span
                    className={cn(
                        'inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold',
                        node.reachable
                            ? 'border-success/40 bg-success/10 text-success'
                            : 'border-destructive/40 bg-destructive/10 text-destructive'
                    )}
                >
                    <span className={cn('size-1.5 rounded-full', node.reachable ? 'bg-success' : 'bg-destructive')} />
                    {node.reachable ? 'Wings online' : 'Wings unreachable'}
                </span>
            </div>
            <p className='mt-0.5 break-all text-xs text-muted-foreground'>{node.fqdn}</p>

            {node.reachable ? (
                <dl className='mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm'>
                    <div>
                        <dt className='text-xs text-muted-foreground'>Wings version</dt>
                        <dd className='text-foreground'>{node.daemonVersion ?? 'Unknown'}</dd>
                    </div>
                    <div>
                        <dt className='text-xs text-muted-foreground'>OS / arch</dt>
                        <dd className='text-foreground'>
                            {[node.os, node.architecture].filter(Boolean).join(' / ') || 'Unknown'}
                        </dd>
                    </div>
                    <div>
                        <dt className='text-xs text-muted-foreground'>CPU threads</dt>
                        <dd className='text-foreground'>{node.cpuThreads ?? 'Unknown'}</dd>
                    </div>
                    <div>
                        <dt className='text-xs text-muted-foreground'>Host memory</dt>
                        <dd className='text-foreground'>{formatBytes(node.memoryBytes)}</dd>
                    </div>
                    <div>
                        <dt className='text-xs text-muted-foreground'>Servers</dt>
                        <dd className='text-foreground'>{node.serversCount}</dd>
                    </div>
                    <div>
                        <dt className='text-xs text-muted-foreground'>Allocations used</dt>
                        <dd className='text-foreground'>
                            {node.allocationsUsed} / {node.allocationsTotal}
                        </dd>
                    </div>
                </dl>
            ) : (
                <p className='mt-3 flex gap-2 break-words text-sm text-muted-foreground'>
                    <TriangleAlert className='mt-0.5 size-4 shrink-0 text-destructive' aria-hidden />
                    {node.error ?? 'Wings did not answer.'} Counts below are from the panel database.
                </p>
            )}

            <div className='mt-4 space-y-3'>
                <PercentBar
                    label='Memory'
                    percent={node.memoryAllocatedPercent}
                    detail={`${node.memoryCapacityMib.toLocaleString()} MiB capacity`}
                />
                <PercentBar
                    label='Disk'
                    percent={node.diskAllocatedPercent}
                    detail={`${node.diskCapacityMib.toLocaleString()} MiB capacity`}
                />
            </div>

            {node.alerts.length > 0 && (
                <ul className='mt-4 space-y-1.5'>
                    {node.alerts.map((alert) => (
                        <li key={alert.message} className='flex gap-2 text-sm text-muted-foreground'>
                            <TriangleAlert
                                className={cn(
                                    'mt-0.5 size-4 shrink-0',
                                    alert.level === 'critical' ? 'text-destructive' : 'text-primary'
                                )}
                                aria-hidden
                            />
                            {alert.message}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

export default function NodeHealthSection() {
    const health = useNodeHealth();
    const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);

    const refresh = () => {
        void health.refetch().then(() => setRefreshedAt(new Date()));
    };

    return (
        <div className='mb-6'>
            <div className='flex flex-wrap items-center gap-3'>
                <div className='min-w-0 flex-1'>
                    <p className={sectionLabel}>Node health</p>
                    <h2 className='mt-1 flex items-center gap-2 font-header text-xl font-bold text-foreground'>
                        <Server className='size-5 text-primary' aria-hidden />
                        Wings nodes
                    </h2>
                    <p className='mt-1 text-sm text-muted-foreground'>
                        Live daemon info from Wings. Memory and disk percentages are allocated amounts against node
                        capacity, not live host usage.
                        {health.data?.latestDaemonVersion &&
                            ` Latest known Wings release: ${health.data.latestDaemonVersion}.`}
                        {refreshedAt && ` Refreshed ${refreshedAt.toLocaleTimeString()}.`}
                    </p>
                </div>
                <button type='button' onClick={refresh} disabled={health.isFetching} className={darkButton}>
                    <RefreshCw className={cn('size-4', health.isFetching && 'animate-spin')} aria-hidden />
                    Refresh
                </button>
            </div>

            {health.isLoading && (
                <div className='py-8'>
                    <Spinner centered />
                </div>
            )}
            {health.isError && (
                <p className='mt-4 text-sm text-muted-foreground'>
                    Node health could not be loaded. Check your admin permissions and try Refresh.
                </p>
            )}
            {health.data && health.data.nodes.length === 0 && (
                <p className='mt-4 text-sm text-muted-foreground'>
                    No nodes yet. Create a node to see its health here.
                </p>
            )}
            {health.data && health.data.nodes.length > 0 && (
                <div className='mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2'>
                    {health.data.nodes.map((node) => (
                        <NodeHealthCard key={node.id} node={node} />
                    ))}
                </div>
            )}
        </div>
    );
}
