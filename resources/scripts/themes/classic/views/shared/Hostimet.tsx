import { createContext, useContext, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn, Icon } from '@/sdk';

/** Shared Hostimet design pieces: flat navy surfaces, solid orange accent, no glow. */

export const glassCard = 'rounded-lg border border-border bg-card shadow-sm';

export const glassPanel = 'rounded-lg border border-border bg-card/80';

export const orangeButton =
    'inline-flex items-center justify-center gap-2 rounded-lg border border-primary bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground no-underline transition-colors duration-150 hover:border-primary/80 hover:bg-primary/85 disabled:cursor-default disabled:opacity-50';

export const darkButton =
    'inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-popover px-4 py-2 text-sm font-semibold text-foreground no-underline transition-colors duration-150 hover:border-primary/50 hover:bg-secondary disabled:cursor-default disabled:opacity-50';

export const sectionLabel = 'hostimet-section-label font-bold uppercase text-primary';

export function StatusPill({ online, label }: { online: boolean; label?: string }) {
    return (
        <span
            className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold',
                online
                    ? 'border-success/40 bg-success/10 text-success'
                    : 'border-destructive/40 bg-destructive/10 text-destructive'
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

/** Page heading: orange label, flat icon chip, title, status pill. */
export function HostimetHeading({ label, title, icon, state: stateProp, actions, description }: HostimetHeadingProps) {
    const contextState = useContext(HostimetServerStateContext);
    const state = stateProp === undefined ? contextState : stateProp;
    const pillLabels = { running: 'Online', offline: 'Offline', starting: 'Starting', stopping: 'Stopping' };
    const pillLabel = state ? pillLabels[state] : '';

    return (
        <div className='mb-5'>
            <p className={sectionLabel}>{label}</p>
            <div className='mt-1.5 flex flex-wrap items-center gap-3'>
                <span className='flex size-10 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary [&_svg]:size-5'>
                    <Icon icon={icon} aria-hidden />
                </span>
                <h1 className='min-w-0 flex-1 font-header text-2xl font-bold text-foreground sm:text-3xl'>{title}</h1>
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
        <div className='mt-4 flex items-center gap-3 rounded-lg border border-border border-l-2 border-l-primary bg-card px-4 py-3 text-sm text-muted-foreground'>
            {children}
        </div>
    );
}
