import { Box } from 'lucide-react';
import { Icon, Input, InputSpinner, Select } from '@/sdk';
import type { ViewProps } from '@/sdk/theme';
import { glassCard } from '../../shared/Hostimet';

export default function StartupImage({ model, className }: ViewProps<'server.startup.image'>) {
    return (
        <section className={`${glassCard} p-5 ${className ?? ''}`}>
            <div className='flex items-center gap-3'>
                <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary [&_svg]:size-5'>
                    <Icon icon={Box} aria-hidden />
                </span>
                <h2 className='text-base font-semibold text-foreground'>Docker Image</h2>
            </div>
            <div className='mt-4'>
                {model.images.length > 1 && !model.custom ? (
                    <>
                        <InputSpinner visible={model.pending}>
                            <Select
                                disabled={model.images.length < 2}
                                value={model.image}
                                onChange={(value) => void model.select(String(value)).catch(() => {})}
                                options={model.images.map(({ label, value }) => ({ value, label }))}
                            />
                        </InputSpinner>
                        <p className='mt-2 text-sm text-muted-foreground'>
                            This is an advanced feature allowing you to select a Docker image to use when running this
                            server instance.
                        </p>
                    </>
                ) : (
                    <>
                        <Input disabled readOnly value={model.image} className='rounded-lg bg-popover/60 font-mono' />
                        {model.custom && (
                            <p className='mt-2 text-sm text-muted-foreground'>
                                This server&apos;s Docker image has been manually set by an administrator and cannot be
                                changed through this UI.
                            </p>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}
