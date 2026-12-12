import { useEffect, useRef, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { toast } from 'sonner';
import { useMotd, useSetMotd } from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { MOTD_COLORS, MOTD_FORMATS, insertMotdCode, parseMotd } from './motd';

/** MOTD editor: § color/format picker + live preview, real server.properties. */
export default function MotdCard() {
    const uuid = useCurrentServerUuid() ?? '';
    const motd = useMotd(uuid);
    const save = useSetMotd(uuid);
    const [draft, setDraft] = useState<string | null>(null);
    const textarea = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
        if (draft === null && motd.data?.motd !== null && motd.data?.motd !== undefined) {
            setDraft(motd.data.motd);
        }
    }, [draft, motd.data]);

    const value = draft ?? '';
    const dirty = motd.data?.motd !== null && motd.data?.motd !== undefined && value !== motd.data.motd;

    const insert = (code: string) => {
        const start = textarea.current?.selectionStart ?? value.length;
        const next = insertMotdCode(value, start, code);

        setDraft(next.text);
        requestAnimationFrame(() => {
            textarea.current?.focus();
            textarea.current?.setSelectionRange(next.cursor, next.cursor);
        });
    };

    return (
        <section className={`${glassCard} p-5`}>
            <div className='flex items-center gap-3'>
                <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'>
                    <MessageSquareText className='size-5' aria-hidden />
                </span>
                <div>
                    <h2 className='text-base font-semibold text-foreground'>Server MOTD</h2>
                    <p className='text-sm text-muted-foreground'>Message shown under your server name in the list.</p>
                </div>
            </div>
            {motd.isLoading && (
                <div className='py-8'>
                    <Spinner centered />
                </div>
            )}
            {motd.data && !motd.data.exists && (
                <p className='mt-4 text-sm text-muted-foreground'>
                    No server.properties file yet. Start the server once to create it, then set the MOTD here.
                </p>
            )}
            {motd.data?.exists && (
                <>
                    <div className='mt-4 flex flex-wrap items-center gap-1.5' aria-label='MOTD colors'>
                        {MOTD_COLORS.map((color) => (
                            <button
                                key={color.code}
                                type='button'
                                title={`${color.name} (§${color.code})`}
                                aria-label={`Insert ${color.name} color`}
                                onClick={() => insert(color.code)}
                                className='size-6 rounded-md border border-border transition-transform duration-150 hover:scale-110'
                                style={{ backgroundColor: color.hex }}
                            />
                        ))}
                    </div>
                    <div className='mt-2 flex flex-wrap gap-1.5' aria-label='MOTD formatting'>
                        {MOTD_FORMATS.map((format) => (
                            <button
                                key={format.code}
                                type='button'
                                onClick={() => insert(format.code)}
                                className={cn(
                                    'rounded-md border border-border bg-popover px-2.5 py-1 text-xs font-semibold text-muted-foreground transition-colors duration-150 hover:border-primary/50 hover:text-foreground',
                                    format.code === 'l' && 'font-bold',
                                    format.code === 'o' && 'italic',
                                    format.code === 'n' && 'underline',
                                    format.code === 'm' && 'line-through'
                                )}
                            >
                                {format.name}
                            </button>
                        ))}
                    </div>
                    <textarea
                        ref={textarea}
                        value={value}
                        rows={2}
                        maxLength={200}
                        aria-label='MOTD text'
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder='§aWelcome to my server!'
                        className='mt-3 w-full rounded-lg border border-input-border bg-input px-3 py-2 font-mono text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/70'
                    />
                    <div className='mt-3 rounded-lg border border-border bg-popover px-4 py-3'>
                        <p className='text-xs font-semibold uppercase tracking-wider text-muted-foreground'>Preview</p>
                        <p className='mt-1 min-h-6 whitespace-pre-wrap font-mono text-sm text-foreground'>
                            {parseMotd(value).map((segment) => (
                                <span
                                    key={segment.id}
                                    style={{
                                        color: segment.color ?? undefined,
                                        fontWeight: segment.bold ? 700 : undefined,
                                        fontStyle: segment.italic ? 'italic' : undefined,
                                        textDecoration:
                                            [segment.underline && 'underline', segment.strikethrough && 'line-through']
                                                .filter(Boolean)
                                                .join(' ') || undefined,
                                    }}
                                >
                                    {segment.obfuscated ? segment.text.replaceAll(/./g, '▓') : segment.text}
                                </span>
                            ))}
                            {value === '' && <span className='text-muted-foreground'>A Minecraft Server</span>}
                        </p>
                    </div>
                    <div className='mt-4 flex flex-wrap items-center justify-between gap-3'>
                        <p className='text-sm text-muted-foreground'>Restart the server after saving to apply.</p>
                        <button
                            type='button'
                            className={orangeButton}
                            disabled={!dirty || save.isPending}
                            onClick={() =>
                                save.mutate(value, {
                                    onSuccess: () => toast.success('MOTD saved. Restart the server to apply.'),
                                })
                            }
                        >
                            {save.isPending ? 'Saving…' : 'Save MOTD'}
                        </button>
                    </div>
                </>
            )}
        </section>
    );
}
