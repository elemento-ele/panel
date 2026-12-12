import { Main, type ViewProps } from '@/sdk/theme';

/**
 * The server menu lives in the app shell's sidebar (layout.app reads it from its
 * area model); this frame only renders the routed page. The navigation slots
 * render in the sidebar around the menu.
 */
export default function ServerLayout({ className, children }: ViewProps<'layout.server'>) {
    return <Main className={className}>{children}</Main>;
}
