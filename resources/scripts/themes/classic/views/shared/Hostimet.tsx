import { createContext, useContext, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn, Icon } from '@/sdk';

/** Shared Hostimet design pieces, matching the generated page designs. */

export const glassCard = 'rounded-2xl border border-border bg-card backdrop-blur-md hostimet-shadow-card';

export const glassPanel = 'rounded-2xl border border-border bg-card/80 backdrop-blur-md';

export const orangeButton =
    'inline-flex items-center justify-center gap-2 rounded-xl border border-primary/60 hostimet-gradient px-4 py-2 text-sm font-semibold text-foreground no-underline hostimet-shadow-orange transition-[filter] duration-150 hover:brightness-110 disabled:cursor-default disabled:opacity-50';

export const darkButton =
    'inline-flex items-center justify-center gap-2 rounded-xl border border-primary/35 bg-popover/70 backdrop-blur-md px-4 py-2 text-sm font-semibold text-foreground no-underline transition-colors duration-150 hover:border-primary/60 hover:bg-secondary disabled:cursor-default disabled:opacity-50';

export const sectionLabel = 'hostimet-section-label font-bold uppercase text-primary';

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

export type HostimetServerState = 'offline' | 'starting' | 'running' | 'stopping';

/** The shell provides the current server's run state so page headings can show the Online pill. */
export const HostimetServerStateContext = createContext<HostimetServerState | null>(null);

interface HostimetHeadingProps {
    /** Small orange uppercase label above the heading, e.g. "SERVER CONSOLE". */
    label: string;
    title: string;
    icon: LucideIcon;
    /** Server run state; omit on pages without a server. */
    state?: HostimetServerState | null;
    actions?: ReactNode;
    description?: ReactNode;
}

/** The design's page heading: orange label, orange icon chip, futuristic title, Online pill. */
export function HostimetHeading({ label, title, icon, state: stateProp, actions, description }: HostimetHeadingProps) {
    const contextState = useContext(HostimetServerStateContext);
    const state = stateProp === undefined ? contextState : stateProp;
    const pillLabels = { running: 'Online', offline: 'Offline', starting: 'starting', stopping: 'stopping' };
    const pillLabel = state ? pillLabels[state] : '';

    return (
        <div className='mb-6'>
            <p className={sectionLabel}>{label}</p>
            <div className='mt-2 flex flex-wrap items-center gap-4'>
                <span className='flex size-12 shrink-0 items-center justify-center rounded-2xl border border-primary/50 hostimet-gradient-soft text-primary hostimet-shadow-chip [&_svg]:size-6'>
                    <Icon icon={icon} aria-hidden />
                </span>
                <h1 className='min-w-0 flex-1 font-header text-3xl font-bold tracking-wide text-foreground sm:text-4xl'>
                    {title}
                </h1>
                {state !== undefined && state !== null && <StatusPill online={state === 'running'} label={pillLabel} />}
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
