import { useState } from 'react';
import { FilePlus2, Search, Trash2 } from 'lucide-react';
import { cn, Dialog, ErrorBoundary, Icon, NewButton, PanelLink } from '@/sdk';
import { Slot, type ViewProps } from '@/sdk/theme';
import Breadcrumbs from './Breadcrumbs';
import { NewDirectoryButton } from './FileDialogs';
import { useFileSearch } from './FileSearch';
import { UploadButton, UploadStatus } from './Uploads';

function SearchBox() {
    const search = useFileSearch();
    const [localQuery, setLocalQuery] = useState('');
    const query = search?.query ?? localQuery;
    const setQuery = search?.setQuery ?? setLocalQuery;

    return (
        <label className='relative block w-full max-w-sm'>
            <span className='sr-only'>Search files</span>
            <Icon
                icon={Search}
                aria-hidden
                className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground'
            />
            <input
                type='search'
                value={query}
                placeholder='Search'
                onChange={(event) => setQuery(event.currentTarget.value)}
                className='h-10 w-full rounded-xl border border-border bg-popover/60 pl-9 pr-3 text-sm text-foreground outline-none backdrop-blur-md transition-colors placeholder:text-muted-foreground focus:border-primary/60'
            />
        </label>
    );
}

export default function FileManagerToolbar({ model, className }: ViewProps<'server.files.manager.toolbar'>) {
    const { selection } = model;

    return (
        <ErrorBoundary>
            <div className={cn('px-4 pt-4 sm:px-5', className)}>
                <div className='flex flex-wrap items-center gap-3'>
                    <SearchBox />
                    <div className='ml-auto flex flex-wrap items-center justify-end gap-2'>
                        {model.permissions.create && (
                            <>
                                <UploadStatus model={model} />
                                <NewDirectoryButton model={model} />
                                {model.permissions.update && <UploadButton model={model} />}
                                <PanelLink destination={model.newFileDestination} className='no-underline'>
                                    <NewButton icon={FilePlus2} className='h-10 px-4'>
                                        New file
                                    </NewButton>
                                </PanelLink>
                            </>
                        )}
                        {model.permissions.delete && (
                            <Dialog.ConfirmTrigger
                                title='Delete Files'
                                confirm='Delete'
                                trigger={({ onClick }) => (
                                    <button
                                        type='button'
                                        aria-label='Delete selected files'
                                        title={
                                            selection.length
                                                ? `Delete ${selection.length} selected`
                                                : 'Select files to delete'
                                        }
                                        disabled={selection.length === 0}
                                        onClick={onClick}
                                        className='flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/35 bg-popover/70 text-foreground backdrop-blur-md transition-colors hover:border-destructive/60 hover:text-destructive disabled:cursor-default disabled:opacity-40'
                                    >
                                        <Icon icon={Trash2} aria-hidden className='size-4' />
                                    </button>
                                )}
                                onConfirmed={(_event, close) => {
                                    close();
                                    void model.actions.remove(selection).catch(() => {});
                                }}
                            >
                                <p className='mb-2'>
                                    Are you sure you want to delete&nbsp;
                                    <span className='font-semibold text-foreground'>{selection.length} files</span>?
                                    This is a permanent action and the files cannot be recovered.
                                </p>
                                <ul className='mb-0 mt-2 list-disc list-outside pl-6'>
                                    {selection.slice(0, 15).map((file) => (
                                        <li key={file}>{file}</li>
                                    ))}
                                    {selection.length > 15 && <li>and {selection.length - 15} others</li>}
                                </ul>
                            </Dialog.ConfirmTrigger>
                        )}
                    </div>
                </div>
                <div className='mt-3'>
                    <Breadcrumbs crumbs={model.breadcrumbs} />
                </div>
            </div>
            <Slot name='server.files.toolbar' data={model.slot} />
        </ErrorBoundary>
    );
}
