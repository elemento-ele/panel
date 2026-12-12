import { useState } from 'react';
import { Play, RotateCw, Square, X } from 'lucide-react';
import { toast } from 'sonner';
import { useBulkServerPower, type BulkPowerResult, type BulkPowerSignal } from '@/api/admin/health/queries';
import { ConfirmDialog } from '@/components/server/minecraft/MinecraftShell';
import { darkButton, glassCard } from '@/components/elements/Hostimet';
import { cn } from '@/lib/cn';

/**
 * Bulk power actions for the admin servers list: start/stop/restart the
 * checked servers through the real bulk-power endpoint, with a confirm
 * dialog and a per-server result summary (failures are shown, not hidden).
 */

const actions: { signal: BulkPowerSignal; label: string; icon: typeof Play }[] = [
    { signal: 'start', label: 'Start', icon: Play },
    { signal: 'stop', label: 'Stop', icon: Square },
    { signal: 'restart', label: 'Restart', icon: RotateCw },
];

export default function BulkPowerBar({ selectedIds, onClear }: { selectedIds: number[]; onClear: () => void }) {
    const bulk = useBulkServerPower();
    const [pending, setPending] = useState<BulkPowerSignal | null>(null);
    const [results, setResults] = useState<BulkPowerResult[] | null>(null);

    if (selectedIds.length === 0 && results === null) {
        return null;
    }

    const apply = (signal: BulkPowerSignal) => {
        bulk.mutate(
            { serverIds: selectedIds, signal },
            {
                onSuccess: (rows) => {
                    setPending(null);
                    setResults(rows);
                    const ok = rows.filter((row) => row.ok).length;

                    if (ok === rows.length) {
                        toast.success(`${signal} sent to ${ok} server(s).`);
                    } else {
                        toast.warning(`${signal} sent to ${ok} of ${rows.length} server(s). See the results below.`);
                    }
                },
            }
        );
    };

    return (
        <div className={cn(glassCard, 'mb-3 p-3')}>
            {selectedIds.length > 0 && (
                <div className='flex flex-wrap items-center gap-2'>
                    <p className='text-sm font-semibold text-foreground'>{selectedIds.length} server(s) selected</p>
                    <div className='ml-auto flex flex-wrap gap-2'>
                        {actions.map(({ signal, label, icon: Icon }) => (
                            <button
                                key={signal}
                                type='button'
                                disabled={bulk.isPending}
                                onClick={() => setPending(signal)}
                                className={darkButton}
                            >
                                <Icon className='size-4' aria-hidden />
                                {label}
                            </button>
                        ))}
                        <button type='button' onClick={onClear} className={darkButton} aria-label='Clear selection'>
                            <X className='size-4' aria-hidden />
                            Clear
                        </button>
                    </div>
                </div>
            )}
            {results !== null && (
                <div className='mt-2'>
                    <div className='flex items-center gap-2'>
                        <p className='flex-1 text-sm font-semibold text-foreground'>Bulk action results</p>
                        <button
                            type='button'
                            onClick={() => setResults(null)}
                            className='text-sm text-muted-foreground hover:text-foreground'
                        >
                            Dismiss
                        </button>
                    </div>
                    <ul className='mt-1 space-y-0.5 text-sm text-muted-foreground'>
                        {results.map((row) => (
                            <li key={row.serverId} className='break-words'>
                                <span className={row.ok ? 'text-success' : 'text-destructive'}>
                                    {row.ok ? 'OK' : 'Failed'}
                                </span>{' '}
                                {row.name ?? `Server ${row.serverId}`}
                                {row.error && <span> — {row.error}</span>}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {pending !== null && (
                <ConfirmDialog
                    title={`${pending[0].toUpperCase()}${pending.slice(1)} ${selectedIds.length} server(s)?`}
                    message={`This sends a ${pending} signal to every selected server through Wings. Each server is reported individually, including failures.`}
                    confirmLabel={`${pending[0].toUpperCase()}${pending.slice(1)} selected`}
                    busy={bulk.isPending}
                    busyLabel='Sending…'
                    onConfirm={() => apply(pending)}
                    onCancel={() => setPending(null)}
                />
            )}
        </div>
    );
}
