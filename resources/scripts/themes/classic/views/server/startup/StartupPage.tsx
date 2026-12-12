import { SlidersHorizontal } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { Slot, View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '../../shared/Hostimet';
import PageStatus from '../../shared/PageStatus';

export default function StartupPage({ model, className }: ViewProps<'page.server.startup'>) {
    return (
        <PageStatus model={model} className={className}>
            <ServerContentBlock title='Startup Settings' className={className}>
                <HostimetHeading label='Server Startup' title='Startup Settings' icon={SlidersHorizontal} />
                {model.slot && <Slot name='server.startup.form' data={model.slot} />}
                <div className='grid items-start gap-5 lg:grid-cols-5'>
                    <View name='server.startup.command' className='lg:col-span-3' />
                    <View name='server.startup.image' className='lg:col-span-2' />
                </div>
                <View name='server.startup.variables' />
            </ServerContentBlock>
        </PageStatus>
    );
}
