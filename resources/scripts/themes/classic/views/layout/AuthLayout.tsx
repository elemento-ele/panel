import type { CSSProperties } from 'react';
import { ChevronDown, Headphones, ShieldCheck, ShoppingCart, Zap } from 'lucide-react';
import { cn, Main, type ViewProps } from '@/sdk/theme';
import { AuthBrandContext } from '../auth/brand';

/**
 * Hostimet auth shell: the marketing site's dark Minecraft backdrop, top navigation and
 * headline beside the sign-in card. Theme tokens are scoped to this shell so the orange
 * accent recolours the card's inputs and buttons without touching the rest of the panel.
 */
const hostimetTokens = {
    '--background': '#0d1424',
    '--foreground': '#f8fafc',
    '--card': '#0a0f1a',
    '--card-foreground': '#f8fafc',
    '--primary': '#f97316',
    '--primary-foreground': '#ffffff',
    '--muted-foreground': '#94a3b8',
    '--border': 'rgb(255 255 255 / 0.1)',
    '--input': '#0d1424',
    '--input-border': 'rgb(255 255 255 / 0.1)',
    '--ring': '#f97316',
} as CSSProperties;

const backdrop: CSSProperties = {
    backgroundColor: '#05080f',
    backgroundImage: [
        'radial-gradient(circle at 18% 78%, rgb(249 115 22 / 0.14), transparent 34rem)',
        'radial-gradient(circle at 82% 12%, rgb(30 58 138 / 0.35), transparent 40rem)',
        'radial-gradient(circle at 70% 88%, rgb(249 115 22 / 0.08), transparent 26rem)',
        'linear-gradient(180deg, rgb(5 8 15 / 0.55), rgb(5 8 15 / 0.92) 78%)',
        'repeating-linear-gradient(0deg, rgb(148 163 184 / 0.045) 0 1px, transparent 1px 72px)',
        'repeating-linear-gradient(90deg, rgb(148 163 184 / 0.045) 0 1px, transparent 1px 72px)',
        'linear-gradient(135deg, #0a1120 0%, #071224 45%, #04070d 100%)',
    ].join(', '),
};

const navItems = ['Game Servers', 'Cloud Server', 'Panels', 'Calculator', 'About'];

const features = [
    { icon: Zap, title: 'Instant Setup', text: 'Deploy in seconds' },
    { icon: ShieldCheck, title: 'DDoS Protection', text: 'Always-on defense' },
    { icon: Headphones, title: '24/7 Support', text: 'Real humans, fast replies' },
];

