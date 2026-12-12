import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
    ArrowDownToLine,
    Check,
    ChevronDown,
    ChevronUp,
    ChevronsRight,
    Copy,
    Eraser,
    Search,
    SquareTerminal,
    X,
} from 'lucide-react';
import { Button, cn, SpinnerOverlay } from '@/sdk';
import type { ServerConsoleCommand, ServerTerminalModel, ViewProps } from '@/sdk/theme';

const stateLabels = {
    offline: 'Offline',
    starting: 'Starting',
    running: 'Online',
    stopping: 'Stopping',
} satisfies Record<NonNullable<ServerTerminalModel['state']>, string>;

interface ConsoleStatus {
    label: string;
    dot: string;
}

const statusOf = (model: ServerTerminalModel): ConsoleStatus => {
    if (!model.connected) {
        return { label: 'Disconnected', dot: 'bg-destructive' };
    }

    if (!model.state) {
        return { label: 'Connected', dot: 'bg-warning' };
    }

    const dots = {
        offline: 'bg-muted-foreground',
        starting: 'bg-warning',
        running: 'bg-success',
        stopping: 'bg-warning',
    } satisfies Record<NonNullable<ServerTerminalModel['state']>, string>;

    return { label: stateLabels[model.state], dot: dots[model.state] };
};

const searchSummary = (query: string, count: number, index: number): string => {
    if (query === '') {
        return '';
    }

    return count === 0 ? 'No results' : `${index + 1} / ${count}`;
};

function HeaderButton({
    label,
    onClick,
    active = false,
    disabled = false,
    children,
}: {
    label: string;
    onClick: () => void;
    active?: boolean;
    disabled?: boolean;
    children: ReactNode;
}) {
    return (
        <button
            type='button'
            title={label}
            aria-label={label}
            aria-pressed={active || undefined}
            disabled={disabled}
            onClick={onClick}
            className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-muted-foreground transition-colors',
                'hover:border-border hover:bg-secondary hover:text-foreground',
                'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
                'disabled:cursor-default disabled:opacity-40 disabled:hover:border-transparent disabled:hover:bg-transparent',
                active && 'border-border bg-secondary text-foreground'
            )}
        >
            {children}
        </button>
    );
}

function onCommandKey(command: ServerConsoleCommand, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowUp') {
        // Keeps the cursor at the end of the recalled command.
        event.preventDefault();
        command.previous();
    } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        command.next();
    } else if (event.key === 'Enter') {
        command.submit();
    } else if (event.key === 'Tab' && command.complete()) {
        event.preventDefault();
    }
}

