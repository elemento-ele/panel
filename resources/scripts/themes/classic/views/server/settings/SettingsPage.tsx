import { Settings } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '@/components/elements/Hostimet';

export default function SettingsPage({ className }: ViewProps<'page.server.settings'>) {
    return (
        <ServerContentBlock title='Settings' className={className}>
            <HostimetHeading label='Server Settings' title='Settings' icon={Settings} />
            <div className='grid grid-cols-1 items-start gap-4 lg:grid-cols-2'>
                <View name='server.sftp' />
                <View name='server.rename' />
                <View name='server.debug' />
                <View name='server.reinstall' />
            </div>
        </ServerContentBlock>
    );
}
