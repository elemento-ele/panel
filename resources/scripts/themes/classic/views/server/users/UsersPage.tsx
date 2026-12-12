import { Users } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '../../shared/Hostimet';
import PageStatus from '../../shared/PageStatus';

export default function UsersPage({ model, className }: ViewProps<'page.server.users'>) {
    return (
        <PageStatus model={model} className={className}>
            <ServerContentBlock title='Users' className={className}>
                <HostimetHeading label='Server Users' title='Users' icon={Users} />
                <View name='server.subusers' />
            </ServerContentBlock>
        </PageStatus>
    );
}
