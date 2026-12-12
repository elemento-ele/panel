import { Fragment, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Icon, PanelLink } from '@/sdk';
import type { FileBreadcrumb } from '@/sdk/theme';

const linkClass = 'rounded px-1 text-muted-foreground no-underline transition-colors duration-150 hover:text-primary';
const separator = <Icon icon={ChevronRight} aria-hidden className='size-3.5 shrink-0 text-muted-foreground/70' />;

interface Props {
    crumbs: readonly FileBreadcrumb[];
    /** The open file, after the crumbs. */
    file?: string | null;
    /** Shown before the path, in place of its indent. */
    children?: ReactNode;
}

export default function Breadcrumbs({ crumbs, file, children }: Props) {
    return (
        <div className='flex grow-0 items-center gap-1 overflow-x-hidden text-sm text-muted-foreground'>
            {children}
            <span className='px-1'>home</span>
            {crumbs.map(({ name, path, destination }) => (
                <Fragment key={path}>
                    {separator}
                    {destination ? (
                        <PanelLink destination={destination} className={linkClass}>
                            {name}
                        </PanelLink>
                    ) : (
                        <span className='px-1 text-foreground'>{name}</span>
                    )}
                </Fragment>
            ))}
            {file && (
                <>
                    {separator}
                    <span className='px-1 text-foreground'>{file}</span>
                </>
            )}
        </div>
    );
}
