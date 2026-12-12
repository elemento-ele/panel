import { FolderPlus } from 'lucide-react';
import { ServerContentBlock } from '@/sdk';
import { Slot, View, type ViewProps } from '@/sdk/theme';
import { HostimetHeading } from '@/components/elements/Hostimet';
import PageStatus from '../../shared/PageStatus';

export default function FilesPage({ model, className }: ViewProps<'page.server.files'>) {
    // The file manager keeps its toolbar up and shows its own spinner while each directory lists.
    // The page model carries no server run state, so the heading shows no Online pill.
    return (
        <PageStatus model={{ ...model, loading: false }} className={className}>
            <ServerContentBlock title='File Manager' className={className}>
                <HostimetHeading label='Server files' title='File Manager' icon={FolderPlus} />
                <Slot name='server.files.before' />
                <View name='server.files.manager' />
                <Slot name='server.files.after' />
            </ServerContentBlock>
        </PageStatus>
    );
}
