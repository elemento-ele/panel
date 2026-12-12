import { ArrowRight } from 'lucide-react';
import { cn } from '@/sdk';
import { View, type ViewProps } from '@/sdk/theme';
import { orangeButton } from '../shared/Hostimet';

/**
 * The design's server card: a game-banner header, the address and usage
 * underneath, and a full-width manage button. The card's pieces are views
 * of their own, so a theme replaces one and keeps the others. The whole
 * card is the link to the server, so the button is drawn, not nested.
 */
export default function ServerCard({ model, server, className }: ViewProps<'dashboard.serverCard'>) {
    return (
        <div className={cn('flex h-full flex-col', className)}>
            <div
                className='relative min-h-36 overflow-hidden'
                style={{
                    backgroundImage: [
                        'repeating-linear-gradient(90deg, rgb(255 255 255 / 0.045) 0 1px, transparent 1px 56px)',
                        'repeating-linear-gradient(0deg, rgb(255 255 255 / 0.045) 0 1px, transparent 1px 56px)',
                        'radial-gradient(560px 220px at 88% -30%, rgb(255 122 26 / 0.5), transparent 62%)',
                        'radial-gradient(460px 240px at -10% 125%, rgb(255 160 61 / 0.28), transparent 58%)',
                        'linear-gradient(135deg, #1c2b54 0%, #111c3c 48%, #0a1024 100%)',
                    ].join(', '),
                }}
            >
                <div className='absolute inset-x-0 bottom-0 h-20 bg-[linear-gradient(to_top,rgb(9_14_32/0.9),transparent)]' />
                <View name='dashboard.serverCard.identity' model={model} server={server} />
            </div>
            <div className='grid grid-cols-1 gap-x-6 gap-y-2.5 px-5 pt-4 min-[420px]:grid-cols-2'>
                <View name='dashboard.serverCard.address' model={model} server={server} />
                <View name='dashboard.serverCard.metrics' model={model} server={server} />
            </div>
            <div className='mt-auto px-5 pt-5 pb-5'>
                <span className={cn(orangeButton, 'w-full py-3 group-hover:brightness-110')}>
                    Manage server
                    <ArrowRight className='size-4' aria-hidden />
                </span>
            </div>
        </div>
    );
}
