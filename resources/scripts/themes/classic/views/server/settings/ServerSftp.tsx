import { Server } from 'lucide-react';
import { Card, CopyOnClick, Input, ip, Label } from '@/sdk';
import type { ViewProps } from '@/sdk/theme';
import { darkButton } from '@/components/elements/Hostimet';

export default function ServerSftp({ model, className }: ViewProps<'server.sftp'>) {
    if (!model.allowed) {
        return null;
    }

    const host = `${ip(model.ip)}:${model.port}`;

    return (
        <Card title='SFTP Details' icon={Server} className={className}>
            <div>
                <Label>Server Address</Label>
                <CopyOnClick text={`sftp://${host}`}>
                    <Input type='text' value={`sftp://${host}`} readOnly />
                </CopyOnClick>
            </div>
            <div className='mt-6'>
                <Label>Username</Label>
                <CopyOnClick text={model.username}>
                    <Input type='text' value={model.username} readOnly />
                </CopyOnClick>
            </div>
            <div className='mt-6 flex flex-wrap items-center gap-4'>
                <div className='min-w-48 flex-1 border-l-4 border-primary py-1 pl-3'>
                    <p className='text-xs text-muted-foreground'>
                        Your SFTP password is the same as the password you use to access this panel.
                    </p>
                </div>
                <a href={`sftp://${model.username}@${host}`} className={darkButton}>
                    Launch SFTP
                </a>
            </div>
        </Card>
    );
}
