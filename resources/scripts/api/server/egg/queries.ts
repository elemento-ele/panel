import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { httpErrorToHuman } from '@/api/http';
import {
    clientChangeServerEggMutation,
    clientListSwitchableEggsOptions,
    clientPreviewEggChangeOptions,
} from '@/api/generated/@tanstack/react-query.gen';

export interface SwitchableEgg {
    id: number;
    name: string;
    description: string | null;
    tags: string[];
    dockerImages: string[];
    startup: string | null;
    current: boolean;
}

export interface EggVariableMapping {
    envVariable: string;
    name: string;
    value: string | null;
    oldValue?: string | null;
}

export interface EggChangePreview {
    egg: SwitchableEgg;
    sameEgg: boolean;
    kept: EggVariableMapping[];
    defaults: EggVariableMapping[];
    reset: EggVariableMapping[];
    dropped: EggVariableMapping[];
    warnings: string[];
}

export interface EggChangeResult extends Omit<EggChangePreview, 'sameEgg'> {
    image: string | null;
    startup: string | null;
    backupId: string | null;
    stopped: boolean;
    note: string;
}

type RawEgg = {
    id?: number;
    name?: string;
    description?: string;
    tags?: string[];
    docker_images?: string[];
    startup?: string;
    current?: boolean;
};

const mapEgg = (egg: RawEgg): SwitchableEgg => ({
    id: egg.id ?? 0,
    name: egg.name ?? 'Egg',
    description: egg.description ?? null,
    tags: egg.tags ?? [],
    dockerImages: egg.docker_images ?? [],
    startup: egg.startup ?? null,
    current: egg.current ?? false,
});

type RawMapping = { env_variable?: string; name?: string; value?: string | null; old_value?: string | null };

const mapMappings = (rows: RawMapping[] | undefined): EggVariableMapping[] =>
    (rows ?? []).map((entry) => ({
        envVariable: entry.env_variable ?? '',
        name: entry.name ?? entry.env_variable ?? '',
        value: entry.value ?? null,
        oldValue: entry.old_value ?? null,
    }));

export const useSwitchableEggs = (uuid: string) =>
    useQuery({
        ...clientListSwitchableEggsOptions({ path: { server_uuid: uuid } }),
        enabled: uuid.length > 0,
        select: (data) => ({
            currentEggId: data.data?.current_egg_id ?? null,
            image: data.data?.image ?? null,
            startup: data.data?.startup ?? null,
            eggs: (data.data?.eggs ?? []).map(mapEgg),
        }),
    });

export const useEggChangePreview = (uuid: string, eggId: number | null) =>
    useQuery({
        ...clientPreviewEggChangeOptions({ path: { server_uuid: uuid, egg_id: eggId ?? 0 } }),
        enabled: uuid.length > 0 && eggId !== null,
        select: (data): EggChangePreview => ({
            egg: mapEgg(data.data?.egg ?? {}),
            sameEgg: data.data?.same_egg ?? false,
            kept: mapMappings(data.data?.kept as RawMapping[] | undefined),
            defaults: mapMappings(data.data?.defaults as RawMapping[] | undefined),
            reset: mapMappings(data.data?.reset as RawMapping[] | undefined),
            dropped: mapMappings(data.data?.dropped as RawMapping[] | undefined),
            warnings: (data.data?.warnings ?? []) as string[],
        }),
    });

export interface EggChangeInput {
    eggId: number;
    dockerImage: string | null;
    backupFirst: boolean;
    autoStop: boolean;
}

type RawResult = {
    egg?: RawEgg;
    image?: string;
    startup?: string;
    kept?: unknown[];
    defaults?: unknown[];
    reset?: unknown[];
    dropped?: unknown[];
    warnings?: unknown[];
    backup_id?: string | null;
    stopped?: boolean;
    note?: string;
};

const mapMappingLists = (result: RawResult | undefined) => ({
    kept: mapMappings(result?.kept as RawMapping[] | undefined),
    defaults: mapMappings(result?.defaults as RawMapping[] | undefined),
    reset: mapMappings(result?.reset as RawMapping[] | undefined),
    dropped: mapMappings(result?.dropped as RawMapping[] | undefined),
});

const mapResult = (result: RawResult | undefined): EggChangeResult => ({
    egg: mapEgg(result?.egg ?? {}),
    image: result?.image ?? null,
    startup: result?.startup ?? null,
    ...mapMappingLists(result),
    warnings: (result?.warnings ?? []) as string[],
    backupId: result?.backup_id ?? null,
    stopped: result?.stopped ?? false,
    note: result?.note ?? '',
});

export function useChangeServerEgg(uuid: string) {
    const queryClient = useQueryClient();
    const mutation = useMutation({
        ...clientChangeServerEggMutation(),
        onError: (error) => toast.error(httpErrorToHuman(error)),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientListSwitchableEggs' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetServer' }] });
            void queryClient.invalidateQueries({ queryKey: [{ _id: 'clientGetServerStartup' }] });
        },
    });

    return {
        isPending: mutation.isPending,
        mutate: (input: EggChangeInput, callbacks?: { onSuccess?: (result: EggChangeResult) => void }) => {
            mutation.mutate(
                {
                    path: { server_uuid: uuid },
                    body: {
                        egg_id: input.eggId,
                        docker_image: input.dockerImage ?? undefined,
                        backup_first: input.backupFirst,
                        auto_stop: input.autoStop,
                    },
                },
                {
                    onSuccess: (data) => callbacks?.onSuccess?.(mapResult(data.data)),
                }
            );
        },
    };
}
