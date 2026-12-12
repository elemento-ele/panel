import { FileArchive, FileInput, FileText, Folder } from 'lucide-react';
import { bytesToString, cn, formatDate, Icon } from '@/sdk';
import type { ViewProps } from '@/sdk/theme';

const icons = { file: FileText, directory: Folder, archive: FileArchive, symlink: FileInput };

export default function FileDetails({ className, model }: ViewProps<'server.files.details'>) {
    const isDirectory = model.kind === 'directory';

    return (
        <div className={cn('flex min-w-0 flex-1 items-center', className)}>
            <div className={cn('mr-3 flex-none text-lg', isDirectory ? 'text-primary' : 'text-muted-foreground')}>
                <Icon icon={icons[model.kind]} />
            </div>
            <div className='min-w-0 flex-1 truncate text-foreground'>{model.name}</div>
            <div className='mr-4 hidden w-1/6 text-right text-muted-foreground sm:block'>
                {isDirectory ? '—' : bytesToString(model.size)}
            </div>
            <div
                className='mr-2 hidden w-1/5 whitespace-nowrap text-right text-muted-foreground md:block'
                title={model.modifiedAt}
            >
                {formatDate(model.modifiedAt, 'MMM Do, YYYY h:mmA')}
            </div>
        </div>
    );
}
