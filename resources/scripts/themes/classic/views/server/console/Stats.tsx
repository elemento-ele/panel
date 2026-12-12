import type { ReactNode } from 'react';
import { Clock, CloudDownload, CloudUpload, Cpu, Database, MemoryStick, Wifi, type LucideIcon } from 'lucide-react';
import { bytesToString, cn, CopyOnClick, Icon } from '@/sdk';
import type { ServerRunState, ServerStatMetric, ViewProps } from '@/sdk/theme';
import { glassCard, glassPanel } from '@/components/elements/Hostimet';

/** "1d 2h 3m", or "2h 3m 4s" under a day. */
function UptimeDuration({ seconds }: { seconds: number }) {
    const days = Math.floor(seconds / (24 * 60 * 60));
    const hours = Math.floor((Math.floor(seconds) / 60 / 60) % 24);
    const remainder = Math.floor(seconds - hours * 60 * 60);
    const minutes = Math.floor((remainder / 60) % 60);

    if (days > 0) {
        return (
            <>
                {days}d {hours}h {minutes}m
            </>
        );
    }

    return (
        <>
            {hours}h {minutes}m {remainder % 60}s
        </>
    );
}

function Uptime({ state, uptime }: { state: ServerRunState | null; uptime: number }) {
    if (state === null) {
        return 'Offline';
    }

    if (uptime > 0) {
        return <UptimeDuration seconds={uptime / 1000} />;
    }

    return state.charAt(0).toUpperCase() + state.slice(1);
}

const barClass = (metric: ServerStatMetric) =>
    metric.alarm === 'danger'
        ? 'bg-destructive'
        : metric.alarm === 'warning'
          ? 'bg-warning'
          : 'bg-[linear-gradient(90deg,#ff7a1a,#ffa03d)]';

interface UsageCardProps {
    icon: LucideIcon;
    label: string;
    value: ReactNode;
    limit: ReactNode;
    /** 0-100 for the orange progress bar. */
    percent: number;
    metric: ServerStatMetric;
    unavailable?: boolean;
}

/** The design's stat card: label and big value left, orange icon chip right, progress bar below. */
function UsageCard({ icon, label, value, limit, percent, metric, unavailable = false }: UsageCardProps) {
    return (
        <div className={cn(glassCard, 'p-5')}>
            <div className='flex items-start justify-between gap-4'>
                <div className='min-w-0'>
                    <p className='text-sm text-muted-foreground'>{label}</p>
                    <p className='mt-1 truncate text-xl font-bold text-foreground'>
                        <span className={unavailable ? 'text-muted-foreground' : undefined}>{value}</span>{' '}
                        <span className='text-sm font-medium text-muted-foreground'>{limit}</span>
                    </p>
                </div>
                <span className='flex size-12 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(180deg,#ffa03d,#ff7a1a)] text-white shadow-[0_10px_28px_rgb(255_122_26/0.35)] [&_svg]:size-6'>
                    <Icon icon={icon} aria-hidden />
                </span>
            </div>
            <div
                role='progressbar'
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(Math.min(100, Math.max(0, percent)))}
                className='mt-4 h-1.5 overflow-hidden rounded-full bg-popover'
            >
                <div
                    className={cn('h-full rounded-full transition-[width] duration-500', barClass(metric))}
                    style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
                />
            </div>
        </div>
    );
}

function Detail({ icon, label, value }: { icon: LucideIcon; label: string; value: ReactNode }) {
    return (
        <div className={cn(glassPanel, 'flex min-w-0 items-center gap-3 px-4 py-3')}>
            <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary [&_svg]:size-4'>
                <Icon icon={icon} aria-hidden />
            </span>
            <div className='min-w-0'>
                <p className='text-xs text-muted-foreground'>{label}</p>
                <p className='truncate text-sm font-semibold text-foreground'>{value}</p>
            </div>
        </div>
    );
}

const percentOf = (metric: ServerStatMetric) => (metric.limit ? (metric.value / metric.limit) * 100 : 0);
const limitLabel = (limit: string | null) => `/ ${limit ?? 'Unlimited'}`;
const bytesLimit = (limit: number) => (limit ? bytesToString(limit) : null);

export default function Stats({ model, className }: ViewProps<'server.stats'>) {
    const offline = model.state === 'offline';
    const address = model.address ?? 'n/a';
    const { cpu, memory, disk } = model;

    return (
        <div className={className}>
            <div className='grid grid-cols-1 gap-4 md:grid-cols-3'>
                <UsageCard
                    icon={Cpu}
                    label='CPU Usage:'
                    value={offline ? 'Offline' : `${cpu.value.toFixed(2)}%`}
                    limit={offline ? '' : limitLabel(cpu.limit ? `${cpu.limit}%` : null)}
                    // Unlimited CPU is a percent of one core, so the value itself fills the bar.
                    percent={offline ? 0 : cpu.limit ? percentOf(cpu) : cpu.value}
                    metric={cpu}
                    unavailable={offline}
                />
                <UsageCard
                    icon={MemoryStick}
                    label='Memory Usage:'
                    value={offline ? 'Offline' : bytesToString(memory.value)}
                    limit={offline ? '' : limitLabel(bytesLimit(memory.limit))}
                    percent={offline ? 0 : percentOf(memory)}
                    metric={memory}
                    unavailable={offline}
                />
                <UsageCard
                    icon={Database}
                    label='Disk Usage:'
                    value={bytesToString(disk.value)}
                    limit={limitLabel(bytesLimit(disk.limit))}
                    percent={percentOf(disk)}
                    metric={disk}
                />
            </div>
            <div className='mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'>
                <CopyOnClick text={address}>
                    <Detail icon={Wifi} label='Address' value={address} />
                </CopyOnClick>
                <Detail icon={Clock} label='Uptime' value={<Uptime state={model.state} uptime={model.uptime} />} />
                <Detail
                    icon={CloudDownload}
                    label='Network (Inbound)'
                    value={offline ? 'Offline' : bytesToString(model.network.rx)}
                />
                <Detail
                    icon={CloudUpload}
                    label='Network (Outbound)'
                    value={offline ? 'Offline' : bytesToString(model.network.tx)}
                />
            </div>
        </div>
    );
}
