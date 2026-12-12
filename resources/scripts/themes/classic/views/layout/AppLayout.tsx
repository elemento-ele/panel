import { useEffect, useState, type ReactNode } from 'react';
import {
    Archive,
    CalendarClock,
    CodeXml,
    Database,
    ExternalLink,
    Folder,
    Globe,
    History,
    Layers,
    LayoutDashboard,
    LogOut,
    Menu,
    Moon,
    Network,
    Puzzle,
    Rocket,
    Server,
    Settings,
    SquareTerminal,
    Sun,
    UserCog,
    UserRound,
    Users,
    X,
    type LucideIcon,
} from 'lucide-react';
import {
    Avatar,
    cn,
    DropdownMenu,
    Icon,
    NavigationLabel,
    PanelLink,
    SpinnerOverlay,
    Tooltip,
    usePanelLocation,
} from '@/sdk';
import {
    Main,
    Navigation,
    NavigationLink,
    Slot,
    View,
    type AppArea,
    type AppLayoutLink,
    type AppLayoutModel,
    type NavItem,
    type ViewProps,
} from '@/sdk/theme';
import { HostimetServerStateContext } from '../shared/Hostimet';

/**
 * Hostimet shell: dark glass left sidebar (logo, server block with power buttons,
 * grouped menu, account at the bottom) and a top bar with search + Support center,
 * matching the generated Hostimet designs.
 */

const icons = new Map<string, LucideIcon>([
    ['layout-dashboard', LayoutDashboard],
    ['square-terminal', SquareTerminal],
    ['folder', Folder],
    ['database', Database],
    ['calendar-clock', CalendarClock],
    ['users', Users],
    ['archive', Archive],
    ['network', Network],
    ['rocket', Rocket],
    ['settings', Settings],
    ['history', History],
    ['globe', Globe],
    ['code-xml', CodeXml],
    ['layers', Layers],
    ['server', Server],
    ['external-link', ExternalLink],
    ['user-round', UserRound],
    ['user-cog', UserCog],
]);

const itemClass = [
    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium no-underline',
    'text-muted-foreground transition-colors duration-150',
    'hover:bg-popover hover:text-foreground active:bg-popover',
    'hostimet-nav-item',
].join(' ');

const schemeLabels = { dark: 'Dark', light: 'Light' } as const;

function Logo({ model }: { model: AppLayoutModel }) {
    const name = model.brand.name === 'Pterodactyl' ? 'Hostimet' : model.brand.name;
    const split = name.toLowerCase().startsWith('hosti') ? 5 : Math.ceil(name.length / 2);

    return (
        <PanelLink destination={{ to: '/' }} className='flex items-center gap-2.5 px-2 no-underline' aria-label={name}>
            {model.brand.logoUrl ? (
                <img src={model.brand.logoUrl} alt={model.brand.name} className='h-9 w-auto' />
            ) : (
                <>
                    <span
                        aria-hidden
                        className='flex size-9 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 font-header text-base font-bold text-primary'
                    >
                        H
                    </span>
                    <span className='min-w-0'>
                        <span className='block truncate font-header text-lg font-bold leading-tight text-foreground'>
                            {name.slice(0, split)}
                            <span className='text-primary'>{name.slice(split)}</span>
                        </span>
                        <span className='hostimet-tagline block font-semibold uppercase text-muted-foreground'>
                            Game and cloud hosting
                        </span>
                    </span>
                </>
            )}
        </PanelLink>
    );
}

function ItemLabel({ item, badge }: { item: NavItem; badge: ReactNode }) {
    const glyph = item.extensionId === undefined && item.icon ? icons.get(item.icon) : undefined;

    return (
        <>
            {(glyph !== undefined || !item.icon) && <Icon icon={glyph ?? Puzzle} className='size-4 shrink-0' />}
            <NavigationLabel label={item.label} group={item.group} icon={glyph ? null : item.icon} badge={badge} />
        </>
    );
}

/** Area menu with the design's uppercase section labels, in first-seen group order. */
function GroupedNav({ items, label }: { items: readonly NavItem[]; label: string }) {
    const groups: { name: string | null; items: NavItem[] }[] = [];

    for (const item of items) {
        const group = groups.find((entry) => entry.name === item.group);

        if (group) {
            group.items.push(item);
        } else {
            groups.push({ name: item.group, items: [item] });
        }
    }

    return (
        <nav aria-label={label} className='flex flex-col gap-0.5'>
            {groups.map((group) => (
                <div key={group.name ?? ''} className='flex flex-col gap-0.5'>
                    {group.name && (
                        <p className='hostimet-nav-section px-3 pb-1 pt-4 font-bold uppercase text-muted-foreground/80'>
                            {group.name}
                        </p>
                    )}
                    <Navigation items={group.items}>
                        {(item, state) => (
                            <NavigationLink item={item} className={itemClass}>
                                <ItemLabel item={item} badge={state.badge} />
                            </NavigationLink>
                        )}
                    </Navigation>
                </div>
            ))}
        </nav>
    );
}

