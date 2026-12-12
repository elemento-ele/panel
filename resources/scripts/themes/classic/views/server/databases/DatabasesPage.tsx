import { Database } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '@/components/elements/Hostimet';
import PageStatus from '../../shared/PageStatus';

export default function DatabasesPage({ model, className }: ViewProps<'page.server.databases'>) {
    // The page model carries no server run state, so the heading shows no Online pill.
    return (
        <PageStatus model={model} className={className}>
            <ServerContentBlock title='Databases' className={className}>
                <HostimetHeading label='Server databases' title='Databases' icon={Database} />
                <View name='server.databases' />
            </ServerContentBlock>
        </PageStatus>
    );
}
