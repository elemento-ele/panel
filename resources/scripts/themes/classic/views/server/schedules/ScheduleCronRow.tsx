import { cn, type ScheduleCron } from '@/sdk';

/** The cron fields in a row, as the schedule list shows them. */
export default function ScheduleCronRow({ cron, className }: { cron: ScheduleCron; className?: string }) {
    return (
        <div className={cn('flex', className)}>
            <div className='w-1/5 sm:w-auto text-center'>
                <p className='font-mono font-medium text-foreground'>{cron.minute}</p>
                <p className='text-xs font-semibold tracking-wide text-primary/80 uppercase'>Minute</p>
            </div>
            <div className='w-1/5 sm:w-auto text-center ml-4'>
                <p className='font-mono font-medium text-foreground'>{cron.hour}</p>
                <p className='text-xs font-semibold tracking-wide text-primary/80 uppercase'>Hour</p>
            </div>
            <div className='w-1/5 sm:w-auto text-center ml-4'>
                <p className='font-mono font-medium text-foreground'>{cron.dayOfMonth}</p>
                <p className='text-xs font-semibold tracking-wide text-primary/80 uppercase'>Day (Month)</p>
            </div>
            <div className='w-1/5 sm:w-auto text-center ml-4'>
                <p className='font-mono font-medium text-foreground'>{cron.month}</p>
                <p className='text-xs font-semibold tracking-wide text-primary/80 uppercase'>Month</p>
            </div>
            <div className='w-1/5 sm:w-auto text-center ml-4'>
                <p className='font-mono font-medium text-foreground'>{cron.dayOfWeek}</p>
                <p className='text-xs font-semibold tracking-wide text-primary/80 uppercase'>Day (Week)</p>
            </div>
        </div>
    );
}
