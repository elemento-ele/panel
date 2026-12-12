import {
    Blocks,
    BookOpen,
    Code2,
    Database,
    Egg,
    HeartHandshake,
    KeyRound,
    LifeBuoy,
    MapPin,
    Network,
    Server,
    Settings,
    Users,
    type LucideIcon,
} from 'lucide-react';
import { Link, type LinkProps } from '@tanstack/react-router';
import Icon from '@/components/elements/Icon';
import { useAdminVersion } from '@/api/admin/version/queries';
import type { AdminVersion } from '@/api/admin/version/queries';
import PageContentBlock from '@/components/elements/PageContentBlock';
import OverviewVersionCard from '@/components/admin/overview/OverviewVersionCard';
import Spinner from '@/components/elements/Spinner';
import { darkButton, glassCard, sectionLabel } from '@/components/elements/Hostimet';
import { httpErrorToHuman } from '@/api/http';
import { ServerError } from '@/components/elements/ScreenBlock';
import Slot from '@/extensions/Slot';
import { cn } from '@/lib/cn';

const sections: { to: LinkProps['to']; label: string; description: string; icon: LucideIcon }[] = [
    { to: '/panel/users', label: 'Users', description: 'Create, edit, and remove user accounts.', icon: Users },
    { to: '/panel/locations', label: 'Locations', description: 'Group nodes into physical locations.', icon: MapPin },
    { to: '/panel/nodes', label: 'Nodes', description: 'Manage Wings daemons and allocations.', icon: Network },
    { to: '/panel/servers', label: 'Servers', description: 'Provision and manage game servers.', icon: Server },
    {
        to: '/panel/databases',
        label: 'Database Hosts',
        description: 'Configure MySQL hosts for server databases.',
        icon: Database,
    },
    { to: '/panel/mounts', label: 'Mounts', description: 'Define host → container mount points.', icon: Blocks },
    { to: '/panel/eggs', label: 'Eggs', description: 'Manage server templates and variables.', icon: Egg },
    {
        to: '/panel/settings',
        label: 'Settings',
        description: 'General, mail, and advanced configuration.',
        icon: Settings,
    },
    { to: '/panel/api', label: 'API Keys', description: 'Issue application API credentials.', icon: KeyRound },
];

const externalLinks = (version: AdminVersion) => [
    { href: version.discord, label: 'Get Help', icon: LifeBuoy },
    { href: 'https://pterodactyl.io', label: 'Documentation', icon: BookOpen },
    { href: 'https://github.com/pterodactyl/panel', label: 'GitHub', icon: Code2 },
    { href: version.donations, label: 'Support Project', icon: HeartHandshake },
];

export default function OverviewContainer() {
    const { data: version, error, refetch } = useAdminVersion();

    if (error && !version) {
        return <ServerError message={httpErrorToHuman(error)} onRetry={() => refetch()} />;
    }

    return (
        <PageContentBlock title='Admin Overview'>
            <div className='mb-6'>
                <p className={sectionLabel}>Admin panel</p>
                <h1 className='mt-2 font-header text-4xl font-bold tracking-wide text-foreground sm:text-5xl'>
                    Administration
                </h1>
                <p className='mt-2 text-sm text-muted-foreground sm:text-base'>
                    Manage your users, infrastructure, servers, and panel settings.
                </p>
            </div>
            <Slot name='panel.overview.before' />
            {version ? (
                <>
                    <OverviewVersionCard version={version} />
                    <div className='mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4'>
                        {externalLinks(version).map((link) => (
                            <a
                                key={link.href}
                                href={link.href}
                                target='_blank'
                                rel='noreferrer'
                                className={cn(darkButton, 'py-3 hover:border-primary/60')}
                            >
                                <Icon icon={link.icon} className='h-4 w-4 text-primary' />
                                {link.label}
                            </a>
                        ))}
                    </div>
                </>
            ) : (
                <Spinner size='large' centered />
            )}
            <div className='grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3'>
                {sections.map((s) => (
                    <Link
                        key={s.to}
                        to={s.to}
                        className={cn(
                            glassCard,
                            'group block p-5 no-underline transition-[border-color,background-color] duration-150 hover:border-primary/50 hover:bg-popover/70'
                        )}
                    >
                        <span className='flex size-11 items-center justify-center rounded-xl border border-primary/50 bg-[linear-gradient(180deg,rgb(255_160_61/0.35),rgb(255_122_26/0.18))] text-primary shadow-[0_10px_28px_rgb(255_122_26/0.25)] transition-[filter] duration-150 group-hover:brightness-110 [&_svg]:size-5'>
                            <Icon icon={s.icon} aria-hidden />
                        </span>
                        <p className='mt-4 text-base font-semibold text-foreground'>{s.label}</p>
                        <p className='mt-1 text-sm text-muted-foreground'>{s.description}</p>
                    </Link>
                ))}
            </div>
            <Slot name='panel.overview.after' />
        </PageContentBlock>
    );
}