function AppLinks({ model, only }: { model: AppLayoutModel; only?: AppLayoutLink['id'][] }) {
    const labels = {
        dashboard: 'Servers',
        admin: 'Admin',
        account: 'Account',
    };
    const glyphs = {
        dashboard: Server,
        admin: UserCog,
        account: UserRound,
    };

    return (
        <div className='flex flex-col gap-0.5'>
            {model.links
                .filter((link) => !only || only.includes(link.id))
                .map((link) => (
                    <PanelLink
                        key={link.id}
                        destination={link.destination}
                        exact={link.exact}
                        className={itemClass}
                        aria-label={link.label}
                    >
                        <Icon icon={glyphs[link.id]} className='size-4 shrink-0' />
                        <span>{labels[link.id]}</span>
                    </PanelLink>
                ))}
        </div>
    );
}

function ServerBlock({ area }: { area: Extract<AppArea, { kind: 'server' }> }) {
    const online = area.state === 'running';

    return (
        <div className='border-b border-border px-2 pb-4'>
            <p className='flex items-center gap-2 truncate text-base font-bold text-foreground'>
                {area.name}
                <span
                    aria-label={online ? 'Online' : 'Offline'}
                    className={cn('size-2 shrink-0 rounded-full', online ? 'bg-success' : 'bg-destructive')}
                />
            </p>
            {area.address && (
                <p className='mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground'>
                    <Icon icon={Globe} className='size-3.5 shrink-0' />
                    {area.address}
                </p>
            )}
            <div className='mt-3'>
                <View name='server.power' />
            </div>
        </div>
    );
}

function SidebarBody({ model }: { model: AppLayoutModel }) {
    const { area } = model;

    if (area.kind === 'server') {
        const items = area.adminLink ? [...area.nav.items, area.adminLink] : area.nav.items;

        return (
            <>
                <ServerBlock area={area} />
                <Slot name='server.navigation.before' data={area.server} />
                <GroupedNav items={items} label='Server' />
                <Slot name='server.navigation.after' data={area.server} />
            </>
        );
    }

    if (area.kind === 'account') {
        return (
            <>
                <AppLinks model={model} only={['dashboard', 'admin']} />
                <Slot name='account.navigation.before' />
                <GroupedNav items={area.nav.items} label='Account' />
                <Slot name='account.navigation.after' />
            </>
        );
    }

    return <AppLinks model={model} only={['dashboard', 'admin']} />;
}

function SchemeMenu({
    model,
    setScheme,
}: {
    model: AppLayoutModel;
    setScheme: NonNullable<AppLayoutModel['setScheme']>;
}) {
    return (
        <DropdownMenu
            triggerClassName='cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-muted-foreground transition-colors hover:bg-popover/70 hover:text-foreground'
            triggerContent={
                <>
                    <Icon icon={model.scheme === 'light' ? Sun : Moon} aria-hidden />
                    <span className='sr-only'>Color scheme</span>
                </>
            }
        >
            {model.schemes.map((scheme) => (
                <DropdownMenu.Item key={scheme} checked={scheme === model.preference} onClick={() => setScheme(scheme)}>
                    {schemeLabels[scheme]}
                </DropdownMenu.Item>
            ))}
            <DropdownMenu.Item checked={model.preference === 'system'} onClick={() => setScheme('system')}>
                System
            </DropdownMenu.Item>
        </DropdownMenu>
    );
}

