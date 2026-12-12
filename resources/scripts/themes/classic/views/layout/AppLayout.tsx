import { Layers, LogOut, Moon, Sun, UserCog } from 'lucide-react';
import { Avatar, DropdownMenu, Icon, PanelLink, SpinnerOverlay, Tooltip } from '@/sdk';
import { Main, Slot, View, type AppLayoutLink, type AppLayoutModel, type ViewProps } from '@/sdk/theme';

const navItemClass = [
    'flex h-10 shrink-0 items-center gap-2 rounded-lg px-3 sm:px-6 no-underline text-sm font-medium text-muted-foreground cursor-pointer',
    'transition-[background-color,color] duration-150 hover:bg-popover hover:text-foreground active:bg-popover/80',
    'data-[status=active]:bg-primary/15 data-[status=active]:text-primary',
].join(' ');

const schemeLabels = { dark: 'Dark', light: 'Light' } as const;

function LinkIcon({ link, user }: { link: AppLayoutLink; user: AppLayoutModel['user'] }) {
    if (link.id === 'account') {
        return (
            <span className='flex items-center w-5 h-5'>
                <Avatar name={user.uuid} image={user.avatar} />
            </span>
        );
    }

    return <Icon icon={link.id === 'admin' ? UserCog : Layers} />;
}

/** Only rendered when the theme offers more than one scheme. */
function SchemeMenu({
    model,
    setScheme,
}: {
    model: AppLayoutModel;
    setScheme: NonNullable<AppLayoutModel['setScheme']>;
}) {
    return (
        <DropdownMenu
            triggerClassName={navItemClass}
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

function NavigationBar({ model }: { model: AppLayoutModel }) {
    return (
        <div className='sticky top-0 z-30 w-full border-b border-border bg-card/90 backdrop-blur overflow-x-auto scrollbar-none [&::-webkit-scrollbar]:hidden'>
            <SpinnerOverlay visible={model.signingOut} />
            <div className='mx-auto flex h-16 w-full max-w-panel items-center gap-2 px-2'>
                <div id='logo' className='flex-1 min-w-0'>
                    <PanelLink
                        destination={{ to: '/' }}
                        className='flex items-center gap-2.5 truncate px-2 no-underline text-foreground transition-colors duration-150 hover:text-primary'
                    >
                        {model.brand.logoUrl ? (
                            <img src={model.brand.logoUrl} alt={model.brand.name} className='h-8 w-auto' />
                        ) : (
                            <>
                                <span
                                    aria-hidden
                                    className='flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary font-header text-base font-bold text-primary-foreground'
                                >
                                    H
                                </span>
                                <span className='truncate font-header text-xl font-semibold'>
                                    {model.brand.name === 'Pterodactyl' ? 'Hostimet' : model.brand.name}
                                </span>
                            </>
                        )}
                    </PanelLink>
                </div>
                <div className='flex shrink-0 items-center justify-center gap-1'>
                    <Slot name='nav.items.before' />
                    <View name='app.search' className={navItemClass} />
                    {model.links.map((link) => (
                        <Tooltip key={link.id} placement='bottom' content={link.label}>
                            <PanelLink
                                destination={link.destination}
                                exact={link.exact}
                                className={navItemClass}
                                aria-label={link.label}
                            >
                                <LinkIcon link={link} user={model.user} />
                                <span className='hidden lg:inline'>{link.label}</span>
                            </PanelLink>
                        </Tooltip>
                    ))}
                    {model.setScheme && <SchemeMenu model={model} setScheme={model.setScheme} />}
                    <Tooltip placement='bottom' content='Sign Out'>
                        <button type='button' aria-label='Sign Out' onClick={model.signOut} className={navItemClass}>
                            <Icon icon={LogOut} />
                        </button>
                    </Tooltip>
                    <Slot name='nav.items.after' />
                </div>
            </div>
        </div>
    );
}

export default function AppLayout({ model, className, children }: ViewProps<'layout.app'>) {
    return (
        <div className={className}>
            <NavigationBar model={model} />
            <Main>{children}</Main>
        </div>
    );
}
