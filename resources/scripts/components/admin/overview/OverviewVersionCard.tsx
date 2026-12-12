import type { AdminVersion } from '@/api/admin/version/queries';
import { Alert } from '@/components/elements/alert';

export default function OverviewVersionCard({ version }: { version: AdminVersion }) {
    return (
        <Alert
            type={version.is_latest ? 'success' : 'warning'}
            title={version.is_latest ? 'Your panel is up-to-date.' : 'A panel update is available.'}
            className='mb-6 rounded-2xl px-5 py-4 backdrop-blur-md shadow-[0_18px_50px_rgb(0_0_0/0.35)] [&_[data-part=title]]:text-base'
        >
            {version.is_latest ? (
                <>
                    You are running version <code className='font-mono'>{version.current}</code>.
                </>
            ) : (
                <>
                    You are running version <code className='font-mono'>{version.current}</code>; the latest available
                    is{' '}
                    <a
                        href={`https://github.com/pterodactyl/panel/releases/v${version.latest}`}
                        target='_blank'
                        rel='noreferrer'
                        className='font-mono underline transition-colors hover:text-accent'
                    >
                        {version.latest}
                    </a>
                    . Follow the{' '}
                    <a
                        href='https://pterodactyl.io/docs/v2/panel/updating'
                        target='_blank'
                        rel='noreferrer'
                        className='underline transition-colors hover:text-accent'
                    >
                        update guide
                    </a>{' '}
                    to upgrade.
                </>
            )}
        </Alert>
    );
}
