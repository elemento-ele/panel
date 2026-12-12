import { ClipboardList } from 'lucide-react';
import { Button, Dialog, type ActivityProperties } from '@/sdk';

export default function ActivityMetadataButton({ meta }: { meta: ActivityProperties }) {
    return (
        <Dialog.Trigger
            trigger={({ onClick }) => (
                <button
                    type='button'
                    aria-label='View additional event metadata'
                    className='rounded-lg p-2 text-muted-foreground transition-colors duration-150 hover:bg-primary/10 hover:text-primary'
                    onClick={onClick}
                >
                    <ClipboardList className='h-5 w-5' />
                </button>
            )}
        >
            {({ open, onClose }) => (
                <Dialog open={open} onClose={onClose} hideCloseIcon title='Metadata'>
                    <pre className='overflow-x-scroll rounded-lg bg-muted p-2 font-mono text-sm leading-relaxed whitespace-pre-wrap'>
                        {JSON.stringify(meta, null, 2)}
                    </pre>
                    <Dialog.Footer>
                        <Button.Text onClick={onClose}>Close</Button.Text>
                    </Dialog.Footer>
                </Dialog>
            )}
        </Dialog.Trigger>
    );
}
