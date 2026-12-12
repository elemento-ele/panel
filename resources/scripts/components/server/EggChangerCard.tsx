import { useContext, useMemo, useState } from 'react';
import { Egg as EggIcon, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
    useChangeServerEgg,
    useEggChangePreview,
    useSwitchableEggs,
    type EggChangePreview,
    type EggVariableMapping,
    type SwitchableEgg,
} from '@/api/server/egg/queries';
import { useCurrentServerUuid } from '@/api/server/queries';
import Spinner from '@/components/elements/Spinner';
import { HostimetServerStateContext, darkButton, glassCard, orangeButton } from '@/components/elements/Hostimet';
import { ConfirmDialog } from '@/components/server/minecraft/MinecraftShell';
import { cn } from '@/lib/cn';

/**
 * Egg changer (Settings): real egg list from the panel, backend-computed
 * variable mapping preview (kept / defaulted / reset / dropped), Docker
 * image choice, optional backup-first and auto-stop, confirm dialog.
 * Requires the startup.update permission; without it the card says so.
 */

function MappingList({ title, rows, tone }: { title: string; rows: EggVariableMapping[]; tone?: 'warn' }) {
    if (rows.length === 0) {
        return null;
    }

    return (
        <div className='mt-3'>
            <p
                className={cn(
                    'text-xs font-semibold uppercase tracking-wide',
                    tone === 'warn' ? 'text-primary' : 'text-muted-foreground'
                )}
            >
                {title} ({rows.length})
            </p>
            <ul className='mt-1 space-y-0.5 text-sm text-muted-foreground'>
                {rows.map((row) => (
                    <li key={row.envVariable} className='break-words'>
                        <span className='font-mono text-xs text-foreground'>{row.envVariable}</span>
                        {row.value !== null && row.value !== '' && <span> = {row.value}</span>}
                        {row.oldValue && <span> (was {row.oldValue})</span>}
                    </li>
                ))}
            </ul>
        </div>
    );
}

function PreviewPanel({ preview }: { preview: EggChangePreview }) {
    return (
        <div className='mt-4 rounded-lg border border-border bg-popover p-4'>
            <p className='text-sm font-semibold text-foreground'>Switching to {preview.egg.name}</p>
            {preview.egg.startup && (
                <p className='mt-1 break-all font-mono text-xs text-muted-foreground'>{preview.egg.startup}</p>
            )}
            <MappingList title='Variables kept' rows={preview.kept} />
            <MappingList title='New variables (default value)' rows={preview.defaults} />
            <MappingList title='Reset to default (value breaks new rules)' rows={preview.reset} tone='warn' />
            <MappingList title='Removed (not on new egg)' rows={preview.dropped} tone='warn' />
            {preview.warnings.map((warning) => (
                <p key={warning} className='mt-3 flex gap-2 text-sm text-muted-foreground'>
                    <TriangleAlert className='mt-0.5 size-4 shrink-0 text-primary' aria-hidden />
                    {warning}
                </p>
            ))}
        </div>
    );
}

function EggOption({ egg, selected, onSelect }: { egg: SwitchableEgg; selected: boolean; onSelect: () => void }) {
    return (
        <button
            type='button'
            disabled={egg.current}
            onClick={onSelect}
            aria-pressed={selected}
            className={cn(
                'w-full rounded-lg border px-3 py-2.5 text-left transition-colors duration-150',
                selected ? 'border-primary bg-primary/10' : 'border-border bg-popover hover:border-primary/50',
                egg.current && 'cursor-default opacity-70'
            )}
        >
            <span className='flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground'>
                {egg.name}
                {egg.current && <span className='text-xs font-medium text-primary'>Current egg</span>}
                {egg.tags.map((tag) => (
                    <span
                        key={tag}
                        className='rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-muted-foreground'
                    >
                        {tag}
                    </span>
                ))}
            </span>
            {egg.description && <span className='mt-0.5 block text-sm text-muted-foreground'>{egg.description}</span>}
            {egg.dockerImages.length > 0 && (
                <span className='mt-1 block break-all font-mono text-xs text-muted-foreground'>
                    {egg.dockerImages.join(', ')}
                </span>
            )}
            {egg.startup && (
                <span className='mt-0.5 block break-all font-mono text-xs text-muted-foreground'>{egg.startup}</span>
            )}
        </button>
    );
}

interface SelectedEggPanelProps {
    selected: SwitchableEgg;
    preview: EggChangePreview | undefined;
    previewLoading: boolean;
    chosenImage: string | null;
    onImage: (image: string) => void;
    backupFirst: boolean;
    onBackupFirst: (value: boolean) => void;
    online: boolean;
    state: string | null;
    autoStop: boolean;
    onAutoStop: (value: boolean) => void;
    busy: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}

