import { cn } from '@/sdk';
import type { ViewProps } from '@/sdk/theme';

export default function ServerCardAddress({ model, className }: ViewProps<'dashboard.serverCard.address'>) {
    return (
        <p className={cn('min-w-0 truncate text-sm', className)} title={model.address ?? undefined}>
            <span className='text-muted-foreground'>IP: </span>
            <span className='font-medium text-foreground'>{model.address ?? '—'}</span>
        </p>
    );
}
