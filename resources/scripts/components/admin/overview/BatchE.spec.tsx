/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NodeHealthEntry } from '@/api/admin/health/queries';
import NodeHealthSection from './NodeHealthSection';
import BulkPowerBar from '@/components/admin/servers/BulkPowerBar';
import EggChangerCard from '@/components/server/EggChangerCard';

const bulkMutate = vi.fn();
const eggChangeMutate = vi.fn();

const state = vi.hoisted(() => ({
    nodes: [] as NodeHealthEntry[],
    previewEggId: null as number | null,
}));

vi.mock('@/api/admin/health/queries', () => ({
    useNodeHealth: () => ({
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn().mockResolvedValue(undefined),
        data: { latestDaemonVersion: '1.13.6', nodes: state.nodes },
    }),
    useBulkServerPower: () => ({ isPending: false, mutate: bulkMutate }),
}));

vi.mock('@/api/server/queries', () => ({
    useCurrentServerUuid: () => 'server-uuid',
}));

vi.mock('@/api/server/egg/queries', () => ({
    useSwitchableEggs: () => ({
        isLoading: false,
        isError: false,
        data: {
            currentEggId: 1,
            image: 'img:java21',
            startup: 'java -jar old.jar',
            eggs: [
                {
                    id: 1,
                    name: 'Paper',
                    description: null,
                    tags: ['Minecraft'],
                    dockerImages: ['img:java21'],
                    startup: 'java -jar old.jar',
                    current: true,
                },
                {
                    id: 2,
                    name: 'Velocity',
                    description: 'Proxy',
                    tags: ['Minecraft'],
                    dockerImages: ['img:java21', 'img:java17'],
                    startup: 'java -jar velocity.jar',
                    current: false,
                },
            ],
        },
    }),
    useEggChangePreview: (_uuid: string, eggId: number | null) => ({
        isLoading: false,
        data:
            eggId === null
                ? undefined
                : {
                      egg: {
                          id: 2,
                          name: 'Velocity',
                          description: null,
                          tags: [],
                          dockerImages: [],
                          startup: null,
                          current: false,
                      },
                      sameEgg: false,
                      kept: [{ envVariable: 'SERVER_JARFILE', name: 'Jar', value: 'paper.jar' }],
                      defaults: [],
                      reset: [],
                      dropped: [{ envVariable: 'OLD_ONLY', name: 'Old', value: 'gone' }],
                      warnings: ['Server files are not deleted or converted.'],
                  },
    }),
    useChangeServerEgg: () => ({ isPending: false, mutate: eggChangeMutate }),
}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

const node = (overrides: Partial<NodeHealthEntry>): NodeHealthEntry => ({
    id: 1,
    name: 'Node 1',
    fqdn: 'node.example.com',
    maintenanceMode: false,
    reachable: true,
    error: null,
    daemonVersion: '1.13.6',
    os: 'linux',
    architecture: 'amd64',
    kernelVersion: '6.8.0',
    cpuThreads: 8,
    memoryBytes: 17179869184,
    serversCount: 3,
    allocationsTotal: 10,
    allocationsUsed: 3,
    memoryAllocatedPercent: 25,
    diskAllocatedPercent: 10,
    memoryCapacityMib: 16384,
    diskCapacityMib: 102400,
    alerts: [],
    ...overrides,
});

describe('NodeHealthSection', () => {
    it('shows real Wings info and alerts, and unreachable nodes honestly', () => {
        state.nodes = [
            node({ alerts: [{ level: 'warning', message: 'Allocated disk is at 90% of capacity.' }] }),
            node({
                id: 2,
                name: 'Node 2',
                reachable: false,
                error: 'Could not connect to the daemon.',
                daemonVersion: null,
                alerts: [{ level: 'critical', message: 'Wings is unreachable: Could not connect to the daemon.' }],
            }),
        ];
        render(<NodeHealthSection />);

        expect(screen.getByText('Wings online')).toBeInTheDocument();
        expect(screen.getByText('Wings unreachable')).toBeInTheDocument();
        expect(screen.getByText('1.13.6')).toBeInTheDocument();
        expect(screen.getByText(/16\.0 GiB/)).toBeInTheDocument();
        expect(screen.getByText(/Allocated disk is at 90%/)).toBeInTheDocument();
        expect(screen.getByText(/Counts below are from the panel database/)).toBeInTheDocument();
    });
});

describe('BulkPowerBar', () => {
    it('confirms before sending and shows per-server results', () => {
        bulkMutate.mockImplementation((_input, callbacks) => {
            callbacks.onSuccess([
                { serverId: 1, name: 'Survival', ok: true, error: null },
                { serverId: 2, name: 'Creative', ok: false, error: 'Daemon unreachable' },
            ]);
        });
        render(<BulkPowerBar selectedIds={[1, 2]} onClear={vi.fn()} />);

        fireEvent.click(screen.getByRole('button', { name: /Restart/ }));
        expect(bulkMutate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Restart selected' }));

        expect(bulkMutate).toHaveBeenCalledWith({ serverIds: [1, 2], signal: 'restart' }, expect.anything());
        expect(screen.getByText(/Survival/)).toBeInTheDocument();
        expect(screen.getByText(/Daemon unreachable/)).toBeInTheDocument();
    });
});

describe('EggChangerCard', () => {
    it('previews the mapping and only switches after confirm', () => {
        render(<EggChangerCard />);

        expect(screen.getByText('Current egg')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Velocity/ }));

        expect(screen.getByText(/Switching to Velocity/)).toBeInTheDocument();
        expect(screen.getByText(/OLD_ONLY/)).toBeInTheDocument();
        expect(screen.getByText(/not deleted or converted/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Change egg to Velocity' }));
        expect(eggChangeMutate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Change to Velocity' }));

        expect(eggChangeMutate).toHaveBeenCalledWith(
            { eggId: 2, dockerImage: 'img:java21', backupFirst: true, autoStop: false },
            expect.anything()
        );
    });
});
