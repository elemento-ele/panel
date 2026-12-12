import { Main, type ViewProps } from '@/sdk/theme';

/** The account menu lives in the app shell's sidebar; this frame renders the page. */
export default function AccountLayout({ className, children }: ViewProps<'layout.account'>) {
    return <Main className={className}>{children}</Main>;
}
