import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { httpErrorToHuman } from '@/api/http';
import {
    clientCreateMinecraftSubdomainMutation,
    clientDeleteMinecraftServerIconMutation,
    clientGetMinecraftJavaVersionOptions,
    clientGetMinecraftMotdOptions,
    clientGetMinecraftServerIconOptions,
    clientSetMinecraftJavaVersionMutation,
    clientSetMinecraftMotdMutation,
    clientUploadMinecraftServerIconMutation,
    clientDeleteInstalledMinecraftJarMutation,
    clientDeleteMinecraftSubdomainMutation,
    clientInstallMinecraftServerSoftwareMutation,
    clientInstallMinecraftWorldFromFileMutation,
    clientInstallMinecraftWorldFromUrlMutation,
    clientInstallModrinthProjectMutation,
    clientListInstalledMinecraftFilesOptions,
    clientListMinecraftServerSoftwareOptions,
    clientListMinecraftSoftwareBuildsOptions,
    clientListMinecraftSoftwareVersionsOptions,
    clientListMinecraftSubdomainsOptions,
    clientListModrinthProjectVersionsOptions,
    clientSearchModrinthCatalogOptions,
    clientCheckMinecraftInstallUpdatesOptions,
    clientClearMinecraftResourcePackMutation,
    clientDeletePreviousMinecraftWorldMutation,
    clientGetMinecraftResourcePackOptions,
    clientListMinecraftWorldRollbacksOptions,
    clientRestoreMinecraftServerBackupMutation,
    clientRestorePreviousMinecraftWorldMutation,
    clientUpdateTrackedMinecraftInstallMutation,
    clientChangeMinecraftAccessListMutation,
    clientGetMinecraftCrashReportOptions,
    clientGetMinecraftCrashSettingsAndReportsOptions,
    clientGetMinecraftLuckPermsStatusOptions,
    clientInstallMinecraftLuckPermsMutation,
    clientListMinecraftAccessListsOptions,
    clientListMinecraftPlayersOptions,
    clientRunMinecraftLuckPermsCommandMutation,
    clientRunMinecraftPlayerActionMutation,
    clientSetMinecraftCrashAutoRestartMutation,
} from '@/api/generated/@tanstack/react-query.gen';
import type {
    ClientCreateMinecraftSubdomainRequest,
    ClientDeleteInstalledMinecraftJarRequest,
    ClientInstallMinecraftServerSoftwareRequest,
    ClientInstallMinecraftWorldFromFileRequest,
    ClientInstallMinecraftWorldFromUrlRequest,
    ClientInstallModrinthProjectRequest,
    ClientUpdateTrackedMinecraftInstallRequest,
} from '@/api/generated';

export interface Software {
    id: string;
    name: string;
    description: string;
    proxy: boolean;
    available: boolean;
    reason: string | null;
}

export interface CatalogHit {
    project_id: string;
    slug: string;
    title: string;
    description: string;
    author: string;
    icon_url: string | null;
    downloads: number;
    follows: number;
    date_modified: string | null;
    environment: string[];
}

export interface CatalogVersion {
    id: string;
    version_number: string;
    version_type: string;
    game_versions: string[];
    loaders: string[];
    server_safe: boolean;
}

export interface InstalledItem {
    name: string;
    size: number | null;
    modified_at: string | null;
    /** False = installed outside the panel; version is honestly unknown. */
    tracked: boolean;
    project_id: string | null;
    project_title: string | null;
    version_id: string | null;
    version_number: string | null;
}

export interface UpdateCheck {
    filename: string;
    update_available: boolean;
    latest_version_number: string | null;
}

export type CatalogType = 'plugin' | 'mod' | 'modpack' | 'datapack' | 'resourcepack';

/** Auto stop/start outcome reported by install endpoints. */
export interface PowerNote {
    was_online: boolean;
    restarted: boolean;
    note: string | null;
}

export interface InstallStatus {
    state: 'queued' | 'running' | 'done' | 'error';
    software?: string;
    version?: string;
    jar?: string;
    warning?: string | null;
    message?: string;
    updated_at?: string;
}

