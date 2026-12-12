import { Activity } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '@/components/elements/Hostimet';

export default function ServerActivityPage({ className }: ViewProps<'page.server.activity'>) {
    return (
        <ServerContentBlock title='Activity Log' className={className}>
            <HostimetHeading label='Server Activity' title='Activity Log' icon={Activity} />
            <View name='activity.log' scope='server' />
        </ServerContentBlock>
    );
}
