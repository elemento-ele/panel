import { Copy, SquareTerminal } from 'lucide-react';
import { Button, CopyOnClick, Icon } from '@/sdk';
import type { ViewProps } from '@/sdk/theme';
import { glassCard } from '../../shared/Hostimet';

/** The command with its `-jar <file>` part in orange, as in the design. */
function CommandText({ command }: { command: string }) {
    const match = command.match(/^(.*?)(\s-jar\s+\S+)(.*)$/s);

    if (!match) {
        return command;
    }

    return (
        <>
            {match[1]}
            <span className='text-primary'>{match[2]}</span>
            {match[3]}
        </>
    );
}

export default function StartupCommand({ model, className }: ViewProps<'server.startup.command'>) {
    return (
        <section className={`${glassCard} p-5 ${className ?? ''}`}>
            <div className='flex items-center gap-3'>
                <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-5'>
                    <Icon icon={SquareTerminal} aria-hidden />
                </span>
                <h2 className='min-w-0 flex-1 text-base font-semibold text-foreground'>Startup Command</h2>
                {model.command && (
                    <CopyOnClick text={model.command}>
                        <Button.Text type='button' size='xsmall' isSecondary aria-label='Copy startup command'>
                            <Icon icon={Copy} className='h-3.5 w-3.5' />
                        </Button.Text>
                    </CopyOnClick>
                )}
            </div>
            {model.command ? (
                <p className='mt-4 rounded-lg border border-border/60 bg-terminal px-4 py-3 font-mono text-sm break-all whitespace-pre-wrap text-foreground'>
                    <CommandText command={model.command} />
                </p>
            ) : (
                <p className='mt-4 rounded-lg border border-border/60 bg-terminal px-4 py-3 text-sm text-muted-foreground'>
                    No startup command available.
                </p>
            )}
        </section>
    );
}
