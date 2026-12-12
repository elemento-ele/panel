import { FolderOpen, Monitor, Terminal } from 'lucide-react';
import {
    Avatar,
    cn,
    formatDate,
    fromNow,
    PanelLink,
    Tooltip,
    Translate,
    type ActivityEntry,
    type ActivityProperties,
    type TranslationValue,
    type TranslationValues,
} from '@/sdk';
import { activityGridClass } from './grid';
import ActivityMetadataButton from './ActivityMetadataButton';

const activityIconClass =
    'flex items-center gap-1 text-muted-foreground [&_svg]:h-4 [&_svg]:w-4 [&_svg]:cursor-pointer [&_svg]:transition-colors [&_svg]:hover:text-primary';

const activityDescriptionClass =
    'mt-0.5 text-sm break-words text-muted-foreground [&_strong]:break-all [&_strong]:font-semibold [&_strong]:text-foreground';

/** Emphasises every value the description interpolates, apart from the counts its plurals read. */
function wrapProperty(value: TranslationValue): TranslationValue {
    if (Array.isArray(value)) {
        return value.map(wrapProperty);
    }

    if (value === true || value === false) {
        return value;
    }

    if (value instanceof Object) {
        return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [
                key,
                key === 'count' || key.endsWith('_count') ? item : wrapProperty(item),
            ])
        );
    }

    return `<strong>${String(value)}</strong>`;
}

const wrapProperties = (properties: ActivityProperties): TranslationValues =>
    Object.fromEntries(Object.entries(properties).map(([key, value]) => [key, wrapProperty(value)]));

export default function ActivityLogEntry({ entry }: { entry: ActivityEntry }) {
    const { actor } = entry;
    const username = actor?.username || 'System';

    return (
        <div
            className={cn(
                activityGridClass,
                'group border-b border-border py-3.5 transition-colors last:border-0 hover:bg-primary/5'
            )}
        >
            <div className='flex min-w-0 items-center gap-3'>
                {actor?.avatar ? (
                    <span className='flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full ring-2 ring-primary/60'>
                        <Avatar name={actor.username || actor.email || 'system'} image={actor.avatar} />
                    </span>
                ) : (
                    <span
                        aria-hidden
                        className='flex size-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(180deg,#ffa03d,#ff7a1a)] text-sm font-bold text-white shadow-[0_8px_20px_rgb(255_122_26/0.35)]'
                    >
                        {username.charAt(0).toUpperCase()}
                    </span>
                )}
                <Tooltip placement='top' content={actor?.email || 'System User'}>
                    <span className='truncate font-semibold text-foreground'>{username}</span>
                </Tooltip>
            </div>
            <div className='col-span-2 min-w-0 md:col-span-1'>
                <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                    <PanelLink
                        destination={entry.filter}
                        includeSearch
                        className='font-mono text-sm text-foreground transition-colors duration-75 hover:text-primary active:text-primary'
                    >
                        {entry.event}
                    </PanelLink>
                    <div className={activityIconClass}>
                        {entry.api && (
                            <Tooltip placement='top' content='Using API Key'>
                                <Terminal />
                            </Tooltip>
                        )}
                        {entry.sftp && (
                            <Tooltip placement='top' content='Using SFTP'>
                                <FolderOpen />
                            </Tooltip>
                        )}
                        {entry.userAgent !== null && (
                            <Tooltip content={entry.userAgent} placement='top'>
                                <span>
                                    <Monitor />
                                </span>
                            </Tooltip>
                        )}
                    </div>
                </div>
                <p className={activityDescriptionClass}>
                    <Translate
                        ns='activity'
                        values={wrapProperties(entry.properties)}
                        i18nKey={entry.event.replace(':', '.')}
                    />
                </p>
                {/* IP and time fold under the event on narrow screens, where the columns hide. */}
                <p className='mt-1 text-xs text-muted-foreground md:hidden'>
                    {entry.ip && <>{entry.ip} &middot; </>}
                    {fromNow(entry.timestamp)}
                </p>
            </div>
            <p className='hidden truncate text-sm text-muted-foreground md:block'>{entry.ip ?? '—'}</p>
            <p className='hidden text-sm whitespace-nowrap text-muted-foreground md:block'>
                <Tooltip placement='right' content={formatDate(entry.timestamp, 'MMM Do, YYYY H:mm:ss')}>
                    <span>{fromNow(entry.timestamp)}</span>
                </Tooltip>
            </p>
            <div className='row-start-1 justify-self-end md:row-auto'>
                {entry.hasMetadata && <ActivityMetadataButton meta={entry.properties} />}
            </div>
        </div>
    );
}
