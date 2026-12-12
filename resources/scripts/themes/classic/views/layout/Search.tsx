import { Search as SearchIcon, SearchX } from 'lucide-react';
import {
    Alert,
    cn,
    Dialog,
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    Icon,
    InputSpinner,
    PanelLink,
} from '@/sdk';
import type { AppSearchModel, ViewProps } from '@/sdk/theme';
import { TextField } from '../shared/fields';

const resultClass = [
    'flex items-center bg-muted p-4 rounded-xl border border-border no-underline transition-[background-color,border-color,color] duration-150',
    'hover:shadow-sm hover:border-primary/50',
    'not-last-of-type:mb-2',
].join(' ');

function Results({ model }: { model: AppSearchModel }) {
    if (model.error) {
        return (
            <div className='mt-4'>
                <Alert type='danger'>{model.error}</Alert>
            </div>
        );
    }

    if (model.searched && model.results.length === 0) {
        return (
            <Empty size='compact' className='mt-6'>
                <EmptyHeader>
                    <EmptyMedia variant='icon'>
                        <SearchX />
                    </EmptyMedia>
                    <EmptyTitle>No servers found</EmptyTitle>
                    <EmptyDescription>No servers match your search. Try a different name or address.</EmptyDescription>
                </EmptyHeader>
            </Empty>
        );
    }

    return model.results.length > 0 ? (
        <div className='mt-6'>
            {model.results.map((result) => (
                <PanelLink
                    key={result.uuid}
                    destination={result.destination}
                    className={resultClass}
                    onClick={model.close}
                >
                    <div className='flex-1 mr-4'>
                        <p className='text-sm'>{result.name}</p>
                        <p className='mt-1 text-xs text-muted-foreground'>
                            {result.addresses.map((address) => (
                                <span key={address}>{address}</span>
                            ))}
                        </p>
                    </div>
                    <div className='flex-none text-right'>
                        <span className='text-xs py-1 px-2 bg-primary/15 text-primary rounded-full font-medium'>
                            {result.node}
                        </span>
                    </div>
                </PanelLink>
            ))}
        </div>
    ) : null;
}

export default function Search({ model, className }: ViewProps<'app.search'>) {
    return (
        <>
            {model.open && (
                <Dialog title='Search servers' open onClose={model.close}>
                    <form noValidate onSubmit={(event) => event.preventDefault()}>
                        <InputSpinner visible={model.loading}>
                            <TextField
                                field={model.field}
                                label='Search term'
                                description='Enter a server name, uuid, or allocation to begin searching.'
                                autoFocus
                            />
                        </InputSpinner>
                    </form>
                    <Results model={model} />
                </Dialog>
            )}
            <button
                type='button'
                aria-label='Search'
                aria-keyshortcuts={model.shortcut.aria}
                className={cn(
                    'flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-card/80 px-3 py-2.5 text-left text-sm text-muted-foreground backdrop-blur-md transition-colors duration-150 hover:border-primary/50 hover:text-foreground',
                    className
                )}
                onClick={model.show}
            >
                <Icon icon={SearchIcon} className='size-4 shrink-0' />
                <span className='min-w-0 flex-1 truncate'>Search actions or links...</span>
                <kbd className='shrink-0 rounded-md border border-border bg-popover/80 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground'>
                    {model.shortcut.label}
                </kbd>
            </button>
        </>
    );
}
