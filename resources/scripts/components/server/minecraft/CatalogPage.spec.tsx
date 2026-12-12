/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DatapacksPage from './DatapacksPage';
import PluginsPage from './PluginsPage';
import ResourcePacksPage from './ResourcePacksPage';

const updateMutate = vi.fn();
const clearMutate = vi.fn();

vi.mock('@/api/server/queries', () => ({
    useCurrentServerUuid: () => 'server-uuid',
    useCurrentServer: () => ({ attributes: { name: 'aa' } }),
    useCurrentServerName: () => 'aa',
}));

vi.mock('@/api/server/minecraft/queries', () => ({
    useCatalogSearch: () => ({ isLoading: false, isError: false, data: { data: [], meta: { total_hits: 0 } } }),
    useCatalogVersions: () => ({ isLoading: false, data: [] }),
    useInstalled: () => ({
        isLoading: false,
        data: {
            directory: '/plugins',
            items: [
                {
                    name: 'chunky-1.0.jar',
                    size: 100,
                    modified_at: null,
                    tracked: true,
                    project_id: 'chunky',
                    project_title: null,
                    version_id: 'v1',
                    version_number: '1.0',
                },
                {
                    name: 'manual.jar',
                    size: 200,
                    modified_at: null,
                    tracked: false,
                    project_id: null,
                    project_title: null,
                    version_id: null,
                    version_number: null,
                },
            ],
        },
    }),
    useInstallUpdates: () => ({
        isLoading: false,
        data: [{ filename: 'chunky-1.0.jar', update_available: true, latest_version_number: '1.1' }],
    }),
    useInstallCatalog: () => ({ isPending: false, mutate: vi.fn() }),
    useDeleteInstalled: () => ({ isPending: false, mutate: vi.fn() }),
    useUpdateInstalled: () => ({ isPending: false, mutate: updateMutate }),
    useResourcePack: () => ({
        isLoading: false,
        data: {
            exists: true,
            url: 'https://cdn.modrinth.com/faithful.zip',
            sha1: 'abc',
            require: true,
            tracked: true,
            version_number: '3.0',
            filename: 'faithful.zip',
        },
    }),
    useClearResourcePack: () => ({ isPending: false, mutate: clearMutate }),
}));

afterEach(() => cleanup());

describe('CatalogPage installed tab', () => {
    it('shows tracked version, unknown version and an update badge with confirm', () => {
        render(<PluginsPage />);

        fireEvent.click(screen.getByRole('button', { name: 'Installed plugins' }));

        expect(screen.getByText(/Version 1\.0/)).toBeInTheDocument();
        expect(screen.getByText(/Version unknown — not installed through the panel/)).toBeInTheDocument();
        expect(screen.getByText(/Update available: 1\.1/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Update$/ }));
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(updateMutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getAllByRole('button', { name: 'Update' }).at(-1)!);
        expect(updateMutate).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'plugin', filename: 'chunky-1.0.jar', backup: true }),
            expect.objectContaining({ onSuccess: expect.any(Function) })
        );
    });

    it('renders the datapacks page with its folder notice', () => {
        render(<DatapacksPage />);

        expect(screen.getByText(/world datapacks folder/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Installed datapacks' })).toBeInTheDocument();
    });

    it('shows the current resource pack and clears it after confirm', () => {
        render(<ResourcePacksPage />);

        expect(screen.getByText(/Current pack: faithful\.zip/)).toBeInTheDocument();
        expect(screen.getByText(/Required for players/)).toBeInTheDocument();
        expect(screen.getByLabelText(/Require pack/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Clear pack/ }));
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(clearMutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getAllByRole('button', { name: 'Clear pack' }).at(-1)!);
        expect(clearMutate).toHaveBeenCalled();
    });
});