export const useSoftware = (uuid: string) =>
    useQuery({
        ...clientListMinecraftServerSoftwareOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data) => ({
            data: (data.data ?? []).map((item): Software => ({
                id: item.id ?? '',
                name: item.name ?? '',
                description: item.description ?? '',
                proxy: item.proxy ?? false,
                available: item.available ?? false,
                reason: item.reason ?? null,
            })),
            meta: {
                current_jar: data.meta?.current_jar ?? 'server.jar',
                game_version: data.meta?.game_version ?? null,
                current_software: data.meta?.current_software ?? null,
                current_version: data.meta?.current_version ?? null,
                backup_limit: data.meta?.backup_limit ?? null,
                install_status:
                    (data.meta as { install_status?: InstallStatus | null } | undefined)?.install_status ?? null,
            },
        }),
    });

export const useSoftwareVersions = (uuid: string, software: string | null) =>
    useQuery({
        ...clientListMinecraftSoftwareVersionsOptions({ path: { server_uuid: uuid, software: software ?? '' } }),
        enabled: uuid.length > 0 && software !== null,
        select: (data) =>
            (data.data ?? []).map((item) => ({ version: item.version ?? '', stable: item.stable ?? true })),
    });

export const useSoftwareBuilds = (uuid: string, software: string | null, version: string | null) =>
    useQuery({
        ...clientListMinecraftSoftwareBuildsOptions({
            path: { server_uuid: uuid, software: software ?? '', version: version ?? '' },
        }),
        enabled: uuid.length > 0 && software !== null && version !== null,
        select: (data) =>
            (data.data ?? []).map((item) => ({
                build: item.build ?? '',
                channel: item.channel ?? null,
                date: item.date ?? null,
            })),
    });

export const useCatalogSearch = (
    uuid: string,
    type: CatalogType,
    query: string,
    loader: string,
    gameVersion: string,
    enabled: boolean
) =>
    useQuery({
        ...clientSearchModrinthCatalogOptions({
            path: { server_uuid: uuid },
            query: { type, query, loader: loader || undefined, game_version: gameVersion || undefined },
        }),
        enabled: enabled && uuid.length > 0,
        select: (data) => ({
            data: (data.data ?? []).map((hit): CatalogHit => ({
                project_id: hit.project_id ?? '',
                slug: hit.slug ?? '',
                title: hit.title ?? '',
                description: hit.description ?? '',
                author: hit.author ?? '',
                icon_url: hit.icon_url ?? null,
                downloads: hit.downloads ?? 0,
                follows: hit.follows ?? 0,
                date_modified: hit.date_modified ?? null,
                environment: hit.environment ?? [],
            })),
            meta: { total_hits: data.meta?.total_hits ?? 0 },
        }),
    });

export const useCatalogVersions = (
    uuid: string,
    type: CatalogType,
    project: string | null,
    loader: string,
    gameVersion: string
) =>
    useQuery({
        ...clientListModrinthProjectVersionsOptions({
            path: { server_uuid: uuid, project: project ?? '' },
            query: { type, loader: loader || undefined, game_version: gameVersion || undefined },
        }),
        enabled: uuid.length > 0 && project !== null,
        select: (data) =>
            (data.data ?? []).map((version): CatalogVersion => ({
                id: version.id ?? '',
                version_number: version.version_number ?? '',
                version_type: version.version_type ?? 'release',
                game_versions: version.game_versions ?? [],
                loaders: version.loaders ?? [],
                server_safe: version.server_safe ?? true,
            })),
    });

export const useInstalled = (uuid: string, type: 'plugin' | 'mod' | 'datapack' | 'world', enabled: boolean) =>
    useQuery({
        ...clientListInstalledMinecraftFilesOptions({ path: { server_uuid: uuid }, query: { type } }),
        enabled: enabled && uuid.length > 0,
        select: (data) => ({
            items: (data.data ?? []).map((item): InstalledItem => ({
                name: item.name ?? '',
                size: item.size ?? null,
                modified_at: item.modified_at ?? null,
                tracked: item.tracked ?? false,
                project_id: item.project_id ?? null,
                project_title: item.project_title ?? null,
                version_id: item.version_id ?? null,
                version_number: item.version_number ?? null,
            })),
            directory: data.meta?.directory ?? null,
        }),
    });

