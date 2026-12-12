import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn, Icon } from '@/sdk';

/** Shared Hostimet design pieces, matching the generated page designs. */

export const glassCard =
    'rounded-2xl border border-border bg-card backdrop-blur-md shadow-[0_18px_50px_rgb(0_0_0/0.35)]';

export const glassPanel = 'rounded-2xl border border-border bg-card/80 backdrop-blur-md';

export const orangeButton =
    'inline-flex items-center justify-center gap-2 rounded-xl border border-primary/60 bg-[linear-gradient(180deg,#ffa03d,#ff7a1a)] px-4 py-2 text-sm font-semibold text-white no-underline shadow-[0_10px_28px_rgb(255_122_26/0.35)] transition-[filter] duration-150 hover:brightness-110 disabled:cursor-default disabled:opacity-50';

export const darkButton =
    'inline-flex items-center justify-center gap-2 rounded-xl border border-primary/35 bg-popover/70 backdrop-blur-md px-4 py-2 text-sm font-semibold text-foreground no-underline transition-colors duration-150 hover:border-primary/60 hover:bg-secondary disabled:cursor-default disabled:opacity-50';

export const sectionLabel = 'text-[11px] font-bold uppercase tracking-[0.28em] text-primary';

export function StatusPill({ online, label }: { online: boolean; label?: string }) {
    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                online
                    ? 'border-success/50 bg-success/15 text-success'
                    : 'border-destructive/50 bg-destructive/15 text-destructive'
            )}
        >
            <span className={cn('size-1.5 rounded-full', online ? 'bg-success' : 'bg-destructive')} />
            {label ?? (online ? 'Online' : 'Offline')}
        </span>
    );
}

interface HostimetHeadingProps {
    /** Small orange uppercase label above the heading, e.g. "SERVER CONSOLE". */
    label: string;
    title: string;
    icon: LucideIcon;
    /** Server run state; omit on pages without a server. */
    state?: 'offline' | 'starting' | 'running' | 'stopping' | null;
    actions?: ReactNode;
    description?: ReactNode;
}

/** The design's page heading: orange label, orange icon chip, futuristic title, Online pill. */
export function HostimetHeading({ label, title, icon, state, actions, description }: HostimetHeadingProps) {
    return (
        <div className='mb-6'>
            <p className={sectionLabel}>{label}</p>
            <div className='mt-2 flex flex-wrap items-center gap-4'>
                <span className='flex size-12 shrink-0 items-center justify-center rounded-2xl border border-primary/50 bg-[linear-gradient(180deg,rgb(255_160_61/0.35),rgb(255_122_26/0.18))] text-primary shadow-[0_10px_28px_rgb(255_122_26/0.25)] [&_svg]:size-6'>
                    <Icon icon={icon} aria-hidden />
                </span>
                <h1 className='min-w-0 flex-1 font-header text-3xl font-bold tracking-wide text-foreground sm:text-4xl'>
                    {title}
                </h1>
                {state !== undefined && state !== null && (
                    <StatusPill
                        online={state === 'running'}
                        label={state === 'running' ? 'Online' : state === 'offline' ? 'Offline' : state}
                    />
                )}
                {actions}
            </div>
            {description && <p className='mt-2 text-sm text-muted-foreground'>{description}</p>}
        </div>
    );
}

/** Info strip with the design's orange left border. */
export function InfoStrip({ children }: { children: ReactNode }) {
    return (
        <div className='mt-4 flex items-center gap-3 rounded-2xl border border-border border-l-4 border-l-primary bg-card/80 px-5 py-4 text-sm text-muted-foreground backdrop-blur-md'>
            {children}
        </div>
    );
}
