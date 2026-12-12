import { Download, FileArchive } from 'lucide-react';
import Button from '@/components/elements/Button';
import { bytesToString } from '@/lib/formatters';

export interface FileInfoPanelProps {
    name: string;
    path: string;
    /** Why the editor did not open, in plain words. */
    message: string;
    size?: number | null;
    mimetype?: string | null;
    modifiedAt?: string | null;
    downloading?: boolean;
    onDownload: () => void;
    onBack: () => void;
}

const Row = ({ label, value }: { label: string; value: string }) => (
    <div className='flex items-baseline justify-between gap-6 py-2'>
        <dt className='text-xs text-muted-foreground'>{label}</dt>
        <dd className='min-w-0 truncate text-right text-sm text-foreground' title={value}>
            {value}
        </dd>
    </div>
);

/**
 * What opening a binary or oversized file shows instead of the editor: the file's
 * info and a download, never the backend's "too large to view" error page.
 */
export default function FileInfoPanel({
    name,
    path,
    message,
    size,
    mimetype,
    modifiedAt,
    downloading,
    onDownload,
    onBack,
}: FileInfoPanelProps) {
    return (
        <div className='mx-auto w-full max-w-xl rounded-md border border-border bg-card p-6'>
            <div className='flex items-start gap-4'>
                <div className='flex h-10 w-10 flex-none items-center justify-center rounded-sm border border-border text-primary'>
                    <FileArchive size={20} aria-hidden />
                </div>
                <div className='min-w-0'>
                    <h2 className='truncate text-base font-semibold text-foreground' title={name}>
                        {name}
                    </h2>
                    <p className='mt-1 text-sm text-muted-foreground'>{message}</p>
                </div>
            </div>

            <dl className='mt-5 divide-y divide-border border-y border-border'>
                <Row label='Path' value={path} />
                {size !== undefined && size !== null && <Row label='Size' value={bytesToString(size)} />}
                {mimetype && <Row label='Type' value={mimetype} />}
                {modifiedAt && <Row label='Modified' value={new Date(modifiedAt).toLocaleString()} />}
            </dl>

            <div className='mt-5 flex items-center justify-end gap-3'>
                <Button isSecondary onClick={onBack}>
                    Go back
                </Button>
                <Button isLoading={downloading} onClick={onDownload}>
                    <Download size={14} aria-hidden className='mr-2' />
                    Download
                </Button>
            </div>
        </div>
    );
}
