import { Globe, Info } from 'lucide-react';
import { useCurrentServer } from '@/api/server/queries';
import { relationshipData } from '@/api/relationships';
import { HostimetHeading, InfoStrip, glassCard, orangeButton } from '@/components/elements/Hostimet';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import { ip } from '@/lib/formatters';
import { cn } from '@/lib/cn';

export default function SubdomainsPage() {
    const server = useCurrentServer();
    const allocations = relationshipData(server?.attributes.relationships?.allocations);

    return (
        <ServerContentBlock title='Subdomains'>
            <HostimetHeading label='Server subdomains' title='Subdomains' icon={Globe} />
            <div className={glassCard}>
                <div className='flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4'>
                    <div>
                        <p className='flex items-center gap-2.5 font-semibold text-white'>
                            <Globe className='size-4 text-primary' aria-hidden /> Manage subdomains
                        </p>
                        <p className='mt-1 text-sm text-muted-foreground'>0 subdomains are currently in use.</p>
                    </div>
                    <button
                        type='button'
                        className={orangeButton}
                        disabled
                        title='Subdomains are not enabled on this panel yet'
                    >
                        Create subdomain
                    </button>
                </div>
                <div className='grid grid-cols-3 gap-4 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground'>
                    <span>Subdomain</span>
                    <span>Allocation</span>
                    <span>Status</span>
                </div>
                <p className='border-t border-border px-5 py-10 text-center text-sm text-muted-foreground'>
                    No subdomains yet. Your server is reachable at{' '}
                    {allocations
                        .filter(({ attributes }) => attributes.is_default)
                        .map(({ attributes }) => `${attributes.ip_alias || ip(attributes.ip)}:${attributes.port}`)
                        .join(', ') || 'its allocation'}
                    .
                </p>
            </div>
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>Subdomains are not enabled on this panel yet, so new subdomains cannot be created here.</span>
            </InfoStrip>
        </ServerContentBlock>
    );
}