/** Real update check against Modrinth for tracked installs of one type. */
export const useInstallUpdates = (
    uuid: string,
    type: CatalogType,
    loader: string,
    gameVersion: string,
    enabled: boolean
) =>
    useQuery({
        ...clientCheckMinecraftInstallUpdatesOptions({
            path: { server_uuid: uuid },
            query: { type, loader: loader || undefined, game_version: gameVersion || undefined },
        }),
        enabled: enabled && uuid.length > 0,
        select: (data) =>
            (data.data ?? []).map((check): UpdateCheck => ({
                filename: check.filename ?? '',
                update_available: check.update_available ?? false,
                latest_version_number: check.latest_version_number ?? null,
            })),
    });

export interface ResourcePackState {
    exists: boolean;
    url: string | null;
    sha1: string | null;
    require: boolean;
    tracked: boolean;
    version_number: string | null;
    filename: string | null;
}

export const useResourcePack = (uuid: string) =>
    useQuery({
        ...clientGetMinecraftResourcePackOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data): ResourcePackState => ({
            exists: data.data?.exists ?? false,
            url: data.data?.url ?? null,
            sha1: data.data?.sha1 ?? null,
            require: data.data?.require ?? false,
            tracked: data.data?.tracked ?? false,
            version_number: data.data?.version_number ?? null,
            filename: data.data?.filename ?? null,
        }),
    });

export function useClearResourcePack(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientClearMinecraftResourcePackMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetMinecraftResourcePack' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (callbacks?: Callbacks<null>) => {
            mutation.mutate(
                { path: { server_uuid: uuid } },
                { onSuccess: () => callbacks?.onSuccess?.(null), onError: (error) => callbacks?.onError?.(error) }
            );
        },
    };
}

export const useSubdomains = (uuid: string) =>
    useQuery({
        ...clientListMinecraftSubdomainsOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data) => ({
            data: (data.data ?? []).map((record) => ({
                id: record.id ?? '',
                type: record.type ?? '',
                name: record.name ?? '',
                content: record.content ?? '',
            })),
            meta: {
                configured: data.meta?.configured ?? false,
                zone_name: data.meta?.zone_name ?? null,
                warnings: ((data.meta as { warnings?: string[] } | undefined)?.warnings ?? []) as string[],
            },
        }),
    });

/** Shared install callbacks: refresh Minecraft lists, toast real API errors. */
function useInstallCallbacks() {
    const queryClient = useQueryClient();

    return {
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListInstalledMinecraftFiles' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListMinecraftSubdomains' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListMinecraftServerSoftware' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientCheckMinecraftInstallUpdates' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetMinecraftResourcePack' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListMinecraftWorldRollbacks' }] });
        },
        onError: (error: Error) => toast.error(httpErrorToHuman(error)),
    };
}

interface Callbacks<TData> {
    onSuccess?: (data: TData) => void;
    onError?: (error: Error) => void;
}

/** Installs pull real files through Wings, so they get a long timeout. */
const INSTALL_TIMEOUT = 900000;

