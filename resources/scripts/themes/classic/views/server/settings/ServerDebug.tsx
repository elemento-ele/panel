import { CodeXml } from 'lucide-react';
import { Card, CopyOnClick } from '@/sdk';
import type { ViewProps } from '@/sdk/theme';

export default function ServerDebug({ model, className }: ViewProps<'server.debug'>) {
    return (
        <Card title='Debug Information' icon={CodeXml} className={className}>
            <div className='flex items-center justify-between gap-4 text-sm'>
                <p className='text-muted-foreground'>Node</p>
                <code className='rounded-lg bg-muted px-2 py-1 font-mono text-foreground'>{model.node}</code>
            </div>
            <CopyOnClick text={model.uuid}>
                <div className='mt-3 flex items-center justify-between gap-4 border-t border-border pt-3 text-sm'>
                    <p className='shrink-0 text-muted-foreground'>Server ID</p>
                    <code className='truncate rounded-lg bg-muted px-2 py-1 font-mono text-foreground'>
                        {model.uuid}
                    </code>
                </div>
            </CopyOnClick>
        </Card>
    );
}