function SelectedEggPanel(props: SelectedEggPanelProps) {
    const { selected, preview, online, autoStop } = props;

    return (
        <>
            {props.previewLoading && (
                <div className='py-6'>
                    <Spinner centered />
                </div>
            )}
            {preview && <PreviewPanel preview={preview} />}
            {selected.dockerImages.length > 1 && (
                <label className='mt-4 block text-sm text-muted-foreground'>
                    Docker image
                    <select
                        value={props.chosenImage ?? ''}
                        onChange={(event) => props.onImage(event.target.value)}
                        className='mt-1 block w-full rounded-lg border border-border bg-popover px-3 py-2 font-mono text-sm text-foreground'
                    >
                        {selected.dockerImages.map((option) => (
                            <option key={option} value={option}>
                                {option}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            <div className='mt-4 space-y-2 text-sm text-muted-foreground'>
                <label className='flex items-start gap-2'>
                    <input
                        type='checkbox'
                        checked={props.backupFirst}
                        onChange={(event) => props.onBackupFirst(event.target.checked)}
                        className='mt-0.5'
                    />
                    Create a backup before switching (uses one backup slot)
                </label>
                {online && (
                    <label className='flex items-start gap-2'>
                        <input
                            type='checkbox'
                            checked={autoStop}
                            onChange={(event) => props.onAutoStop(event.target.checked)}
                            className='mt-0.5'
                        />
                        Server is {props.state}: stop it automatically first (it will not be restarted)
                    </label>
                )}
                {online && !autoStop && (
                    <p className='flex gap-2'>
                        <TriangleAlert className='mt-0.5 size-4 shrink-0 text-primary' aria-hidden />
                        Stop the server first, or enable auto-stop above.
                    </p>
                )}
                <div className='flex flex-wrap gap-2 pt-1'>
                    <button
                        type='button'
                        disabled={props.busy || (online && !autoStop)}
                        onClick={props.onConfirm}
                        className={orangeButton}
                    >
                        Change egg to {selected.name}
                    </button>
                    <button type='button' onClick={props.onCancel} className={darkButton}>
                        Cancel
                    </button>
                </div>
            </div>
        </>
    );
}

function confirmMessage(preview: EggChangePreview | undefined, backupFirst: boolean): string {
    return [
        'The startup command and Docker image reset to the new egg defaults.',
        preview && preview.dropped.length > 0
            ? `${preview.dropped.length} variable(s) will be removed: ${preview.dropped.map((row) => row.envVariable).join(', ')}.`
            : null,
        'Server files are not deleted or converted; if the new egg expects different files the server may not start until they match.',
        backupFirst ? 'A backup will be started first.' : 'No backup will be created.',
        'The server will be left offline.',
    ]
        .filter(Boolean)
        .join(' ');
}

export default function EggChangerCard() {
    const uuid = useCurrentServerUuid() ?? '';
    const state = useContext(HostimetServerStateContext);
    const eggs = useSwitchableEggs(uuid);
    const change = useChangeServerEgg(uuid);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [image, setImage] = useState<string | null>(null);
    const [backupFirst, setBackupFirst] = useState(true);
    const [autoStop, setAutoStop] = useState(false);
    const [confirming, setConfirming] = useState(false);

    const online = state === 'running' || state === 'starting' || state === 'stopping';
    const preview = useEggChangePreview(uuid, selectedId);
    const selected = useMemo(
        () => eggs.data?.eggs.find((egg) => egg.id === selectedId) ?? null,
        [eggs.data, selectedId]
    );
    const chosenImage = image ?? selected?.dockerImages[0] ?? null;

    const apply = () => {
        if (selectedId === null) {
            return;
        }

        change.mutate(
            { eggId: selectedId, dockerImage: chosenImage, backupFirst, autoStop },
            {
                onSuccess: (result) => {
                    setConfirming(false);
                    setSelectedId(null);
                    toast.success(`Egg changed to ${result.egg.name}. ${result.note}`);
                    if (result.backupId) {
                        toast.info('A backup was started before the change; check the Backups page for it.');
                    }

                    for (const warning of result.warnings) {
                        toast.warning(warning);
                    }
                },
            }
        );
    };

    return (
        <section className={`${glassCard} p-5 lg:col-span-2`}>
            <div className='flex items-center gap-3'>
                <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary'>
                    <EggIcon className='size-5' aria-hidden />
                </span>
                <div>
                    <h2 className='text-base font-semibold text-foreground'>Change Egg</h2>
                    <p className='text-sm text-muted-foreground'>
                        Switch this server to another egg. Startup and Docker image reset to the new egg defaults;
                        matching variables are kept. The server is left offline afterwards.
                    </p>
                </div>
            </div>

            {eggs.isLoading && (
                <div className='py-8'>
                    <Spinner centered />
                </div>
            )}
            {eggs.isError && (
                <p className='mt-4 text-sm text-muted-foreground'>
                    Egg changing needs the startup update permission on this server.
                </p>
            )}
            {eggs.data && (
                <>
                    <div className='mt-4 grid grid-cols-1 gap-2 md:grid-cols-2'>
                        {eggs.data.eggs.map((egg) => (
                            <EggOption
                                key={egg.id}
                                egg={egg}
                                selected={egg.id === selectedId}
                                onSelect={() => {
                                    setSelectedId(egg.id);
                                    setImage(null);
                                }}
                            />
                        ))}
                    </div>
                    {selected && (
                        <SelectedEggPanel
                            selected={selected}
                            preview={preview.data}
                            previewLoading={preview.isLoading}
                            chosenImage={chosenImage}
                            onImage={setImage}
                            backupFirst={backupFirst}
                            onBackupFirst={setBackupFirst}
                            online={online}
                            state={state}
                            autoStop={autoStop}
                            onAutoStop={setAutoStop}
                            busy={change.isPending}
                            onConfirm={() => setConfirming(true)}
                            onCancel={() => setSelectedId(null)}
                        />
                    )}
                </>
            )}

            {confirming && selected && (
                <ConfirmDialog
                    title={`Change egg to ${selected.name}?`}
                    message={confirmMessage(preview.data, backupFirst)}
                    confirmLabel={`Change to ${selected.name}`}
                    busy={change.isPending}
                    busyLabel='Changing egg…'
                    onConfirm={apply}
                    onCancel={() => setConfirming(false)}
                />
            )}
        </section>
    );
}
