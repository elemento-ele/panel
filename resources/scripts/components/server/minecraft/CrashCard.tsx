import { useEffect, useState } from 'react';
import { Download, HeartPulse } from 'lucide-react';
import { toast } from 'sonner';
import {
    useCrash,
    useCrashReport,
    useSetCrashSettings,
    type CrashReportFile,
    type CrashSettings,
} from '@/api/server/minecraft/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';

const formatBytes = (bytes: number | null): string => {
    if (bytes === null) {
        return '';
    }

    if (bytes < 1024) {
        return `${bytes} B`;
    }

    return `${(bytes / 1024).toFixed(1)} KiB`;
};

/**
 * Crash auto-restart settings + real crash reports. The watcher polls
 * Wings every minute; intentional stops from the panel, schedules and
 * installs are flagged and never restarted.
 */

function CrashReports({
    reports,
    latestLog,
    viewing,
    reportContent,
    reportLoading,
    onView,
    onDownload,
}: {
    reports: CrashReportFile[];
    latestLog: string | null;
    viewing: string | null;
    reportContent: string | undefined;
    reportLoading: boolean;
    onView: (name: string | null) => void;
    onDownload: (name: string) => void;
}) {
    const [showLog, setShowLog] = useState(false);

    return (
        <>
            <div className='mt-5 border-t border-border pt-4'>
                <p className='text-sm font-semibold text-foreground'>Crash reports</p>
                {reports.length === 0 ? (
                    <p className='mt-2 text-sm text-muted-foreground'>
                        No crash reports in crash-reports/ — good news. Vanilla writes one there when the server
                        crashes.
                    </p>
                ) : (
                    <ul className='mt-2 divide-y divide-border'>
                        {reports.map((file) => (
                            <li key={file.name} className='flex flex-wrap items-center gap-3 py-2.5'>
                                <span className='min-w-0 flex-1'>
                                    <span className='block truncate font-mono text-xs text-foreground'>
                                        {file.name}
                                    </span>
                                    <span className='block text-xs text-muted-foreground'>
                                        {[file.modifiedAt, formatBytes(file.size)].filter(Boolean).join(' · ')}
                                    </span>
                                </span>
                                <button
                                    type='button'
                                    className={darkButton}
                                    onClick={() => onView(viewing === file.name ? null : file.name)}
                                >
                                    {viewing === file.name ? 'Hide' : 'View'}
                                </button>
                                <button
                                    type='button'
                                    className={darkButton}
                                    disabled={reportLoading && viewing === file.name}
                                    onClick={() => onDownload(file.name)}
                                >
                                    <Download className='size-3.5' aria-hidden /> Download
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
                {viewing && reportLoading && (
                    <div className='py-6'>
                        <Spinner centered />
                    </div>
                )}
                {viewing && reportContent && (
                    <pre className='mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-popover p-4 font-mono text-xs leading-relaxed text-foreground'>
                        {reportContent}
                    </pre>
                )}
            </div>

            <div className='mt-5 border-t border-border pt-4'>
                <div className='flex flex-wrap items-center justify-between gap-3'>
                    <p className='text-sm font-semibold text-foreground'>Latest log (last 120 lines)</p>
                    <button type='button' className={darkButton} onClick={() => setShowLog(!showLog)}>
                        {showLog ? 'Hide log' : 'Show log'}
                    </button>
                </div>
                {showLog &&
                    (latestLog ? (
                        <pre className='mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-popover p-4 font-mono text-xs leading-relaxed text-foreground'>
                            {latestLog}
                        </pre>
                    ) : (
                        <p className='mt-2 text-sm text-muted-foreground'>
                            No logs/latest.log yet. Start the server once to create it.
                        </p>
                    ))}
            </div>
        </>
    );
}

function CrashSettingsForm({
    settings,
    enabled,
    maxRestarts,
    backoff,
    dirty,
    saving,
    onEnabled,
    onMaxRestarts,
    onBackoff,
    onSave,
}: {
    settings: CrashSettings;
    enabled: boolean;
    maxRestarts: string;
    backoff: string;
    dirty: boolean;
    saving: boolean;
    onEnabled: (value: boolean) => void;
    onMaxRestarts: (value: string) => void;
    onBackoff: (value: string) => void;
    onSave: () => void;
}) {
    return (
        <>
            <div className='mt-4 flex flex-wrap items-end gap-4'>
                <label className='flex items-center gap-2 text-sm font-semibold text-foreground'>
                    <input
                        type='checkbox'
                        checked={enabled}
                        onChange={(event) => onEnabled(event.target.checked)}
                        className='size-4 accent-primary'
                    />
                    Auto-restart on crash
                </label>
                <label className='block text-sm font-semibold text-foreground'>
                    Max restarts / hour
                    <input
                        type='number'
                        min={1}
                        max={20}
                        value={maxRestarts}
                        onChange={(event) => onMaxRestarts(event.target.value)}
                        className='mt-1.5 w-32 rounded-lg border border-input-border bg-input px-3 py-2 text-sm font-normal text-foreground outline-none focus:border-primary/70'
                    />
                </label>
                <label className='block text-sm font-semibold text-foreground'>
                    First delay (seconds)
                    <input
                        type='number'
                        min={0}
                        max={3600}
                        value={backoff}
                        onChange={(event) => onBackoff(event.target.value)}
                        className='mt-1.5 w-32 rounded-lg border border-input-border bg-input px-3 py-2 text-sm font-normal text-foreground outline-none focus:border-primary/70'
                    />
                </label>
                <button type='button' className={orangeButton} disabled={!dirty || saving} onClick={onSave}>
                    {saving ? 'Saving…' : 'Save'}
                </button>
            </div>
            <p className='mt-3 text-sm text-muted-foreground'>
                Checked every minute. Delay doubles each attempt. Stops from the panel, schedules, installs and typing{' '}
                <span className='font-mono'>stop</span> in the console are never restarted.
                {settings.lastCrashAt
                    ? ` Last crash: ${new Date(settings.lastCrashAt).toLocaleString()} (${settings.restartCount} restart(s) this hour).`
                    : ' No crash recorded yet.'}
                {settings.pendingRestartAt
                    ? ` Restart scheduled for ${new Date(settings.pendingRestartAt).toLocaleTimeString()}.`
                    : ''}
            </p>
        </>
    );
}

export default function CrashCard() {
    const uuid = useCurrentServerUuid() ?? '';
    const crash = useCrash(uuid);
    const save = useSetCrashSettings(uuid);
    const [enabled, setEnabled] = useState<boolean | null>(null);
    const [maxRestarts, setMaxRestarts] = useState('');
    const [backoff, setBackoff] = useState('');
    const [viewing, setViewing] = useState<string | null>(null);
    const report = useCrashReport(uuid, viewing);
    const settings = crash.data?.settings;

    useEffect(() => {
        if (settings && enabled === null) {
            setEnabled(settings.enabled);
            setMaxRestarts(String(settings.maxRestartsPerHour));
            setBackoff(String(settings.backoffSeconds));
        }
    }, [settings, enabled]);

    const dirty =
        settings !== undefined &&
        enabled !== null &&
        (enabled !== settings.enabled ||
            Number(maxRestarts) !== settings.maxRestartsPerHour ||
            Number(backoff) !== settings.backoffSeconds);

    const download = (name: string, content: string) => {
        const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
        const link = document.createElement('a');

        link.href = url;
        link.download = name;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <section className={cn(glassCard, 'p-5 lg:col-span-2')}>
            <div className='flex items-center gap-3'>
                <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'>
                    <HeartPulse className='size-5' aria-hidden />
                </span>
                <div>
                    <h2 className='text-base font-semibold text-foreground'>Crash auto-restart & reports</h2>
                    <p className='text-sm text-muted-foreground'>
                        If the server crashes, restart it automatically — with a limit so a broken server does not loop
                        forever.
                    </p>
                </div>
            </div>

            {crash.isLoading && (
                <div className='py-8'>
                    <Spinner centered />
                </div>
            )}
            {!crash.isLoading && crash.isError && (
                <p className='mt-4 text-sm text-muted-foreground'>
                    Could not load crash settings. You may not have file.read permission on this server.
                </p>
            )}

            {crash.data && settings && (
                <>
                    <CrashSettingsForm
                        settings={settings}
                        enabled={enabled ?? false}
                        maxRestarts={maxRestarts}
                        backoff={backoff}
                        dirty={dirty}
                        saving={save.isPending}
                        onEnabled={setEnabled}
                        onMaxRestarts={setMaxRestarts}
                        onBackoff={setBackoff}
                        onSave={() =>
                            save.mutate(
                                {
                                    enabled: enabled ?? false,
                                    max_restarts_per_hour: Number(maxRestarts),
                                    backoff_seconds: Number(backoff),
                                },
                                { onSuccess: () => toast.success('Crash auto-restart settings saved.') }
                            )
                        }
                    />
                    <CrashReports
                        reports={crash.data.reports}
                        latestLog={crash.data.latestLog}
                        viewing={viewing}
                        reportContent={report.data?.content}
                        reportLoading={report.isLoading || report.isFetching}
                        onView={setViewing}
                        onDownload={(name) => {
                            setViewing(name);
                            if (report.data?.name === name) {
                                download(name, report.data.content);
                            } else {
                                toast.info('Loading the report — tap Download again when it shows.');
                            }
                        }}
                    />
                </>
            )}
        </section>
    );
}
