import { useState } from 'react';
import { Check, CodeXml, Info } from 'lucide-react';
import { useCurrentServerUuid } from '@/api/server/queries';
import { useServerStartup, useUpdateStartupVariable } from '@/api/server/startup/queries';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import Spinner from '@/components/elements/Spinner';
import { HostimetHeading, InfoStrip, darkButton, glassCard } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';

/** The design's Variables page, wired to the real startup variables API. */
export default function VariablesPage() {
    const uuid = useCurrentServerUuid();
    const startup = useServerStartup(uuid ?? '');
    const update = useUpdateStartupVariable(uuid ?? '');
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const variables = startup.data?.data ?? [];

    return (
        <ServerContentBlock title='Variables'>
            <HostimetHeading label='Server variables' title='Variables' icon={CodeXml} />
            <div className={glassCard}>
                <div className='border-b border-border px-5 py-4'>
                    <p className='flex items-center gap-2.5 font-semibold text-foreground'>
                        <CodeXml className='size-4 text-primary' aria-hidden /> Variables
                    </p>
                    <p className='mt-1 text-sm text-muted-foreground'>Environment variables for this server.</p>
                </div>
                <div className='grid grid-cols-[1fr_1.4fr_auto] gap-4 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground'>
                    <span>Key</span>
                    <span>Value</span>
                    <span className='sr-only'>Save</span>
                </div>
                {startup.isLoading && (
                    <div className='py-10'>
                        <Spinner centered size='large' />
                    </div>
                )}
                {!startup.isLoading && variables.length === 0 && (
                    <p className='border-t border-border px-5 py-10 text-center text-sm text-muted-foreground'>
                        This server has no variables.
                    </p>
                )}
                {!startup.isLoading &&
                    variables.map(({ attributes }) => {
                        const key = attributes.env_variable;
                        const saved = attributes.server_value ?? attributes.default_value ?? '';
                        const value = drafts[key] ?? saved;
                        const dirty = value !== saved;

                        return (
                            <div
                                key={key}
                                className='grid grid-cols-[1fr_1.4fr_auto] items-center gap-4 border-t border-border px-5 py-3'
                            >
                                <span className='flex min-w-0 items-center gap-2.5'>
                                    <span className='flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/40 bg-primary/15 text-primary'>
                                        <CodeXml className='size-4' aria-hidden />
                                    </span>
                                    <span
                                        className='truncate font-mono text-sm text-foreground'
                                        title={attributes.name}
                                    >
                                        {key}
                                    </span>
                                </span>
                                <input
                                    value={value}
                                    disabled={!attributes.is_editable}
                                    onChange={(event) =>
                                        setDrafts((current) => ({ ...current, [key]: event.target.value }))
                                    }
                                    aria-label={`${key} value`}
                                    className='min-w-0 rounded-xl border border-input-border bg-input px-3 py-2.5 font-mono text-sm text-foreground outline-none backdrop-blur-md transition-colors focus:border-primary/70 disabled:opacity-50'
                                />
                                <button
                                    type='button'
                                    aria-label={`Save ${key}`}
                                    disabled={!dirty || !attributes.is_editable || update.isPending}
                                    onClick={() =>
                                        update.mutate(
                                            { path: { server_uuid: uuid ?? '' }, body: { key, value } },
                                            {
                                                onSuccess: () =>
                                                    setDrafts((current) => {
                                                        const next = { ...current };

                                                        delete next[key];

                                                        return next;
                                                    }),
                                            }
                                        )
                                    }
                                    className={cn(darkButton, 'px-2.5', dirty && 'border-primary/70 text-primary')}
                                >
                                    <Check className='size-4' aria-hidden />
                                </button>
                            </div>
                        );
                    })}
            </div>
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    <strong className='text-foreground'>Restart your server</strong> after changing variables.
                </span>
            </InfoStrip>
        </ServerContentBlock>
    );
}