export default function AuthLayout({ model, className, children }: ViewProps<'layout.auth'>) {
    const { brand } = model;
    const name = brand.name && brand.name !== 'Pterodactyl' ? brand.name : 'Hostimet';

    return (
        <AuthBrandContext value={model.brand}>
            <div className={cn('relative min-h-screen overflow-hidden text-white', className)} style={backdrop}>
                {/* Faint blocky shapes and embers over the backdrop, echoing the site artwork. */}
                <div aria-hidden className='pointer-events-none absolute inset-0'>
                    <div className='absolute -left-16 top-40 h-56 w-56 rotate-12 bg-emerald-950/40' />
                    <div className='absolute right-[8%] top-24 h-40 w-40 -rotate-6 bg-slate-800/30' />
                    <div className='absolute bottom-24 left-[38%] h-32 w-32 rotate-45 bg-orange-950/30' />
                    <div className='absolute left-[12%] top-[64%] h-1.5 w-1.5 rounded-full bg-orange-400/70' />
                    <div className='absolute left-[56%] top-[22%] h-1 w-1 rounded-full bg-orange-300/60' />
                    <div className='absolute left-[84%] top-[58%] h-1.5 w-1.5 rounded-full bg-orange-400/50' />
                    <div className='absolute left-[30%] top-[86%] h-1 w-1 rounded-full bg-amber-300/60' />
                </div>

                <header className='relative z-10 mx-auto flex h-[72px] w-full max-w-[1400px] items-center gap-8 px-6 lg:px-10'>
                    <a href='/' className='flex shrink-0 items-center gap-3 no-underline'>
                        {brand.logoUrl ? (
                            <img src={brand.logoUrl} alt={name} className='h-10 w-10 rounded-lg object-contain' />
                        ) : (
                            <span className='flex h-10 w-10 items-center justify-center rounded-lg bg-orange-500 text-xl font-black italic text-white'>
                                H
                            </span>
                        )}
                        <span className='leading-none'>
                            <span className='block text-xl font-bold text-white'>
                                {name === 'Hostimet' ? (
                                    <>
                                        Host<span className='text-orange-500'>imet</span>
                                    </>
                                ) : (
                                    name
                                )}
                            </span>
                            <span className='mt-1 block text-[9px] font-medium uppercase tracking-[0.28em] text-slate-400'>
                                Game and Cloud Hosting
                            </span>
                        </span>
                    </a>

                    <nav
                        aria-label='Hostimet'
                        className='ml-4 hidden items-center gap-7 text-sm text-slate-300 xl:flex'
                    >
                        {navItems.map((item) => (
                            <span
                                key={item}
                                className='flex cursor-pointer items-center gap-1 transition-colors hover:text-white'
                            >
                                {item}
                                {(item === 'Game Servers' || item === 'Cloud Server' || item === 'Panels') && (
                                    <ChevronDown className='h-3.5 w-3.5 text-slate-500' />
                                )}
                            </span>
                        ))}
                    </nav>

                    <div className='ml-auto flex items-center gap-3 text-sm'>
                        <span className='hidden cursor-pointer rounded-full bg-white/5 px-4 py-2 font-medium text-white transition-colors hover:bg-white/10 md:block'>
                            Support
                        </span>
                        <span className='hidden h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/10 text-slate-300 transition-colors hover:text-white md:flex'>
                            <ShoppingCart className='h-4 w-4' />
                        </span>
                        <span className='hidden cursor-pointer font-medium text-slate-200 transition-colors hover:text-white sm:block'>
                            Sign In
                        </span>
                        <span className='cursor-pointer rounded-full bg-orange-500 px-5 py-2.5 font-semibold text-white transition-colors hover:bg-orange-400'>
                            Get Started
                        </span>
                    </div>
                </header>

                <div
                    className='relative z-10 mx-auto grid w-full max-w-[1400px] items-center gap-12 px-6 pb-20 pt-8 lg:grid-cols-[1.15fr_0.85fr] lg:px-10 lg:pt-14'
                    style={hostimetTokens}
                >
                    <section className='hidden md:block'>
                        <p className='text-xs font-semibold uppercase tracking-[0.35em] text-orange-500'>
                            Minecraft Hosting
                        </p>
                        <h1 className='mt-5 text-6xl font-bold leading-[1.05] text-white xl:text-7xl'>
                            Host your own
                            <br />
                            <span className='text-orange-500'>Minecraft</span> Servers
                        </h1>
                        <p className='mt-6 max-w-xl text-lg leading-relaxed text-slate-400'>
                            Experience lightning-fast performance, unbeatable reliability, and 24/7 support for all your
                            favorite games.
                        </p>
                        <div className='mt-14 flex flex-wrap gap-x-10 gap-y-6'>
                            {features.map(({ icon: Icon, title, text }) => (
                                <div key={title} className='flex items-start gap-3'>
                                    <Icon className='mt-0.5 h-5 w-5 shrink-0 text-orange-500' />
                                    <span>
                                        <span className='block text-sm font-semibold text-white'>{title}</span>
                                        <span className='mt-0.5 block text-sm text-slate-400'>{text}</span>
                                    </span>
                                </div>
                            ))}
                        </div>
                    </section>

                    <div className='w-full max-w-[480px] justify-self-center lg:justify-self-end'>
                        <Main>{children}</Main>
                    </div>
                </div>
            </div>
        </AuthBrandContext>
    );
}
