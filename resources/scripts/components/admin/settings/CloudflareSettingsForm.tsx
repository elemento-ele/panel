import { useEffect, useState } from 'react';
import { Globe, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
    cloudflareSettingsBody,
    useCloudflareSettings,
    useTestCloudflareSettings,
    useUpdateCloudflareSettings,
} from '@/api/admin/settings/queries';
import Spinner from '@/components/elements/Spinner';
import { darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';

const inputClass =
    'mt-1.5 w-full rounded-lg border border-input-border bg-input px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary/70';

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
    return (
        <label className='block'>
            <span className='text-sm font-semibold text-foreground'>{label}</span>
            {children}
            {hint && <span className='mt-1 block text-xs text-muted-foreground'>{hint}</span>}
        </label>
    );
}

/**
 * Admin → Settings → Subdomains. The Cloudflare token is write-only:
 * saved encrypted on the server, never shown again (not even masked
 * characters), blank keeps the stored one.
 */
function WarningsList({ warnings }: { warnings: string[] }) {
    if (warnings.length === 0) {
        return null;
    }

    return (
        <ul className='mt-5 space-y-2'>
            {warnings.map((warning) => (
                <li key={warning} className='flex gap-2 text-sm text-muted-foreground'>
                    <TriangleAlert className='mt-0.5 size-4 shrink-0 text-primary' aria-hidden />
                    <span>{warning}</span>
                </li>
            ))}
        </ul>
    );
}

function StatusBadge({ configured }: { configured: boolean }) {
    return (
        <span
            className={cn(
                'rounded-md border px-2.5 py-1 text-xs font-semibold',
                configured
                    ? 'border-success/40 bg-success/10 text-success'
                    : 'border-border bg-popover text-muted-foreground'
            )}
        >
            {configured ? 'Enabled and configured' : 'Not enabled'}
        </span>
    );
}

function EnableToggle({
    enabled,
    fromEnvironment,
    onChange,
}: {
    enabled: boolean;
    fromEnvironment: boolean;
    onChange: (enabled: boolean) => void;
}) {
    return (
        <div className='mt-5 flex items-center gap-2.5'>
            <button
                type='button'
                role='switch'
                aria-checked={enabled}
                aria-label='Enable subdomains'
                onClick={() => onChange(!enabled)}
                className={cn(
                    'relative h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-150',
                    enabled ? 'border-primary/60 bg-primary' : 'border-input-border bg-input'
                )}
            >
                <span
                    className={cn(
                        'absolute top-1/2 size-4.5 -translate-y-1/2 rounded-full bg-foreground transition-[left] duration-150',
                        enabled ? 'left-[calc(100%-1.375rem)]' : 'left-0.5'
                    )}
                />
            </button>
            <span className='text-sm text-foreground'>Enable subdomains</span>
            {fromEnvironment && (
                <span className='text-xs text-muted-foreground'>
                    (currently using panel environment values — saving here takes over)
                </span>
            )}
        </div>
    );
}

function useCloudflareForm() {
    const settings = useCloudflareSettings();
    const update = useUpdateCloudflareSettings();
    const test = useTestCloudflareSettings();
    const [enabled, setEnabled] = useState(false);
    const [apiToken, setApiToken] = useState('');
    const [zoneId, setZoneId] = useState('');
    const [zoneName, setZoneName] = useState('');
    const [gameTarget, setGameTarget] = useState('');
    const [loaded, setLoaded] = useState(false);
    const [testWarnings, setTestWarnings] = useState<string[] | null>(null);

    useEffect(() => {
        if (!loaded && settings.data) {
            setEnabled(settings.data.enabled);
            setZoneId(settings.data.zoneId ?? '');
            setZoneName(settings.data.zoneName ?? '');
            setGameTarget(settings.data.gameTarget ?? '');
            setLoaded(true);
        }
    }, [loaded, settings.data]);

    const save = () => {
        update.mutate(
            {
                body: cloudflareSettingsBody({ enabled, apiToken, zoneId, zoneName, gameTarget }),
            },
            {
                onSuccess: () => {
                    setApiToken('');
                    setTestWarnings(null);
                },
            }
        );
    };

    const runTest = () => {
        test.mutate(
            {},
            {
                onSuccess: (result) => {
                    setTestWarnings((result.warnings ?? []) as string[]);
                    toast.success(
                        result.zone_name
                            ? `Cloudflare OK — zone ${result.zone_name} (${result.zone_status ?? 'unknown'})`
                            : 'Cloudflare connection OK'
                    );
                },
            }
        );
    };

    const warnings = testWarnings ?? settings.data?.warnings ?? [];

    return {
        settings,
        update,
        test,
        enabled,
        setEnabled,
        apiToken,
        setApiToken,
        zoneId,
        setZoneId,
        zoneName,
        setZoneName,
        gameTarget,
        setGameTarget,
        save,
        runTest,
        warnings,
    };
}

