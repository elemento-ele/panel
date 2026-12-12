import { useState, type ReactNode } from 'react';
import { Info, Search, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useCurrentServer } from '@/api/server/queries';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import { HostimetHeading, InfoStrip, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';

/**
 * Shared frame for the Minecraft pages from the Hostimet designs. Pages whose
 * backend feature is not installed on this panel render the design's structure
 * with an honest notice and empty state instead of fake catalog data.
 */
export function MinecraftPage({
    label,
    title,
    icon,
    children,
}: {
    label: string;
    title: string;
    icon: LucideIcon;
    children: ReactNode;
}) {
    const server = useCurrentServer();

    return (
        <ServerContentBlock title={title}>
            <HostimetHeading label={label} title={title} icon={icon} />
            {children}
            {server && <span className='sr-only'>{server.attributes.name}</span>}
        </ServerContentBlock>
    );
}

export function BrowseShell({
    noun,
    installedLabel,
    notice,
}: {
    noun: string;
    installedLabel: string;
    notice: string;
}) {
    const [tab, setTab] = useState<'browse' | 'installed'>('browse');
    const [query, setQuery] = useState('');

    return (
        <>
            <div className='flex gap-6 border-b border-border'>
                {(
                    [
                        ['browse', `Browse ${noun}`],
                        ['installed', installedLabel],
                    ] as const
                ).map(([id, text]) => (
                    <button
                        key={id}
                        type='button'
                        onClick={() => setTab(id)}
                        className={cn(
                            'cursor-pointer border-0 bg-transparent pb-3 text-sm font-semibold transition-colors',
                            tab === id ? 'hostimet-tab-active' : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        {text}
                    </button>
                ))}
            </div>
            <div className='mt-4 flex gap-3'>
                <label className='flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-border bg-input px-3 py-2.5 focus-within:border-primary/60'>
                    <Search className='size-4 shrink-0 text-muted-foreground' aria-hidden />
                    <input
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={`Search for a ${noun.replace(/s$/, '')}`}
                        className='min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground'
                    />
                </label>
                <button type='button' className={darkButton} disabled title='Filters need the installer extension'>
                    Filters
                </button>
            </div>
            <div className={cn(glassCard, 'mt-4 px-6 py-14 text-center')}>
                <p className='font-header text-lg font-bold text-foreground'>
                    {tab === 'browse' ? `No ${noun} to show yet` : `Nothing installed yet`}
                </p>
                <p className='mx-auto mt-2 max-w-md text-sm text-muted-foreground'>
                    {query ? `No results for "${query}". The catalog is empty until the installer is enabled.` : notice}
                </p>
            </div>
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>{notice}</span>
            </InfoStrip>
        </>
    );
}

/**
 * In-page install confirmation. window.confirm is silently suppressed in some
 * browser/iframe contexts (returns false with no dialog), which made Install
 * clicks look like silent no-ops — never use it for installs.
 */
export function ConfirmDialog({
    title,
    message,
    confirmLabel,
    busy,
    busyLabel = 'Installing…',
    onConfirm,
    onCancel,
}: {
    title: string;
    message: string;
    confirmLabel: string;
    busy?: boolean;
    busyLabel?: string;
    onConfirm: () => void;
    onCancel: () => void;
}) {
    return (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4' role='presentation'>
            <div
                role='alertdialog'
                aria-modal='true'
                aria-label={title}
                className={cn(glassCard, 'w-full max-w-md bg-popover p-6')}
            >
                <p className='flex items-center gap-2.5 font-header text-lg font-bold text-foreground'>
                    <TriangleAlert className='size-5 shrink-0 text-primary' aria-hidden />
                    {title}
                </p>
                <p className='mt-3 text-sm leading-relaxed text-muted-foreground'>{message}</p>
                <div className='mt-6 flex justify-end gap-3'>
                    <button type='button' className={darkButton} disabled={busy} onClick={onCancel}>
                        Cancel
                    </button>
                    <button type='button' className={orangeButton} disabled={busy} onClick={onConfirm}>
                        {busy ? busyLabel : confirmLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}
