import { useState } from 'react';
import { Button, PanelLink } from '@/sdk';
import { Slot, type ViewProps } from '@/sdk/theme';
import { TextField } from '../shared/fields';
import AuthCard, { authLinkClass } from './AuthCard';

const inputClass =
    'rounded-lg border-white/10 bg-[#0d1424] px-4 py-3.5 text-white placeholder:text-slate-500 focus:border-orange-500 focus:ring-orange-500/30';

export default function LoginPage({ model, className }: ViewProps<'page.auth.login'>) {
    const { fields, Captcha } = model;
    const [remember, setRemember] = useState(false);

    return (
        <AuthCard
            title='Welcome back'
            subtitle='Sign in to manage your servers and services.'
            submit={model.submit}
            className={className}
        >
            <TextField field={fields.username} light label='Username or Email' className={inputClass} />
            <div className='mt-5'>
                <TextField field={fields.password} light label='Password' className={inputClass} />
            </div>
            <div className='mt-5 flex items-center justify-between'>
                <label className='flex cursor-pointer items-center gap-2 text-sm text-slate-300'>
                    <input
                        type='checkbox'
                        checked={remember}
                        onChange={(event) => setRemember(event.target.checked)}
                        className='h-4 w-4 rounded border-white/20 bg-[#0d1424] accent-orange-500'
                    />
                    Remember me
                </label>
                <PanelLink destination={model.forgotPassword} className={authLinkClass}>
                    Forgot password?
                </PanelLink>
            </div>
            <div className='mt-6'>
                <Button
                    type='submit'
                    size='xlarge'
                    disabled={!model.canSubmit}
                    isLoading={model.submitting}
                    className='rounded-lg border-orange-500 bg-orange-500 py-3.5 text-base font-semibold normal-case tracking-normal text-white transition-colors hover:border-orange-400 hover:bg-orange-400'
                >
                    Sign in &rarr;
                </Button>
            </div>
            <Slot name='auth.login.form.after' data={model.route} />
            {Captcha && <Captcha />}
        </AuthCard>
    );
}
