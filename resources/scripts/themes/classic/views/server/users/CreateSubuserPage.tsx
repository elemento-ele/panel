import { ArrowLeft } from 'lucide-react';
import { Icon, PanelLink, ServerContentBlock, Spinner } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { darkButton } from '../../shared/Hostimet';

export default function CreateSubuserPage({ model, className }: ViewProps<'page.server.users.create'>) {
    return (
        <ServerContentBlock title='Create Subuser' className={className}>
            <PanelLink
                destination={{ to: '/server/$id/users', params: { id: model.serverId } }}
                className={`${darkButton} mb-5`}
            >
                <Icon icon={ArrowLeft} className='mr-2' />
                Back to Users
            </PanelLink>
            {model.loading ? <Spinner size='large' centered /> : <View name='server.subuserForm' />}
        </ServerContentBlock>
    );
}