function AccountFooter({ model }: { model: AppLayoutModel }) {
    return (
        <div className='mt-auto border-t border-border pt-3'>
            <AppLinks model={model} only={['account']} />
            <div className='mt-2 flex items-center gap-2.5 rounded-lg px-3 py-2'>
                <span className='flex size-8 shrink-0 items-center overflow-hidden rounded-full'>
                    <Avatar name={model.user.uuid} image={model.user.avatar} />
                </span>
                <span className='min-w-0 flex-1'>
                    <span className='block truncate text-sm font-semibold text-foreground'>{model.user.username}</span>
                    <span className='block truncate text-xs text-muted-foreground'>
                        {model.user.rootAdmin ? 'Administrator' : model.user.email}
                    </span>
                </span>
                {model.setScheme && <SchemeMenu model={model} setScheme={model.setScheme} />}
                <Tooltip placement='top' content='Sign Out'>
                    <button
                        type='button'
                        aria-label='Sign Out'
                        onClick={model.signOut}
                        className='cursor-pointer rounded-lg border-0 bg-transparent p-1.5 text-muted-foreground transition-colors hover:bg-popover/70 hover:text-foreground'
                    >
                        <Icon icon={LogOut} className='size-4' />
                    </button>
                </Tooltip>
            </div>
        </div>
    );
}

function SidebarContent({ model }: { model: AppLayoutModel }) {
    return (
        <>
            <Logo model={model} />
            <div className='mt-6 flex flex-1 flex-col gap-0.5'>
                <Slot name='nav.items.before' />
                <SidebarBody model={model} />
                <Slot name='nav.items.after' />
            </div>
            <AccountFooter model={model} />
        </>
    );
}

export default function AppLayout({ model, className, children }: ViewProps<'layout.app'>) {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const { pathname } = usePanelLocation();

    // Navigating from the drawer closes it; Escape closes it too.
    useEffect(() => setDrawerOpen(false), [pathname]);
    useEffect(() => {
        if (!drawerOpen) {
            return;
        }

        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setDrawerOpen(false);
            }
        };

        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';

        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [drawerOpen]);

    return (
        <div className={cn('flex min-h-dvh w-full', className)}>
            <SpinnerOverlay visible={model.signingOut} />
            <aside className='sticky top-0 hidden h-dvh w-sidebar shrink-0 flex-col overflow-y-auto border-r border-border bg-card px-3 py-5 lg:flex'>
                <SidebarContent model={model} />
            </aside>
            {drawerOpen && (
                <div className='fixed inset-0 z-40 lg:hidden'>
                    <button
                        type='button'
                        aria-label='Close menu'
                        onClick={() => setDrawerOpen(false)}
                        className='absolute inset-0 h-full w-full cursor-default bg-background/80'
                    />
                    <aside
                        aria-label='Menu'
                        className='absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col overflow-y-auto border-r border-border bg-card px-3 py-5'
                    >
                        <button
                            type='button'
                            aria-label='Close menu'
                            onClick={() => setDrawerOpen(false)}
                            className='absolute right-3 top-4 rounded-lg border-0 bg-transparent p-2 text-muted-foreground hover:text-foreground'
                        >
                            <Icon icon={X} className='size-5' />
                        </button>
                        <SidebarContent model={model} />
                    </aside>
                </div>
            )}
            <div className='min-w-0 flex-1'>
                <div className='sticky top-0 z-30 flex items-center gap-2 px-4 pt-4 sm:gap-3 sm:px-6'>
                    <button
                        type='button'
                        aria-label='Open menu'
                        aria-expanded={drawerOpen}
                        onClick={() => setDrawerOpen(true)}
                        className='shrink-0 rounded-lg border border-border bg-card p-2.5 text-foreground lg:hidden'
                    >
                        <Icon icon={Menu} className='size-5' />
                    </button>
                    <div className='hidden min-[480px]:block lg:hidden'>
                        <Logo model={model} />
                    </div>
                    <View name='app.search' className='min-w-0 flex-1 sm:max-w-md' />
                    <div className='ml-auto flex shrink-0 items-center gap-2'>
                        <a
                            href='https://hostimet.com'
                            target='_blank'
                            rel='noopener noreferrer'
                            className='hidden rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground no-underline transition-colors hover:border-primary/50 hover:bg-popover sm:inline-block'
                        >
                            Support center
                        </a>
                        <div className='flex items-center gap-1 lg:hidden'>
                            <AppLinks model={model} />
                            <Tooltip placement='bottom' content='Sign Out'>
                                <button
                                    type='button'
                                    aria-label='Sign Out'
                                    onClick={model.signOut}
                                    className='cursor-pointer rounded-lg border-0 bg-transparent p-2 text-muted-foreground hover:text-foreground'
                                >
                                    <Icon icon={LogOut} className='size-4' />
                                </button>
                            </Tooltip>
                        </div>
                    </div>
                </div>
                <Main>
                    <HostimetServerStateContext.Provider value={model.area.kind === 'server' ? model.area.state : null}>
                        {children}
                    </HostimetServerStateContext.Provider>
                </Main>
            </div>
        </div>
    );
}
