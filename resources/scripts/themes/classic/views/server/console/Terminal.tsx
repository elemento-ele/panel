import type { KeyboardEvent } from 'react';
import { ArrowRight, ChevronsDown, ChevronsRight } from 'lucide-react';
import { Button, cn, SpinnerOverlay } from '@/sdk';
import type { ServerConsoleCommand, ViewProps } from '@/sdk/theme';
import { glassCard, orangeButton } from '@/components/elements/Hostimet';

function onCommandKey(command: ServerConsoleCommand, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowUp') {
        // Keeps the cursor at the end of the recalled command.
        event.preventDefault();
        command.previous();
    }

    if (event.key === 'ArrowDown') {
        command.next();
    }

    if (event.key === 'Enter') {
        command.submit();
    }
}

export default function Terminal({ model, className }: ViewProps<'server.terminal'>) {
    const { command } = model;

    return (
        <div className={cn(glassCard, 'relative flex w-full flex-col p-3 sm:p-4', className)}>
            <SpinnerOverlay visible={model.loading} size='large' />
            {model.failed && (
                <div
                    role='alert'
                    className='absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-terminal p-4 text-center text-sm text-foreground'
                >
                    <p>The console could not be loaded.</p>
                    <Button.Text size='small' onClick={model.retry}>
                        Try again
                    </Button.Text>
                </div>
            )}
            <div className='relative min-h-[20rem] flex-1 overflow-hidden rounded-xl bg-terminal px-2 pt-2 pb-0 font-mono text-sm caret-transparent'>
                <model.Terminal />
                {model.scrolledUp && (
                    <button
                        type='button'
                        onClick={model.scrollToBottom}
                        aria-label='Scroll to bottom'
                        className={
                            // right-5 clears the scrollbar in the terminal's right gutter.
                            'absolute right-5 bottom-3 z-10 rounded-full border border-primary/40 bg-popover/90 p-2 text-foreground shadow-lg transition-colors hover:bg-popover'
                        }
                    >
                        <ChevronsDown className='h-4 w-4' />
                    </button>
                )}
            </div>
            {command.allowed && (
                <div className='mt-3 flex items-stretch gap-2'>
                    <div className='relative flex-1'>
                        <input
                            className='peer w-full rounded-xl border border-border bg-popover/70 px-3 py-2.5 pr-4 pl-10 font-mono text-sm text-foreground transition-colors duration-150 outline-hidden placeholder:text-muted-foreground focus:border-primary focus:ring-0 focus-visible:outline-hidden'
                            type='text'
                            placeholder='Type a command...'
                            aria-label='Console command input.'
                            disabled={command.disabled}
                            value={command.value}
                            onChange={(event) => command.setValue(event.currentTarget.value)}
                            onKeyDown={(event) => onCommandKey(command, event)}
                            autoCorrect='off'
                            autoCapitalize='none'
                        />
                        <div className='absolute top-0 left-0 z-10 flex h-full items-center px-3 text-primary select-none peer-focus:animate-pulse'>
                            <ChevronsRight className='h-4 w-4' />
                        </div>
                    </div>
                    <button
                        type='button'
                        className={cn(orangeButton, 'shrink-0 px-5')}
                        disabled={command.disabled || !command.value.trim()}
                        onClick={() => command.submit()}
                    >
                        Send
                        <ArrowRight className='h-4 w-4' aria-hidden />
                    </button>
                </div>
            )}
        </div>
    );
}
