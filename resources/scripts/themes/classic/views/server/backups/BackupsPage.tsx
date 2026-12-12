import { Archive } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '@/components/elements/Hostimet';
import PageStatus from '../../shared/PageStatus';

export default function BackupsPage({ model, className }: ViewProps<'page.server.backups'>) {
    // The page model carries no server run state, so the heading shows no Online pill.
    return (
        <PageStatus model={model} className={className}>
            <ServerContentBlock title='Backups' className={className}>
                <HostimetHeading label='Server backups' title='Backups' icon={Archive} />
                <View name='server.backups' />
            </ServerContentBlock>
        </PageStatus>
    );
}
