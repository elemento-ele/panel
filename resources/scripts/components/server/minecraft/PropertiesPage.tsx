import { useMemo, useState } from 'react';
import { FileText, Info, Search } from 'lucide-react';
import { useCurrentServerUuid } from '@/api/server/queries';
import { useSaveFileContent, useServerFileContent, writeFileContentsInput } from '@/api/server/files/queries';
import ServerContentBlock from '@/components/elements/ServerContentBlock';
import Spinner from '@/components/elements/Spinner';
import { HostimetHeading, InfoStrip, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';

const FILE = '/server.properties';

interface Property {
    key: string;
    value: string;
    line: number;
}

function parse(content: string): Property[] {
    return content
        .split('\n')
        .map((raw, line) => {
            const match = /^([^#=\s][^=]*)=(.*)$/.exec(raw.trim());

            return match ? { key: match[1].trim(), value: match[2].trim(), line } : null;
        })
        .filter((property): property is Property => property !== null);
}

const label = (key: string) =>
    key
        .split('-')
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

/**
 * The design's Properties page, wired to the real server.properties file:
 * boolean properties toggle, everything saves back to the same file.
 */
export default function PropertiesPage() {
    const uuid = useCurrentServerUuid();
    const content = useServerFileContent(uuid ?? '', FILE);
    const save = useSaveFileContent();
    const [query, setQuery] = useState('');
    const [drafts, setDrafts] = useState<Record<string, string>>({});

    const properties = useMemo(() => (content.data ? parse(content.data) : []), [content.data]);
    const shown = properties.filter((property) => property.key.includes(query.trim().toLowerCase()));
    const dirty = Object.keys(drafts).length > 0;

    const saveAll = () => {
        if (!content.data || !uuid) {
            return;
        }

        const lines = content.data.split('\n');

        for (const property of properties) {
            const value = drafts[property.key];

            if (value !== undefined) {
                lines[property.line] = `${property.key}=${value}`;
            }
        }

        save.mutate(writeFileContentsInput(uuid, FILE, lines.join('\n')), {
            onSuccess: () => setDrafts({}),
        });
    };

    return (
        <ServerContentBlock title='Properties'>
            <HostimetHeading label='Minecraft properties' title='Properties' icon={FileText} />
            <div className={glassCard}>
                <div className='flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4'>
                    <div>
                        <p className='flex items-center gap-2.5 font-semibold text-foreground'>
                            <FileText className='size-4 text-primary' aria-hidden /> Server Properties
                        </p>
                        <p className='mt-1 text-sm text-muted-foreground'>Edit your server.properties file.</p>
                    </div>
                    <button
                        type='button'
                        className={orangeButton}
                        disabled={!dirty || save.isPending}
                        onClick={saveAll}
                    >
                        Save Properties
                    </button>
                </div>
                <div className='px-5 pt-4'>
                    <label className='flex items-center gap-2.5 rounded-xl border border-border bg-input px-3 py-2.5 backdrop-blur-md focus-within:border-primary/60'>
                        <Search className='size-4 shrink-0 text-muted-foreground' aria-hidden />
                        <input
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder='Search for property'
                            className='min-w-0 flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground'
                        />
                    </label>
                </div>
                {content.isLoading && (
                    <div className='py-10'>
                        <Spinner centered size='large' />
                    </div>
                )}
                {!content.isLoading && content.isError && (
                    <p className='px-5 py-10 text-center text-sm text-muted-foreground'>
                        No server.properties file found on this server yet. Start the server once to create it.
                    </p>
                )}
                {!content.isLoading && !content.isError && (
                    <div className='grid gap-x-10 gap-y-5 px-5 py-5 md:grid-cols-2'>
                        {shown.map((property) => {
                            const value = drafts[property.key] ?? property.value;
                            const boolean = value === 'true' || value === 'false';

                            return (
                                <div key={property.key}>
                                    <p className='text-sm font-semibold text-foreground'>{label(property.key)}</p>
                                    {boolean ? (
                                        <div className='mt-1.5 flex items-center gap-2.5'>
                                            <button
                                                type='button'
                                                role='switch'
                                                aria-checked={value === 'true'}
                                                aria-label={label(property.key)}
                                                onClick={() =>
                                                    setDrafts((current) => ({
                                                        ...current,
                                                        [property.key]: value === 'true' ? 'false' : 'true',
                                                    }))
                                                }
                                                className={cn(
                                                    'relative h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-150',
                                                    value === 'true'
                                                        ? 'border-primary/60 hostimet-gradient'
                                                        : 'border-input-border bg-input'
                                                )}
                                            >
                                                <span
                                                    className={cn(
                                                        'absolute top-1/2 size-4.5 -translate-y-1/2 rounded-full bg-foreground transition-[left] duration-150',
                                                        value === 'true' ? 'left-[calc(100%-1.375rem)]' : 'left-0.5'
                                                    )}
                                                />
                                            </button>
                                            <span className='text-xs text-muted-foreground'>
                                                {value === 'true' ? 'Enabled' : 'Disabled'}
                                            </span>
                                        </div>
                                    ) : (
                                        <input
                                            value={value}
                                            aria-label={label(property.key)}
                                            onChange={(event) =>
                                                setDrafts((current) => ({
                                                    ...current,
                                                    [property.key]: event.target.value,
                                                }))
                                            }
                                            className='mt-1.5 w-full rounded-xl border border-input-border bg-input px-3 py-2 font-mono text-sm text-foreground outline-none backdrop-blur-md focus:border-primary/70'
                                        />
                                    )}
                                </div>
                            );
                        })}
                        {shown.length === 0 && (
                            <p className='text-sm text-muted-foreground'>No properties match your search.</p>
                        )}
                    </div>
                )}
            </div>
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    <strong className='text-foreground'>Restart your server</strong> after saving properties.
                </span>
            </InfoStrip>
        </ServerContentBlock>
    );
}
