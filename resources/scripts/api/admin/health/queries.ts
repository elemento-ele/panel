import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { httpErrorToHuman } from '@/api/http';
import {
    adminBulkServerPowerActionMutation,
    adminGetNodeHealthOptions,
} from '@/api/generated/@tanstack/react-query.gen';

export interface NodeHealthAlert {
    level: 'critical' | 'warning';
    message: string;
}

export interface NodeHealthEntry {
    id: number;
    name: string;
    fqdn: string;
    maintenanceMode: boolean;
    reachable: boolean;
    error: string | null;
    daemonVersion: string | null;
    os: string | null;
    architecture: string | null;
    kernelVersion: string | null;
    cpuThreads: number | null;
    memoryBytes: number | null;
    serversCount: number;
    allocationsTotal: number;
    allocationsUsed: number;
    memoryAllocatedPercent: number;
    diskAllocatedPercent: number;
    memoryCapacityMib: number;
    diskCapacityMib: number;
    alerts: NodeHealthAlert[];
}

type RawNode = {
    id?: number;
    name?: string;
    fqdn?: string;
    maintenance_mode?: boolean;
    reachable?: boolean;
    error?: string | null;
    daemon_version?: string;
    os?: string;
    architecture?: string;
    kernel_version?: string;
    cpu_threads?: number;
    memory_bytes?: number;
    servers_count?: number;
    allocations_total?: number;
    allocations_used?: number;
    memory_allocated_percent?: number;
    disk_allocated_percent?: number;
    memory_capacity_mib?: number;
    disk_capacity_mib?: number;
    alerts?: unknown[];
};

const mapAlerts = (alerts: unknown[] | undefined): NodeHealthAlert[] =>
    (alerts ?? []).map((alert) => {
        const entry = alert as { level?: string; message?: string };

        return { level: entry.level === 'critical' ? 'critical' : 'warning', message: entry.message ?? '' };
    });

const NODE_FIELDS: [keyof RawNode, keyof NodeHealthEntry, unknown][] = [
    ['id', 'id', 0],
    ['name', 'name', 'Node'],
    ['fqdn', 'fqdn', ''],
    ['maintenance_mode', 'maintenanceMode', false],
    ['reachable', 'reachable', false],
    ['error', 'error', null],
    ['daemon_version', 'daemonVersion', null],
    ['os', 'os', null],
    ['architecture', 'architecture', null],
    ['kernel_version', 'kernelVersion', null],
    ['cpu_threads', 'cpuThreads', null],
    ['memory_bytes', 'memoryBytes', null],
    ['servers_count', 'serversCount', 0],
    ['allocations_total', 'allocationsTotal', 0],
    ['allocations_used', 'allocationsUsed', 0],
    ['memory_allocated_percent', 'memoryAllocatedPercent', 0],
    ['disk_allocated_percent', 'diskAllocatedPercent', 0],
    ['memory_capacity_mib', 'memoryCapacityMib', 0],
    ['disk_capacity_mib', 'diskCapacityMib', 0],
];

const mapNode = (node: RawNode): NodeHealthEntry => {
    const entry = { alerts: mapAlerts(node.alerts) } as NodeHealthEntry;

    for (const [from, to, fallback] of NODE_FIELDS) {
        Object.assign(entry, { [to]: node[from] ?? fallback });
    }

    return entry;
};

export const useNodeHealth = () =>
    useQuery({
        ...adminGetNodeHealthOptions(),
        select: (data) => ({
            latestDaemonVersion: data.data?.latest_daemon_version ?? null,
            nodes: (data.data?.nodes ?? []).map(mapNode),
        }),
    });

export type BulkPowerSignal = 'start' | 'stop' | 'restart' | 'kill';

export interface BulkPowerResult {
    serverId: number;
    name: string | null;
    ok: boolean;
    error: string | null;
}

export function useBulkServerPower() {
    const mutation = useMutation({
        ...adminBulkServerPowerActionMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
    });

    return {
        isPending: mutation.isPending,
        mutate: (
            input: { serverIds: number[]; signal: BulkPowerSignal },
            callbacks?: { onSuccess?: (results: BulkPowerResult[]) => void }
        ) => {
            mutation.mutate(
                { body: { server_ids: input.serverIds, signal: input.signal } },
                {
                    onSuccess: (data) => {
                        const rows = (data.data?.results ?? []) as {
                            server_id?: number;
                            name?: string | null;
                            ok?: boolean;
                            error?: string | null;
                        }[];

                        callbacks?.onSuccess?.(
                            rows.map((row) => ({
                                serverId: row.server_id ?? 0,
                                name: row.name ?? null,
                                ok: row.ok ?? false,
                                error: row.error ?? null,
                            }))
                        );
                    },
                }
            );
        },
    };
}