export default function CloudflareSettingsForm() {
    const {
        settings,
        update,
        test,
        enabled,
        setEnabled,
        apiToken,
        setApiToken,
        zoneId,
        setZoneId,
        zoneName,
        setZoneName,
        gameTarget,
        setGameTarget,
        save,
        runTest,
        warnings,
    } = useCloudflareForm();

    if (settings.isLoading) {
        return (
            <div className='py-10'>
                <Spinner centered size='large' />
            </div>
        );
    }

    return (
        <section className={`${glassCard} p-5`}>
            <div className='flex flex-wrap items-start justify-between gap-3'>
                <div className='flex items-center gap-3'>
                    <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'>
                        <Globe className='size-5' aria-hidden />
                    </span>
                    <div>
                        <h2 className='text-base font-semibold text-foreground'>Subdomains (Cloudflare DNS)</h2>
                        <p className='text-sm text-muted-foreground'>
                            Let server owners create real subdomains like play.yourdomain.com.
                        </p>
                    </div>
                </div>
                <StatusBadge configured={settings.data?.configured ?? false} />
            </div>

            <EnableToggle
                enabled={enabled}
                fromEnvironment={settings.data?.source === 'environment'}
                onChange={setEnabled}
            />
            <div className='mt-5 grid gap-5 md:grid-cols-2'>
                <Field
                    label='Cloudflare API token'
                    hint={
                        settings.data?.tokenConfigured
                            ? 'A token is saved (encrypted, never shown). Leave blank to keep it, or paste a new one to replace it.'
                            : 'Create a token in Cloudflare with Zone → DNS → Edit for your zone. It is stored encrypted and never shown again.'
                    }
                >
                    <input
                        type='password'
                        autoComplete='off'
                        value={apiToken}
                        onChange={(event) => setApiToken(event.target.value)}
                        placeholder={settings.data?.tokenConfigured ? '•••••••• (saved)' : 'Paste token here'}
                        aria-label='Cloudflare API token'
                        className={inputClass}
                    />
                </Field>
                <Field label='Zone ID' hint='Cloudflare dashboard → your domain → Overview → Zone ID.'>
                    <input
                        value={zoneId}
                        onChange={(event) => setZoneId(event.target.value)}
                        placeholder='023e105f4ecef8ad9ca31a8372d0c353'
                        aria-label='Cloudflare zone ID'
                        className={cn(inputClass, 'font-mono')}
                    />
                </Field>
                <Field label='Zone name' hint='Subdomains are created under this domain.'>
                    <input
                        value={zoneName}
                        onChange={(event) => setZoneName(event.target.value)}
                        placeholder='example.com'
                        aria-label='Zone name'
                        className={inputClass}
                    />
                </Field>
                <Field
                    label='Game target (optional)'
                    hint='DNS-only hostname or public IP of the game server. Subdomains point here instead of each allocation. Never a proxied or tunnel hostname.'
                >
                    <input
                        value={gameTarget}
                        onChange={(event) => setGameTarget(event.target.value)}
                        placeholder='node.example.com'
                        aria-label='Game target hostname or IP'
                        className={inputClass}
                    />
                </Field>
            </div>

            <WarningsList warnings={warnings} />
            <div className='mt-6 flex flex-wrap gap-2'>
                <button type='button' className={orangeButton} disabled={update.isPending} onClick={save}>
                    {update.isPending ? 'Saving…' : 'Save settings'}
                </button>
                <button type='button' className={darkButton} disabled={test.isPending} onClick={runTest}>
                    {test.isPending ? 'Testing…' : 'Test connection'}
                </button>
                {settings.data?.tokenConfigured && (
                    <button
                        type='button'
                        className={darkButton}
                        disabled={update.isPending}
                        onClick={() =>
                            update.mutate({
                                body: cloudflareSettingsBody({
                                    enabled,
                                    apiToken: '',
                                    clearToken: true,
                                    zoneId,
                                    zoneName,
                                    gameTarget,
                                }),
                            })
                        }
                    >
                        Remove saved token
                    </button>
                )}
            </div>
            <p className='mt-3 text-xs text-muted-foreground'>
                Save first, then Test connection checks the saved token against Cloudflare and warns if the game target
                is proxied.
            </p>
        </section>
    );
}
