import { use, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { cn, Form } from '@/sdk';
import { AuthBrandContext } from './brand';

interface Props {
    title: string;
    subtitle?: string;
    submit: () => void;
    className?: string;
    children: ReactNode;
}

/** The Hostimet sign-in card: a dark panel with the brand mark, title and form. */
export default function AuthCard({ title, subtitle, submit, className, children }: Props) {
    const brand = use(AuthBrandContext);
    const name = brand?.name && brand.name !== 'Pterodactyl' ? brand.name : 'Hostimet';

    return (
        <div className={cn('w-full', className)}>
            <Form form={{ handleSubmit: submit }} className='w-full'>
                <div className='w-full rounded-2xl border border-border bg-card/90 p-8 shadow-2xl backdrop-blur'>
                    {brand?.logoUrl ? (
                        <img src={brand.logoUrl} alt={name} className='mb-6 h-12 w-12 rounded-xl object-contain' />
                    ) : (
                        <span className='mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-2xl font-black italic text-foreground'>
                            H
                        </span>
                    )}
                    <h2 className='text-3xl font-bold text-foreground'>{title}</h2>
                    {subtitle && <p className='mt-2 text-sm text-muted-foreground'>{subtitle}</p>}
                    <div className='mt-8'>{children}</div>
                    <div className='mt-8 flex items-center justify-center gap-2 border-t border-border pt-5 text-xs text-muted-foreground'>
                        <ShieldCheck className='h-3.5 w-3.5 text-primary' />
                        Secure access to your panel
                    </div>
                </div>
            </Form>
            <p className='mt-4 text-center text-xs text-muted-foreground'>
                &copy; 2015 - <span suppressHydrationWarning>{new Date().getFullYear()}</span>
                &nbsp;
                <a
                    rel='noopener nofollow noreferrer'
                    href='https://pterodactyl.io'
                    target='_blank'
                    className='text-muted-foreground no-underline hover:text-secondary-foreground'
                >
                    Pterodactyl Software
                </a>
            </p>
        </div>
    );
}

export const authLinkClass = 'text-sm text-primary no-underline transition-colors hover:text-primary/80';
