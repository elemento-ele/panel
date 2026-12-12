import { CalendarClock } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '../../shared/Hostimet';
import PageStatus from '../../shared/PageStatus';

export default function SchedulesPage({ model, className }: ViewProps<'page.server.schedules'>) {
    return (
        <PageStatus model={model} className={className}>
            <ServerContentBlock title='Schedules' className={className}>
                <HostimetHeading label='Server Schedules' title='Schedules' icon={CalendarClock} />
                <View name='server.schedules' />
            </ServerContentBlock>
        </PageStatus>
    );
}