export default function Terminal({ model, className }: ViewProps<'server.terminal'>) {
    const { command, search } = model;
    const [searchOpen, setSearchOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [copied, setCopied] = useState(false);
    const searchInput = useRef<HTMLInputElement>(null);
    const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

    useEffect(() => {
        if (searchOpen) {
            searchInput.current?.focus();
            searchInput.current?.select();
        }
    }, [searchOpen]);

    useEffect(() => () => clearTimeout(copyTimer.current), []);

    // Output keeps arriving while a search is open; re-run it (debounced) so
    // the count stays honest, without yanking the view on every new line.
    const find = search.find;
    const searchedQuery = useRef('');

    useEffect(() => {
        if (!searchOpen) {
            return;
        }

        const timer = setTimeout(() => {
            if (searchedQuery.current !== query) {
                searchedQuery.current = query;
                find(query);
            }
        }, 200);

        return () => clearTimeout(timer);
    }, [searchOpen, query, find]);

    const closeSearch = () => {
        setSearchOpen(false);
        searchedQuery.current = '';
        search.close();
    };

    const copy = async () => {
        if (await model.copy()) {
            setCopied(true);
            clearTimeout(copyTimer.current);
            copyTimer.current = setTimeout(() => setCopied(false), 1500);
        }
    };

    const onContainerKey = (event: KeyboardEvent<HTMLDivElement>) => {
        if (!(event.ctrlKey || event.metaKey)) {
            return;
        }

        // The canvas has no DOM text, so the browser's own find finds nothing.
        if (event.key.toLowerCase() === 'f') {
            event.preventDefault();
            setSearchOpen(true);
        } else if (event.key.toLowerCase() === 'l') {
            event.preventDefault();
            model.clear();
        }
    };

    const status = statusOf(model);

    return (
        <div
            className={cn(
                'relative flex w-full flex-col overflow-hidden rounded-lg border border-border bg-card',
                className
            )}
            onKeyDown={onContainerKey}
        >
            <SpinnerOverlay visible={model.loading} size='large' />
            <div className='flex h-10 shrink-0 items-center gap-2 border-b border-border px-3'>
                <SquareTerminal className='h-4 w-4 shrink-0 text-muted-foreground' aria-hidden />
                <span className='text-sm font-medium text-foreground'>Console</span>
                <span className='inline-flex items-center gap-1.5 text-xs text-muted-foreground' role='status'>
                    <span className={cn('size-1.5 shrink-0 rounded-full', status.dot)} aria-hidden />
                    {status.label}
                    {model.scrolledUp && <span className='text-warning'>· following paused</span>}
                </span>
                <div className='ml-auto flex items-center gap-0.5'>
                    <HeaderButton
                        label='Search output (Ctrl+F)'
                        active={searchOpen}
                        onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
                    >
                        <Search className='h-4 w-4' aria-hidden />
                    </HeaderButton>
                    <HeaderButton label={copied ? 'Copied' : 'Copy selection or all output'} onClick={copy}>
                        {copied ? (
                            <Check className='h-4 w-4 text-success' aria-hidden />
                        ) : (
                            <Copy className='h-4 w-4' aria-hidden />
                        )}
                    </HeaderButton>
                    <HeaderButton label='Clear console (Ctrl+L)' onClick={model.clear}>
                        <Eraser className='h-4 w-4' aria-hidden />
                    </HeaderButton>
                    <HeaderButton
                        label={model.scrolledUp ? 'Follow output' : 'Following output'}
                        active={!model.scrolledUp}
                        disabled={!model.scrolledUp}
                        onClick={model.scrollToBottom}
                    >
                        <ArrowDownToLine className='h-4 w-4' aria-hidden />
                    </HeaderButton>
                </div>
            </div>
            {searchOpen && (
                <div className='flex shrink-0 items-center gap-1.5 border-b border-border bg-secondary/40 px-3 py-1.5'>
                    <Search className='h-4 w-4 shrink-0 text-muted-foreground' aria-hidden />
                    <input
                        ref={searchInput}
                        className='h-7 min-w-0 flex-1 rounded-md border border-border bg-background px-2 font-mono text-sm text-foreground outline-hidden placeholder:text-muted-foreground focus:border-primary'
                        type='text'
                        placeholder='Search output...'
                        aria-label='Search console output.'
                        value={query}
                        onChange={(event) => setQuery(event.currentTarget.value)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                                event.preventDefault();
                                // Flush a pending debounce first, then step.
                                if (searchedQuery.current !== query) {
                                    searchedQuery.current = query;
                                    search.find(query);
                                } else if (event.shiftKey) {
                                    search.previous();
                                } else {
                                    search.next();
                                }
                            } else if (event.key === 'Escape') {
                                closeSearch();
                            }
                        }}
                        autoCorrect='off'
                        autoCapitalize='none'
                        spellCheck={false}
                    />
                    <span className='shrink-0 text-xs text-muted-foreground tabular-nums' role='status'>
                        {searchSummary(query, search.count, search.index)}
                    </span>
                    <HeaderButton label='Previous match' disabled={search.count === 0} onClick={search.previous}>
                        <ChevronUp className='h-4 w-4' aria-hidden />
                    </HeaderButton>
                    <HeaderButton label='Next match' disabled={search.count === 0} onClick={search.next}>
                        <ChevronDown className='h-4 w-4' aria-hidden />
                    </HeaderButton>
                    <HeaderButton label='Close search' onClick={closeSearch}>
                        <X className='h-4 w-4' aria-hidden />
                    </HeaderButton>
                </div>
            )}
            <div className='relative min-h-88 flex-1 overflow-hidden bg-terminal px-2 pt-2 pb-0 font-mono text-sm caret-transparent'>
                <model.Terminal />
                {model.failed && (
                    <div
                        role='alert'
                        className='absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-terminal p-4 text-center text-sm text-foreground'
                    >
                        <p>The console could not be loaded.</p>
                        <Button.Text size='small' onClick={model.retry}>
                            Try again
                        </Button.Text>
                    </div>
                )}
                {model.scrolledUp && (
                    <button
                        type='button'
                        onClick={model.scrollToBottom}
                        className={
                            // right-5 clears the scrollbar in the terminal's right gutter.
                            'absolute right-5 bottom-3 z-10 inline-flex items-center gap-1.5 rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary'
                        }
                    >
                        <ArrowDownToLine className='h-3.5 w-3.5' aria-hidden />
                        Follow output
                    </button>
                )}
            </div>
            {command.allowed && (
                <div className='flex shrink-0 items-stretch gap-2 border-t border-border p-2'>
                    <div className='relative flex-1'>
                        <input
                            className='w-full rounded-lg border border-border bg-background py-2 pr-3 pl-9 font-mono text-sm text-foreground transition-colors outline-hidden placeholder:text-muted-foreground focus:border-primary disabled:opacity-50'
                            type='text'
                            placeholder={command.disabled ? 'Disconnected' : 'Type a command...'}
                            aria-label='Console command input.'
                            disabled={command.disabled}
                            value={command.value}
                            onChange={(event) => command.setValue(event.currentTarget.value)}
                            onKeyDown={(event) => onCommandKey(command, event)}
                            autoCorrect='off'
                            autoCapitalize='none'
                            spellCheck={false}
                        />
                        <div
                            className='pointer-events-none absolute top-0 left-0 flex h-full items-center px-2.5 text-muted-foreground select-none'
                            aria-hidden
                        >
                            <ChevronsRight className='h-4 w-4' />
                        </div>
                    </div>
                    <button
                        type='button'
                        className='shrink-0 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/85 disabled:cursor-default disabled:opacity-50'
                        disabled={command.disabled || !command.value.trim()}
                        onClick={() => command.submit()}
                    >
                        Send
                    </button>
                </div>
            )}
        </div>
    );
}
