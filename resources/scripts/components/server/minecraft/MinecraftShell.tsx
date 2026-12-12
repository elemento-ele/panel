import { useState, type ReactNode } from 'react';
import { Info, Search, type LucideIcon } from 'lucide-react';
import { useCurrentServer } from '@/api/server/queries';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import { HostimetHeading, InfoStrip, darkButton, glassCard } from '@/components/elements/Hostimet';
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
                            tab === id
                                ? 'text-white shadow-[inset_0_-2px_0_#ff7a1a]'
                                : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        {text}
                    </button>
                ))}
            </div>
            <div className='mt-4 flex gap-3'>
                <label className='flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-border bg-input px-3 py-2.5 backdrop-blur-md focus-within:border-primary/60'>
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
                <p className='font-header text-lg font-bold text-white'>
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
