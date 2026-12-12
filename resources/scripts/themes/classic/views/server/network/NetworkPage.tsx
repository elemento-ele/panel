import { Globe } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '../../shared/Hostimet';
import PageStatus from '../../shared/PageStatus';

export default function NetworkPage({ model, className }: ViewProps<'page.server.network'>) {
    return (
        <PageStatus model={model} className={className}>
            <ServerContentBlock title='Network' className={className}>
                <HostimetHeading label='Server Network' title='Network' icon={Globe} />
                <View name='server.allocations' />
            </ServerContentBlock>
        </PageStatus>
    );
}
