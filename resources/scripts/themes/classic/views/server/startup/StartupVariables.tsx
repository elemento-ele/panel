import { useState } from 'react';
import { CodeXml, Info, Variable } from 'lucide-react';
import {
    Badge,
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
    Icon,
    Input,
    InputSpinner,
    Select,
    Switch,
    useDebouncedCallback,
} from '@/sdk';
import type { StartupVariable, StartupVariablesModel, ViewProps } from '@/sdk/theme';
import { glassPanel, InfoStrip } from '../../shared/Hostimet';
import { usePending } from '../usePending';

function VariableControl({ model, variable }: { model: StartupVariablesModel; variable: StartupVariable }) {
    const [draft, setDraft] = useState<string | null>(null);
    const [saving, track] = usePending();
    const value = draft ?? variable.value;
    const editable = model.canEdit && variable.editable;
    const { control } = variable;
    // The update of the edit's own model, so an edit flushed after the server changes saves to its server.
    const save = useDebouncedCallback((update: StartupVariablesModel['update'], next: string) => {
        const saved = update(variable.key, next);

        track(saved);
        // A newer draft keeps showing until it has saved too.
        void saved.then(
            () => setDraft((current) => (current === next ? null : current)),
            () => {}
        );
    }, 500);
    const change = (next: string) => {
        setDraft(next);
        save(model.update, next);
    };

    return (
        <InputSpinner visible={saving}>
            {control.kind === 'switch' && (
                <Switch
                    disabled={!editable}
                    checked={value === control.on}
                    onChange={() => editable && change(value === control.on ? control.off : control.on)}
                />
            )}
            {control.kind === 'select' && (
                <Select
                    value={value}
                    onChange={(selected) => change(String(selected))}
                    disabled={!editable}
                    options={control.options.map((option) => ({ value: option, label: option }))}
                />
            )}
            {control.kind === 'text' && (
                <Input
                    onChange={(event) => editable && change(event.currentTarget.value)}
                    onBlur={save.flush}
                    readOnly={!editable}
                    name={variable.key}
                    value={value}
                    placeholder={variable.defaultValue}
                    className='rounded-xl border-border bg-popover/60 px-3.5 py-2.5 hover:border-primary/40 focus:border-primary/60'
                />
            )}
        </InputSpinner>
    );
}

function VariableBox({ model, variable }: { model: StartupVariablesModel; variable: StartupVariable }) {
    return (
        <section className={`${glassPanel} p-5`}>
            <h3 className='flex flex-wrap items-center gap-2 text-sm font-bold tracking-wide text-primary uppercase'>
                {variable.name}
                {!variable.editable && (
                    <Badge variant='soft' className='rounded-full normal-case'>
                        Read Only
                    </Badge>
                )}
            </h3>
            <div className='mt-3'>
                <VariableControl model={model} variable={variable} />
            </div>
            {variable.description && <p className='mt-2 text-sm text-muted-foreground'>{variable.description}</p>}
        </section>
    );
}

export default function StartupVariables({ model, className }: ViewProps<'server.startup.variables'>) {
    return (
        <div className={className}>
            <div className='mt-8 mb-4 flex items-center gap-3'>
                <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-lg [&_svg]:size-5'>
                    <Icon icon={CodeXml} aria-hidden />
                </span>
                <h2 className='text-xl font-semibold text-foreground'>Variables</h2>
            </div>
            {model.variables.length === 0 ? (
                <Empty size='compact' className='border'>
                    <EmptyHeader>
                        <EmptyMedia variant='icon'>
                            <Variable />
                        </EmptyMedia>
                        <EmptyTitle>No variables</EmptyTitle>
                        <EmptyDescription>
                            This server doesn&apos;t have any startup variables to configure.
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <>
                    <div className='grid gap-5 md:grid-cols-2'>
                        {model.variables.map((variable) => (
                            <VariableBox key={variable.key} model={model} variable={variable} />
                        ))}
                    </div>
                    {model.canEdit && (
                        <InfoStrip>
                            <Icon icon={Info} aria-hidden className='size-5 shrink-0 text-primary' />
                            <span className='text-foreground/90'>Changes save automatically as you edit them.</span>
                        </InfoStrip>
                    )}
                </>
            )}
        </div>
    );
}
