/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AccessState, CrashState, LuckPermsState, PlayersState } from '@/api/server/minecraft/queries';
import AccessPage from './AccessPage';
import CrashCard from './CrashCard';
import LuckPermsPage from './LuckPermsPage';
import PlayersPage from './PlayersPage';

const playerActionMutate = vi.fn();
const accessActionMutate = vi.fn();
const luckpermsCommandMutate = vi.fn();
const crashSaveMutate = vi.fn();

const state = vi.hoisted(() => ({
    players: null as PlayersState | null,
    access: null as AccessState | null,
    luckperms: null as LuckPermsState | null,
    crash: null as CrashState | null,
}));

vi.mock('@/api/server/queries', () => ({
    useCurrentServerUuid: () => 'server-uuid',
    useCurrentServer: () => ({ attributes: { name: 'aa' } }),
    useCurrentServerName: () => 'aa',
}));

vi.mock('@/api/server/minecraft/queries', () => ({
    usePlayers: () => ({ isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), data: state.players }),
    usePlayerAction: () => ({ isPending: false, mutate: playerActionMutate }),
    useAccessLists: () => ({ isLoading: false, isError: false, data: state.access }),
    useAccessAction: () => ({ isPending: false, mutate: accessActionMutate }),
    useLuckPerms: () => ({ isLoading: false, isError: false, data: state.luckperms }),
    useInstallLuckPerms: () => ({ isPending: false, mutate: vi.fn() }),
    useLuckPermsCommand: () => ({ isPending: false, mutate: luckpermsCommandMutate }),
    useCrash: () => ({ isLoading: false, isError: false, data: state.crash }),
    useCrashReport: () => ({ isLoading: false, isFetching: false, data: undefined }),
    useSetCrashSettings: () => ({ isPending: false, mutate: crashSaveMutate }),
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('PlayersPage', () => {
    it('shows the real count and sample, kicks only after in-page confirm', () => {
        state.players = {
            state: 'running',
            online: true,
            address: '203.0.113.1:25565',
            players: { online: 3, max: 20, sample: [{ name: 'Steve', id: 'uuid-1' }] },
            version: 'Paper 1.21.4',
            motd: null,
            pingError: null,
        };
        render(<PlayersPage />);

        expect(screen.getByText('3 / 20 players online')).toBeInTheDocument();
        expect(screen.getByText(/Showing 1 of 3 names/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Kick' }));
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(playerActionMutate).not.toHaveBeenCalled();

        fireEvent.change(screen.getByPlaceholderText('Shown to the player'), { target: { value: 'griefing' } });
        fireEvent.click(screen.getAllByRole('button', { name: 'Kick' })[1]);

        expect(playerActionMutate).toHaveBeenCalledWith(
            { action: 'kick', name: 'Steve', reason: 'griefing', confirm: true },
            expect.objectContaining({ onSuccess: expect.any(Function) })
        );
    });

    it('is honest when offline', () => {
        state.players = {
            state: 'offline',
            online: false,
            address: '203.0.113.1:25565',
            players: null,
            version: null,
            motd: null,
            pingError: null,
        };
        render(<PlayersPage />);

        expect(screen.getByText('Server offline')).toBeInTheDocument();
        expect(screen.getByText(/Start it to see who is online/)).toBeInTheDocument();
    });
});

describe('AccessPage', () => {
    it('lists real entries and adds after confirm', () => {
        const empty = { exists: false, entries: [] };

        state.access = {
            state: 'offline',
            online: false,
            onlineMode: true,
            lists: {
                whitelist: {
                    exists: true,
                    entries: [
                        {
                            name: 'Steve',
                            uuid: 'uuid-1',
                            ip: null,
                            level: null,
                            reason: null,
                            expires: null,
                            source: null,
                            created: null,
                        },
                    ],
                },
                ops: empty,
                'banned-players': empty,
                'banned-ips': empty,
            },
        };
        render(<AccessPage />);

        expect(screen.getByText('Steve')).toBeInTheDocument();
        expect(screen.getByText(/changes edit the file directly/)).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText('Player name'), { target: { value: 'Alex' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add' }));
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
        expect(accessActionMutate).not.toHaveBeenCalled();

        fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[1]);
        expect(accessActionMutate).toHaveBeenCalledWith(
            { list: 'whitelist', operation: 'add', target: 'Alex', reason: undefined, confirm: true },
            expect.objectContaining({ onSuccess: expect.any(Function) })
        );
    });
});

describe('LuckPermsPage', () => {
    it('offers install when absent, structured commands when present and online', () => {
        state.luckperms = { installed: false, jar: null, state: 'offline', online: false };
        const { unmount } = render(<LuckPermsPage />);

        expect(screen.getByText('LuckPerms is not installed')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Install LuckPerms' })).toBeInTheDocument();
        unmount();

        state.luckperms = { installed: true, jar: 'LuckPerms-Bukkit-5.4.jar', state: 'running', online: true };
        render(<LuckPermsPage />);
        expect(screen.getByText(/cannot read LuckPerms output back/)).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText('vip'), { target: { value: 'vip' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
        expect(luckpermsCommandMutate).toHaveBeenCalledWith(
            expect.objectContaining({ action: 'group-create', group: 'vip' }),
            expect.objectContaining({ onSuccess: expect.any(Function) })
        );
    });
});

describe('CrashCard', () => {
    it('shows settings, honest empty reports, and saves changes', () => {
        state.crash = {
            settings: {
                enabled: false,
                maxRestartsPerHour: 3,
                backoffSeconds: 30,
                lastState: 'offline',
                restartCount: 0,
                lastCrashAt: null,
                lastRestartAt: null,
                pendingRestartAt: null,
            },
            reports: [],
            latestLog: null,
        };
        render(<CrashCard />);

        expect(screen.getByText(/No crash reports in crash-reports\//)).toBeInTheDocument();
        expect(screen.getByText(/No crash recorded yet/)).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText(/Auto-restart on crash/));
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(crashSaveMutate).toHaveBeenCalledWith(
            { enabled: true, max_restarts_per_hour: 3, backoff_seconds: 30 },
            expect.objectContaining({ onSuccess: expect.any(Function) })
        );
    });
});
