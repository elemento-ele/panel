import { Badge, bytesToString, cn, Spinner } from '@/sdk';
import type { ServerCardState, ServerUnavailableReason, UiTone, ViewProps } from '@/sdk/theme';

const unavailableLabels = {
    suspended: 'Suspended',
    'connection-error': 'Connection Error',
    maintenance: 'Under Maintenance',
    transferring: 'Transferring',
    installing: 'Installing',
    'restoring-backup': 'Restoring Backup',
    unavailable: 'Unavailable',
} as const;

const unavailableTones = {
    suspended: 'danger',
    'connection-error': 'danger',
    maintenance: 'warning',
    transferring: 'neutral',
    installing: 'neutral',
    'restoring-backup': 'neutral',
    unavailable: 'neutral',
} satisfies Record<ServerUnavailableReason, UiTone>;

function MetricsContent({ state }: { state: ServerCardState }) {
    if (state.kind === 'loading') {
        return (
            <div className='flex items-center min-[420px]:col-span-2'>
                <Spinner size='small' />
            </div>
        );
    }

    if (state.kind === 'unavailable') {
        return (
            <div className='min-[420px]:col-span-2'>
                <Badge tone={unavailableTones[state.reason]}>{unavailableLabels[state.reason]}</Badge>
            </div>
        );
    }

    return (
        <>
            {[
                {
                    label: 'CPU',
                    metric: state.cpu,
                    value: `${state.cpu.value.toFixed(2)}%`,
                    limit: state.cpu.limit === 0 ? 'Unlimited' : `${state.cpu.limit}%`,
                },
                {
                    label: 'RAM',
                    metric: state.memory,
                    value: bytesToString(state.memory.value),
                    limit: state.memory.limit === 0 ? 'Unlimited' : bytesToString(state.memory.limit),
                },
                {
                    label: 'Disk',
                    metric: state.disk,
                    value: bytesToString(state.disk.value),
                    limit: state.disk.limit === 0 ? 'Unlimited' : bytesToString(state.disk.limit),
                },
            ].map(({ label, metric, value, limit }) => (
                <p key={label} className='min-w-0 truncate text-sm'>
                    <span className='text-muted-foreground'>{label}: </span>
                    <span
                        className={cn(
                            'font-medium',
                            metric.alarm === 'danger' ? 'text-destructive' : 'text-foreground'
                        )}
                    >
                        {value}
                    </span>
                    <span className='text-muted-foreground'> / {limit}</span>
                </p>
            ))}
        </>
    );
}

/**
 * `contents`, so the address and the three usage figures share the card
 * body's two-column grid: IP beside CPU, RAM beside Disk.
 */
export default function ServerCardMetrics({ model, className }: ViewProps<'dashboard.serverCard.metrics'>) {
    return (
        <div className={cn('contents', className)}>
            <MetricsContent state={model.state} />
        </div>
    );
}