export function useInstallSoftware(uuid: string) {
    const mutation = useMutation({ ...clientInstallMinecraftServerSoftwareMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: ClientInstallMinecraftServerSoftwareRequest,
            callbacks?: Callbacks<{ jar: string; warning: string | null }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body, timeout: INSTALL_TIMEOUT },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            jar: data.data?.jar ?? 'server.jar',
                            warning: data.data?.warning ?? null,
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export function useInstallCatalog(uuid: string) {
    const mutation = useMutation({ ...clientInstallModrinthProjectMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: ClientInstallModrinthProjectRequest,
            callbacks?: Callbacks<{
                installed: string[];
                installed_files: number;
                warnings: string[];
                power: PowerNote | null;
            }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body, timeout: INSTALL_TIMEOUT },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            installed: data.data?.installed ?? [],
                            installed_files: data.data?.installed_files ?? 0,
                            warnings: data.data?.warnings ?? [],
                            power: (data.data?.power as PowerNote | undefined) ?? null,
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export function useUpdateInstalled(uuid: string) {
    const mutation = useMutation({ ...clientUpdateTrackedMinecraftInstallMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: ClientUpdateTrackedMinecraftInstallRequest,
            callbacks?: Callbacks<{ updated_to: string | null; power: PowerNote | null }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body, timeout: INSTALL_TIMEOUT },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            updated_to: data.data?.updated_to ?? null,
                            power: (data.data?.power as PowerNote | undefined) ?? null,
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export function useInstallWorldUrl(uuid: string) {
    const mutation = useMutation({ ...clientInstallMinecraftWorldFromUrlMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: ClientInstallMinecraftWorldFromUrlRequest,
            callbacks?: Callbacks<{ world: string; power: PowerNote | null }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body, timeout: INSTALL_TIMEOUT },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            world: data.data?.world ?? 'world',
                            power: (data.data?.power as PowerNote | undefined) ?? null,
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export function useInstallWorldFile(uuid: string) {
    const mutation = useMutation({ ...clientInstallMinecraftWorldFromFileMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: ClientInstallMinecraftWorldFromFileRequest,
            callbacks?: Callbacks<{ world: string; power: PowerNote | null }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body, timeout: INSTALL_TIMEOUT },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            world: data.data?.world ?? 'world',
                            power: (data.data?.power as PowerNote | undefined) ?? null,
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export function useCreateSubdomain(uuid: string) {
    const mutation = useMutation({ ...clientCreateMinecraftSubdomainMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (body: ClientCreateMinecraftSubdomainRequest, callbacks?: Callbacks<{ name: string }>) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body },
                { onSuccess: (data) => callbacks?.onSuccess?.({ name: data.data?.name ?? '' }) }
            );
        },
    };
}

export function useDeleteInstalled(uuid: string) {
    const mutation = useMutation({ ...clientDeleteInstalledMinecraftJarMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (body: ClientDeleteInstalledMinecraftJarRequest, callbacks?: Callbacks<null>) => {
            mutation.mutate({ path: { server_uuid: uuid }, body }, { onSuccess: () => callbacks?.onSuccess?.(null) });
        },
    };
}

export function useDeleteSubdomain(uuid: string) {
    const mutation = useMutation({ ...clientDeleteMinecraftSubdomainMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (record: string, callbacks?: Callbacks<null>) => {
            mutation.mutate({ path: { server_uuid: uuid, record } }, { onSuccess: () => callbacks?.onSuccess?.(null) });
        },
    };
}

export interface JavaOption {
    java: number;
    image: string;
    warning: string | null;
}

export const useJavaVersion = (uuid: string) =>
    useQuery({
        ...clientGetMinecraftJavaVersionOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data) => ({
            image: data.data?.image ?? null,
            java: (data.data?.java ?? null) as number | null,
            gameVersion: (data.data?.game_version ?? null) as string | null,
            customImage: data.data?.custom_image ?? false,
            options: (data.data?.options ?? []).map((option): JavaOption => ({
                java: option.java ?? 0,
                image: option.image ?? '',
                warning: option.warning ?? null,
            })),
        }),
    });

export function useSetJavaVersion(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientSetMinecraftJavaVersionMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetMinecraftJavaVersion' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (java: number, callbacks?: Callbacks<{ java: number; warning: string | null }>) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body: { java } },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            java: data.data?.java ?? java,
                            warning: data.data?.warning ?? null,
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export const useServerIcon = (uuid: string) =>
    useQuery({
        ...clientGetMinecraftServerIconOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data) => ({
            exists: data.data?.exists ?? false,
            icon: (data.data?.icon ?? null) as string | null,
        }),
    });

export function useUploadServerIcon(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientUploadMinecraftServerIconMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetMinecraftServerIcon' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (icon: File, callbacks?: Callbacks<{ icon: string | null }>) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body: { icon } },
                {
                    onSuccess: (data) => callbacks?.onSuccess?.({ icon: data.data?.icon ?? null }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export function useDeleteServerIcon(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientDeleteMinecraftServerIconMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetMinecraftServerIcon' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (callbacks?: Callbacks<null>) => {
            mutation.mutate(
                { path: { server_uuid: uuid } },
                { onSuccess: () => callbacks?.onSuccess?.(null), onError: (error) => callbacks?.onError?.(error) }
            );
        },
    };
}

export const useMotd = (uuid: string) =>
    useQuery({
        ...clientGetMinecraftMotdOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data) => ({
            exists: data.data?.exists ?? false,
            motd: (data.data?.motd ?? null) as string | null,
        }),
    });

export function useSetMotd(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientSetMinecraftMotdMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetMinecraftMotd' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (motd: string, callbacks?: Callbacks<{ motd: string }>) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body: { motd } },
                {
                    onSuccess: (data) => callbacks?.onSuccess?.({ motd: data.data?.motd ?? motd }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export interface PreviousWorld {
    name: string;
    modified_at: string | null;
    saved_at: string | null;
}

export interface WorldBackup {
    uuid: string;
    name: string;
    bytes: number;
    created_at: string | null;
}

/** Previous world folders + completed panel backups, from real listings. */
export const useWorldRollbacks = (uuid: string, enabled: boolean) =>
    useQuery({
        ...clientListMinecraftWorldRollbacksOptions({ path: { server_uuid: uuid } }),
        enabled: enabled && uuid.length > 0,
        select: (data) => ({
            currentWorld: data.data?.current_world ?? 'world',
            previous: (data.data?.previous ?? []).map((world): PreviousWorld => ({
                name: world.name ?? '',
                modified_at: world.modified_at ?? null,
                saved_at: world.saved_at ?? null,
            })),
            backups: (data.data?.backups ?? []).map((backup): WorldBackup => ({
                uuid: backup.uuid ?? '',
                name: backup.name ?? '',
                bytes: backup.bytes ?? 0,
                created_at: backup.created_at ?? null,
            })),
        }),
    });

export function useRestorePreviousWorld(uuid: string) {
    const mutation = useMutation({ ...clientRestorePreviousMinecraftWorldMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: { folder: string; backup: boolean; delete_current_after: boolean; confirm: boolean },
            callbacks?: Callbacks<{ world: string; power: PowerNote | null }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body, timeout: INSTALL_TIMEOUT },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            world: data.data?.world ?? 'world',
                            power: (data.data?.power as PowerNote | undefined) ?? null,
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export function useDeletePreviousWorld(uuid: string) {
    const mutation = useMutation({ ...clientDeletePreviousMinecraftWorldMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (folder: string, callbacks?: Callbacks<null>) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body: { folder } },
                { onSuccess: () => callbacks?.onSuccess?.(null), onError: (error) => callbacks?.onError?.(error) }
            );
        },
    };
}

export function useRestoreWorldBackup(uuid: string) {
    const mutation = useMutation({ ...clientRestoreMinecraftServerBackupMutation(), ...useInstallCallbacks() });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: { backup_uuid: string; backup: boolean; confirm: boolean },
            callbacks?: Callbacks<{ backup: string; power: PowerNote | null }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body, timeout: INSTALL_TIMEOUT },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            backup: data.data?.backup ?? '',
                            power: (data.data?.power as PowerNote | undefined) ?? null,
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

/* ---- Batch D: players, access lists, LuckPerms, crash auto-restart ---- */

export interface OnlinePlayer {
    name: string;
    id: string | null;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export interface PlayersState {
    state: string;
    online: boolean;
    address: string | null;
    players: { online: number; max: number; sample: OnlinePlayer[] } | null;
    version: string | null;
    motd: string | null;
    pingError: string | null;
}

type PlayersResponse = {
    data?: {
        state?: string;
        online?: boolean;
        address?: string;
        players?: { online?: number; max?: number; sample?: { name?: string; id?: string }[] };
        version?: string;
        motd?: string;
        ping_error?: string | null;
    };
};

const mapPlayers = (data: PlayersResponse): PlayersState => ({
    state: data.data?.state ?? 'unknown',
    online: data.data?.online ?? false,
    address: nullable(data.data?.address),
    players: data.data?.players
        ? {
              online: data.data.players.online ?? 0,
              max: data.data.players.max ?? 0,
              sample: (data.data.players.sample ?? []).map((player) => ({
                  name: player.name ?? '',
                  id: nullable(player.id),
              })),
          }
        : null,
    version: nullable(data.data?.version),
    motd: nullable(data.data?.motd),
    pingError: data.data?.ping_error ?? null,
});

/** Live roster from Server List Ping; refetched so it stays live. */
export const usePlayers = (uuid: string) =>
    useQuery({
        ...clientListMinecraftPlayersOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        refetchInterval: 15000,
        select: mapPlayers,
    });

export type PlayerAction = 'kick' | 'ban' | 'op' | 'deop' | 'whitelist-add' | 'whitelist-remove';

export function usePlayerAction(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientRunMinecraftPlayerActionMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListMinecraftPlayers' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListMinecraftAccessLists' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: { action: PlayerAction; name: string; reason?: string; confirm: boolean },
            callbacks?: Callbacks<{ command: string }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body },
                {
                    onSuccess: (data) => callbacks?.onSuccess?.({ command: data.data?.command ?? '' }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export type AccessListId = 'whitelist' | 'ops' | 'banned-players' | 'banned-ips';

export interface AccessEntry {
    name: string | null;
    uuid: string | null;
    ip: string | null;
    level: number | null;
    reason: string | null;
    expires: string | null;
    source: string | null;
    created: string | null;
}

export interface AccessState {
    state: string;
    online: boolean;
    onlineMode: boolean;
    lists: Record<AccessListId, { exists: boolean; entries: AccessEntry[] }>;
}

const mapAccessEntries = (entries: unknown[] | undefined): AccessEntry[] =>
    (entries ?? []).map((raw) => {
        const entry = raw as Partial<AccessEntry>;

        return {
            name: entry.name ?? null,
            uuid: entry.uuid ?? null,
            ip: entry.ip ?? null,
            level: entry.level === null || entry.level === undefined ? null : Number(entry.level),
            reason: entry.reason ?? null,
            expires: entry.expires ?? null,
            source: entry.source ?? null,
            created: entry.created ?? null,
        };
    });

type AccessListResponse = { exists?: boolean; entries?: unknown[] } | undefined;

const mapAccessList = (list: AccessListResponse) => ({
    exists: list?.exists ?? false,
    entries: mapAccessEntries(list?.entries),
});

export const useAccessLists = (uuid: string) =>
    useQuery({
        ...clientListMinecraftAccessListsOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data): AccessState => ({
            state: data.data?.state ?? 'unknown',
            online: data.data?.online ?? false,
            onlineMode: data.data?.online_mode ?? true,
            lists: {
                whitelist: mapAccessList(data.data?.lists?.whitelist),
                ops: mapAccessList(data.data?.lists?.ops),
                'banned-players': mapAccessList(data.data?.lists?.['banned-players']),
                'banned-ips': mapAccessList(data.data?.lists?.['banned-ips']),
            },
        }),
    });

export function useAccessAction(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientChangeMinecraftAccessListMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListMinecraftAccessLists' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: {
                list: AccessListId;
                operation: 'add' | 'remove';
                target: string;
                reason?: string;
                confirm: boolean;
            },
            callbacks?: Callbacks<{ via: string; command: string | null }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            via: data.data?.via ?? '',
                            command: nullable(data.data?.command),
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export interface LuckPermsState {
    installed: boolean;
    jar: string | null;
    state: string;
    online: boolean;
}

export const useLuckPerms = (uuid: string) =>
    useQuery({
        ...clientGetMinecraftLuckPermsStatusOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data): LuckPermsState => ({
            installed: data.data?.installed ?? false,
            jar: nullable(data.data?.jar),
            state: data.data?.state ?? 'unknown',
            online: data.data?.online ?? false,
        }),
    });

export function useInstallLuckPerms(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientInstallMinecraftLuckPermsMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetMinecraftLuckPermsStatus' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListInstalledMinecraftFiles' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (callbacks?: Callbacks<{ note: string }>) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body: {}, timeout: INSTALL_TIMEOUT },
                {
                    onSuccess: (data) => callbacks?.onSuccess?.({ note: data.data?.note ?? 'LuckPerms installed.' }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export type LuckPermsAction =
    | 'group-create'
    | 'group-delete'
    | 'group-permission-set'
    | 'group-permission-unset'
    | 'user-parent-add'
    | 'user-parent-remove'
    | 'user-permission-set'
    | 'user-permission-unset'
    | 'list-groups';

export function useLuckPermsCommand(uuid: string) {
    const mutation = useMutation({
        ...clientRunMinecraftLuckPermsCommandMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
    });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: {
                action: LuckPermsAction;
                group?: string;
                player?: string;
                permission?: string;
                value?: boolean;
                confirm?: boolean;
            },
            callbacks?: Callbacks<{ command: string; note: string }>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body },
                {
                    onSuccess: (data) =>
                        callbacks?.onSuccess?.({
                            command: data.data?.command ?? '',
                            note: data.data?.note ?? '',
                        }),
                    onError: (error) => callbacks?.onError?.(error),
                }
            );
        },
    };
}

export interface CrashSettings {
    enabled: boolean;
    maxRestartsPerHour: number;
    backoffSeconds: number;
    lastState: string | null;
    restartCount: number;
    lastCrashAt: string | null;
    lastRestartAt: string | null;
    pendingRestartAt: string | null;
}

export interface CrashReportFile {
    name: string;
    size: number | null;
    modifiedAt: string | null;
}

export interface CrashState {
    settings: CrashSettings;
    reports: CrashReportFile[];
    latestLog: string | null;
}

type CrashResponse = {
    data?: {
        settings?: {
            enabled?: boolean;
            max_restarts_per_hour?: number;
            backoff_seconds?: number;
            last_state?: string;
            restart_count?: number;
            last_crash_at?: string;
            last_restart_at?: string;
            pending_restart_at?: string | null;
        };
        reports?: { name?: string; size?: number; modified_at?: string }[];
        latest_log?: string;
    };
};

const mapCrashSettings = (settings: NonNullable<CrashResponse['data']>['settings']): CrashSettings => ({
    enabled: settings?.enabled ?? false,
    maxRestartsPerHour: settings?.max_restarts_per_hour ?? 3,
    backoffSeconds: settings?.backoff_seconds ?? 30,
    lastState: nullable(settings?.last_state),
    restartCount: settings?.restart_count ?? 0,
    lastCrashAt: nullable(settings?.last_crash_at),
    lastRestartAt: nullable(settings?.last_restart_at),
    pendingRestartAt: settings?.pending_restart_at ?? null,
});

const mapCrash = (data: CrashResponse): CrashState => ({
    settings: mapCrashSettings(data.data?.settings),
    reports: (data.data?.reports ?? []).map((report) => ({
        name: report.name ?? '',
        size: nullable(report.size),
        modifiedAt: nullable(report.modified_at),
    })),
    latestLog: nullable(data.data?.latest_log),
});

export const useCrash = (uuid: string) =>
    useQuery({
        ...clientGetMinecraftCrashSettingsAndReportsOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: mapCrash,
    });

export function useSetCrashSettings(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientSetMinecraftCrashAutoRestartMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetMinecraftCrashSettingsAndReports' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (
            body: { enabled: boolean; max_restarts_per_hour: number; backoff_seconds: number },
            callbacks?: Callbacks<null>
        ) => {
            mutation.mutate(
                { path: { server_uuid: uuid }, body },
                { onSuccess: () => callbacks?.onSuccess?.(null), onError: (error) => callbacks?.onError?.(error) }
            );
        },
    };
}

export const useCrashReport = (uuid: string, file: string | null) =>
    useQuery({
        ...clientGetMinecraftCrashReportOptions({ path: { server_uuid: uuid }, query: { file: file ?? '' } }),
        enabled: uuid.length > 0 && file !== null,
        select: (data) => ({
            name: data.data?.name ?? file ?? '',
            content: data.data?.content ?? '',
        }),
    });
