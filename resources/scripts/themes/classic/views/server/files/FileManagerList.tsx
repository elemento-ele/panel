import { FolderOpen, SearchX } from 'lucide-react';
import { Checkbox, cn, Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle, Spinner } from '@/sdk';
import type { FileManagerEntry, ViewProps } from '@/sdk/theme';
import { FileRow, RowActionsProvider } from './FileRows';
import { useFileSearch } from './FileSearch';

const entryKey = ({ kind, name }: FileManagerEntry) => `${kind === 'directory' ? 'dir' : 'file'}_${name}`;

const headerLabel =
    'inline-flex items-center gap-1 text-xs font-medium normal-case tracking-normal text-muted-foreground';

export default function FileManagerList({ model, className }: ViewProps<'server.files.manager.list'>) {
    const search = useFileSearch();

    if (model.loading) {
        return (
            <div className={cn('px-4 py-10', className)}>
                <Spinner size='large' centered />
            </div>
        );
    }

    if (!model.entries.length) {
        return (
            <Empty className={cn('mt-4 border-t border-border', className)}>
                <EmptyHeader>
                    <EmptyMedia variant='icon'>
                        <FolderOpen />
                    </EmptyMedia>
                    <EmptyTitle>This folder is empty</EmptyTitle>
                    <EmptyDescription>
                        {model.permissions.create
                            ? 'Upload files or create a new file or folder to get started.'
                            : 'There are no files in this folder.'}
                    </EmptyDescription>
                </EmptyHeader>
            </Empty>
        );
    }

    const query = (search?.query ?? '').trim().toLowerCase();
    const entries = query ? model.entries.filter((entry) => entry.name.toLowerCase().includes(query)) : model.entries;
    const selected = new Set(model.selection);
    const { selection } = model;

    return (
        <div className={cn('mt-4', className)}>
            {model.truncated && (
                <div className='mx-4 mb-3 rounded-xl bg-warning p-3 sm:mx-5'>
                    <p className='text-center text-sm text-warning-foreground'>
                        This directory is too large to display in the browser, limiting output to first 250 files.
                    </p>
                </div>
            )}
            <div className='flex items-center border-y border-border bg-muted/50 px-4 py-2.5 sm:px-5'>
                <Checkbox
                    className='mr-4 shrink-0'
                    aria-label='Select all files'
                    checked={model.entries.length > 0 && selection.length === model.entries.length}
                    indeterminate={selection.length > 0 && selection.length < model.entries.length}
                    onChange={(checked) =>
                        model.actions.select(checked ? model.entries.map((entry) => entry.name) : [])
                    }
                />
                <span className={cn(headerLabel, 'min-w-0 flex-1 pl-8')}>name</span>
                <span className={cn(headerLabel, 'mr-4 hidden w-1/6 justify-end sm:inline-flex')}>size</span>
                <span className={cn(headerLabel, 'mr-2 hidden w-1/5 justify-end md:inline-flex')}>date</span>
                <span className='w-9 shrink-0' aria-hidden />
            </div>
            {entries.length === 0 ? (
                <Empty size='compact'>
                    <EmptyHeader>
                        <EmptyMedia variant='icon'>
                            <SearchX />
                        </EmptyMedia>
                        <EmptyTitle>No matching files</EmptyTitle>
                        <EmptyDescription>No files in this folder match your search.</EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <RowActionsProvider model={model}>
                    <div className='divide-y divide-border/70'>
                        {entries.map((entry) => (
                            <FileRow key={entryKey(entry)} entry={entry} selected={selected.has(entry.name)} />
                        ))}
                    </div>
                </RowActionsProvider>
            )}
        </div>
    );
}
