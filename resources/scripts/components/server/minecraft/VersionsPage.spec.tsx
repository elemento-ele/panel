/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VersionsPage from './VersionsPage';

const mutate = vi.fn();

vi.mock('@/api/server/queries', () => ({
    useCurrentServerUuid: () => 'server-uuid',
    useCurrentServer: () => ({ attributes: { name: 'aa' } }),
    useCurrentServerName: () => 'aa',
}));

vi.mock('@/api/server/minecraft/queries', () => ({
    useSoftware: () => ({
        isLoading: false,
        isError: false,
        data: {
            data: [
                {
                    id: 'paper',
                    name: 'Paper',
                    description: 'High performance plugins',
                    proxy: false,
                    available: true,
                    reason: null,
                },
                {
                    id: 'spigot',
                    name: 'Spigot',
                    description: 'Classic plugin server',
                    proxy: false,
                    available: true,
                    reason: 'No official jar exists: Spigot is compiled with BuildTools on install, which takes 10–30 minutes.',
                },
            ],
            meta: {
                current_jar: 'server.jar',
                game_version: 'latest',
                current_software: null,
                current_version: null,
                backup_limit: 0,
            },
        },
    }),
    useSoftwareVersions: () => ({
        isLoading: false,
        isError: false,
        data: [{ version: '26.3', stable: true }],
    }),
    useSoftwareBuilds: () => ({
        data: [{ build: '273', channel: 'STABLE', date: null }],
    }),
    useInstallSoftware: () => ({ isPending: false, mutate }),
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('VersionsPage install', () => {
    it('opens an in-page confirm dialog and installs on confirm, warning about backup limit 0', () => {
        render(<VersionsPage />);

        fireEvent.click(screen.getAllByRole('button', { name: 'Browse' })[0]);
        fireEvent.change(screen.getByLabelText('Version'), { target: { value: '26.3' } });
        fireEvent.click(screen.getByRole('button', { name: 'Install' }));

        // Regression: window.confirm was silently suppressed live, so Install
        // looked like a no-op. The dialog must be in the page, with the
        // backup-limit-0 warning visible before anything is replaced.
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(screen.getByText(/backup limit is 0, so NO backup will be made/i)).toBeInTheDocument();
        expect(mutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Install without backup' }));

        expect(mutate).toHaveBeenCalledWith(
            { software: 'paper', version: '26.3', build: undefined, backup: true, confirm: true },
            expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) })
        );
    });
});

describe('VersionsPage spigot', () => {
    it('shows the BuildTools compile warning and auto stop/start note before installing', () => {
        render(<VersionsPage />);

        expect(screen.getByText(/compiled with BuildTools on install, which takes 10–30 minutes/i)).toBeInTheDocument();

        fireEvent.click(screen.getAllByRole('button', { name: 'Browse' })[1]);
        fireEvent.change(screen.getByLabelText('Version'), { target: { value: '26.3' } });
        fireEvent.click(screen.getByRole('button', { name: 'Install' }));

        expect(screen.getByText(/so it is compiled with BuildTools — this takes 10–30 minutes/i)).toBeInTheDocument();
        expect(screen.getByText(/will be stopped for the swap and restarted after/i)).toBeInTheDocument();
    });
});
