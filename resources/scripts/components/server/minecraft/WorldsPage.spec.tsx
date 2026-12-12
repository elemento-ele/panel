/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WorldsPage from './WorldsPage';

const restoreMutate = vi.fn();
const restoreBackupMutate = vi.fn();

vi.mock('@/api/server/queries', () => ({
    useCurrentServerUuid: () => 'server-uuid',
    useCurrentServer: () => ({ attributes: { name: 'aa' } }),
    useCurrentServerName: () => 'aa',
}));

vi.mock('@/api/server/files/queries', () => ({
    useUploadFiles: () => ({ isPending: false, mutate: vi.fn() }),
}));

vi.mock('@/api/server/minecraft/queries', () => ({
    useInstalled: () => ({ isLoading: false, data: { items: [] } }),
    useInstallWorldUrl: () => ({ isPending: false, mutate: vi.fn() }),
    useInstallWorldFile: () => ({ isPending: false, mutate: vi.fn() }),
    useWorldRollbacks: () => ({
        isLoading: false,
        data: {
            currentWorld: 'world',
            previous: [{ name: 'world-backup-20261211120000', modified_at: null, saved_at: '2026-12-11T12:00:00' }],
            backups: [
                {
                    uuid: 'backup-uuid',
                    name: 'Before world install',
                    bytes: 1048576,
                    created_at: '2026-12-11T12:00:00Z',
                },
            ],
        },
    }),
    useRestorePreviousWorld: () => ({ isPending: false, mutate: restoreMutate }),
    useRestoreWorldBackup: () => ({ isPending: false, mutate: restoreBackupMutate }),
    useDeletePreviousWorld: () => ({ isPending: false, mutate: vi.fn() }),
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('WorldsPage rollback', () => {
    it('lists previous worlds and backups, restores a previous world after confirm', () => {
        render(<WorldsPage />);

        fireEvent.click(screen.getAllByRole('button', { name: 'Rollback' })[0]);

        expect(screen.getByText('world-backup-20261211120000')).toBeInTheDocument();
        expect(screen.getByText('Before world install')).toBeInTheDocument();
        expect(screen.getByText(/replaces all server files, not just the world/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(screen.getByText(/kept as a previous world/i)).toBeInTheDocument();
        expect(restoreMutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Restore world' }));

        expect(restoreMutate).toHaveBeenCalledWith(
            { folder: 'world-backup-20261211120000', backup: true, delete_current_after: false, confirm: true },
            expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) })
        );
    });

    it('warns that backup restore replaces all files before confirming', () => {
        render(<WorldsPage />);

        fireEvent.click(screen.getAllByRole('button', { name: 'Rollback' })[0]);
        fireEvent.click(screen.getByRole('button', { name: 'Restore backup' }));

        expect(screen.getByText(/This replaces ALL server files/i)).toBeInTheDocument();
        expect(restoreBackupMutate).not.toHaveBeenCalled();
    });
});
