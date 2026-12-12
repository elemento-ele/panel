import { EthernetPort } from 'lucide-react';
import { cn } from '@/sdk';
import type { ViewProps } from '@/sdk/theme';

export default function ServerCardAddress({ model, className }: ViewProps<'dashboard.serverCard.address'>) {
    return (
        <div className={cn('flex-1 ml-4 lg:block lg:col-span-2 hidden', className)}>
            <div className='flex justify-center'>
                <span className='inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 font-mono text-xs text-muted-foreground'>
                    <EthernetPort className='size-3.5 shrink-0 text-primary' aria-hidden />
                    {model.address}
                </span>
            </div>
        </div>
    );
}
