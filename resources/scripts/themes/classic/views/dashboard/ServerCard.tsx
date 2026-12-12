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
            <div className='hostimet-banner relative min-h-36 overflow-hidden'>
                <div className='absolute inset-x-0 bottom-0 h-20 hostimet-banner-fade' />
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
