import { Info, Layers } from 'lucide-react';
import { InfoStrip, darkButton, glassCard } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';
import { MinecraftPage } from './MinecraftShell';

const software = [
    ['Purpur', 'Performance fork of Paper'],
    ['Pufferfish', 'Optimized Paper fork'],
    ['Paper', 'High performance plugins'],
    ['Spigot', 'Classic plugin server'],
    ['Vanilla', 'Official Minecraft server'],
    ['Folia', 'Regionised multithreading'],
    ['Velocity', 'Modern proxy server'],
    ['Waterfall', 'BungeeCord fork proxy'],
    ['BungeeCord', 'Classic proxy server'],
    ['Mohist', 'Forge + Bukkit hybrid'],
    ['Arclight', 'Forge + Spigot hybrid'],
] as const;

export default function VersionsPage() {
    return (
        <MinecraftPage label='Minecraft versions' title='Versions' icon={Layers}>
            <p className='-mt-3 mb-5 text-sm text-muted-foreground'>Choose your server software.</p>
            <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
                {software.map(([name, description]) => (
                    <div key={name} className={cn(glassCard, 'flex items-center gap-4 p-5')}>
                        <span className='flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary/15 font-header text-sm font-bold text-primary'>
                            {name.slice(0, 1)}
                        </span>
                        <span className='min-w-0 flex-1'>
                            <span className='block truncate font-semibold text-foreground'>{name}</span>
                            <span className='block truncate text-xs text-muted-foreground'>{description}</span>
                        </span>
                        <button
                            type='button'
                            className={darkButton}
                            disabled
                            title='Version installer is not enabled on this panel yet'
                        >
                            Browse
                        </button>
                    </div>
                ))}
            </div>
            <InfoStrip>
                <Info className='size-5 shrink-0 text-primary' aria-hidden />
                <span>
                    The version installer is not enabled on this panel yet. Your current server software stays as it is;
                    change the jar from Startup or Files.
                </span>
            </InfoStrip>
        </MinecraftPage>
    );
}
