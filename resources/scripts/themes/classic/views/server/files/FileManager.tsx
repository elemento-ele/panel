import { cn } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { glassCard } from '@/components/elements/Hostimet';
import { FileSearchProvider } from './FileSearch';

/** The browser's pieces are views of their own, so a theme replaces one and keeps the others. */
export default function FileManager({ className, model }: ViewProps<'server.files.manager'>) {
    return (
        <FileSearchProvider>
            <div className={cn(glassCard, 'min-w-0 overflow-hidden', className)}>
                <View name='server.files.manager.toolbar' model={model} />
                <View name='server.files.manager.list' model={model} />
                <View name='server.files.manager.selection' model={model} />
            </div>
        </FileSearchProvider>
    );
}
