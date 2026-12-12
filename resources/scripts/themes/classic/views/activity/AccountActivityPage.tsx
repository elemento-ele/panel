import { Activity } from 'lucide-react';
import { PageContentBlock } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '@/components/elements/Hostimet';

export default function AccountActivityPage({ className }: ViewProps<'page.account.activity'>) {
    return (
        <PageContentBlock title='Account Activity Log' className={className}>
            <HostimetHeading label='Account Activity' title='Activity Log' icon={Activity} />
            <View name='activity.log' scope='account' />
        </PageContentBlock>
    );
}
