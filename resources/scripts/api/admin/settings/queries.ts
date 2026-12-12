import { type QueryClient, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import {
    adminDeleteLogoMutation,
    adminGetCloudflareSubdomainSettingsOptions,
    adminGetCloudflareSubdomainSettingsQueryKey,
    adminTestCloudflareSubdomainSettingsMutation,
    adminUpdateCloudflareSubdomainSettingsMutation,
    adminGetSettingsOptions,
    adminGetSettingsQueryKey,
    adminSendTestMailMutation,
    adminUpdateAdvancedSettingsMutation,
    adminUpdateGeneralSettingsMutation,
    adminUpdateMailSettingsMutation,
    adminUploadLogoMutation,
} from '@/api/generated/@tanstack/react-query.gen';
import type {
    AdminGetSettingsResponse,
    AdminSendTestMailData,
    AdminUpdateAdvancedSettingsData,
    AdminUpdateGeneralSettingsData,
    AdminUpdateMailSettingsData,
    Options,
} from '@/api/generated';
import { setSiteSettingsQueryData } from '@/api/settings/queries';
import { notifyHttpError } from '@/plugins/notifications';

export type AdminSettings = AdminGetSettingsResponse;
type AdminGeneralSettingsBody = AdminUpdateGeneralSettingsData['body'];
type AdminMailSettingsBody = NonNullable<AdminUpdateMailSettingsData['body']>;
type AdminMailSmtpSettingsBody = NonNullable<AdminMailSettingsBody['smtp']>;
type AdminAdvancedSettingsBody = AdminUpdateAdvancedSettingsData['body'];
type UpdateAdminMailSettingsOptions = { successNotification?: boolean };
type AdminSettingsSection = 'Advanced' | 'General' | 'Mail';

export interface GeneralSettingsValues {
    name: string;
    twoFactorRequired: NonNullable<AdminGeneralSettingsBody['misc']>['required_2fa'];
    userAvatarsEnabled: boolean;
    locale: string;
}

export interface MailSettingsValues {
    host: string;
    port: number;
    encryption: NonNullable<AdminMailSmtpSettingsBody['encryption']> | '';
    username: string;
    // Blank keeps the existing password; "!e" clears it.
    password: string;
    fromAddress: string;
    fromName: string;
}

export interface AdvancedSettingsValues {
    recaptchaEnabled: boolean;
    recaptchaSecretKey: string;
    recaptchaWebsiteKey: string;
    guzzleTimeout: number;
    guzzleConnectTimeout: number;
    allocationsEnabled: boolean;
    allocationsRangeStart:
        | NonNullable<AdminAdvancedSettingsBody['pterodactyl:client_features:allocations:range_start']>
        | '';
    allocationsRangeEnd:
        | NonNullable<AdminAdvancedSettingsBody['pterodactyl:client_features:allocations:range_end']>
        | '';
}

const adminMailSettingsBody = (values: MailSettingsValues): AdminMailSettingsBody => ({
    smtp: {
        host: values.host,
        port: values.port,
        encryption: values.encryption === '' ? null : values.encryption,
        username: values.username,
        password: values.password,
        from_address: values.fromAddress,
        from_name: values.fromName,
    },
});

export const updateAdminGeneralSettingsInput = (
    values: GeneralSettingsValues
): Options<AdminUpdateGeneralSettingsData> => ({
    body: {
        branding: { name: values.name },
        misc: {
            required_2fa: values.twoFactorRequired,
            user_avatars_enabled: values.userAvatarsEnabled ? 'true' : 'false',
        },
        default_locale: values.locale,
    },
});

export const updateAdminMailSettingsInput = (values: MailSettingsValues): Options<AdminUpdateMailSettingsData> => ({
    body: adminMailSettingsBody(values),
});

export const updateAdminAdvancedSettingsInput = (
    values: AdvancedSettingsValues
): Options<AdminUpdateAdvancedSettingsData> => ({
    body: {
        'recaptcha:enabled': values.recaptchaEnabled ? 'true' : 'false',
        'recaptcha:secret_key': values.recaptchaSecretKey === '' ? null : values.recaptchaSecretKey,
        'recaptcha:website_key': values.recaptchaWebsiteKey,
        'pterodactyl:guzzle:timeout': values.guzzleTimeout,
        'pterodactyl:guzzle:connect_timeout': values.guzzleConnectTimeout,
        'pterodactyl:client_features:allocations:enabled': values.allocationsEnabled ? 'true' : 'false',
        'pterodactyl:client_features:allocations:range_start':
            values.allocationsRangeStart === '' ? null : values.allocationsRangeStart,
        'pterodactyl:client_features:allocations:range_end':
            values.allocationsRangeEnd === '' ? null : values.allocationsRangeEnd,
    },
});

export const testAdminMailInput = (): Options<AdminSendTestMailData> => ({});

export const adminSettingsQueryOptions = () => adminGetSettingsOptions();

type AdminSettingsQueryOptions = { enabled?: boolean };
const adminSettingsUpdateToast = (section: AdminSettingsSection) => ({
    title: `${section} settings updated`,
    description: `${section} settings have been updated.`,
});

export const useAdminSettings = (options?: AdminSettingsQueryOptions) =>
    useQuery({ ...adminSettingsQueryOptions(), ...options });

export const useUpdateAdminGeneralSettings = () => {
    const queryClient = useQueryClient();

    return useMutation({
        ...adminUpdateGeneralSettingsMutation(),
        onSuccess: async (_data, { body }) => {
            setSiteSettingsQueryData(queryClient, (settings) => ({
                ...settings,
                name: body.branding?.name ?? settings.name,
                locale: body.default_locale,
                userAvatarsEnabled: body.misc?.user_avatars_enabled === 'true',
            }));
            await queryClient.invalidateQueries({ queryKey: adminGetSettingsQueryKey() });
            const notification = adminSettingsUpdateToast('General');

            toast.success(notification.title, { description: notification.description });
        },
        onError: (error) => notifyHttpError(error, 'Unable to update general settings'),
    });
};

const setAdminLogo = async (queryClient: QueryClient, logo: string | null) => {
    queryClient.setQueryData<AdminSettings>(adminGetSettingsQueryKey(), (settings) =>
        settings ? { ...settings, general: { ...settings.general, 'app:logo': logo } } : settings
    );
    setSiteSettingsQueryData(queryClient, (settings) => ({ ...settings, logo }));
    await queryClient.invalidateQueries({ queryKey: adminGetSettingsQueryKey() });
};

export const useUploadAdminLogo = () => {
    const queryClient = useQueryClient();

    return useMutation({
        ...adminUploadLogoMutation(),
        onSuccess: async ({ logo }) => {
            await setAdminLogo(queryClient, logo ?? null);
            toast.success('Logo updated');
        },
        onError: (error) => notifyHttpError(error, 'Unable to upload logo'),
    });
};

export const useDeleteAdminLogo = () => {
    const queryClient = useQueryClient();

    return useMutation({
        ...adminDeleteLogoMutation(),
        onSuccess: async () => {
            await setAdminLogo(queryClient, null);
            toast.success('Logo removed');
        },
        onError: (error) => notifyHttpError(error, 'Unable to remove logo'),
    });
};

export const useUpdateAdminMailSettings = ({ successNotification = true }: UpdateAdminMailSettingsOptions = {}) => {
    const queryClient = useQueryClient();

    return useMutation({
        ...adminUpdateMailSettingsMutation(),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: adminGetSettingsQueryKey() });
            if (successNotification) {
                const notification = adminSettingsUpdateToast('Mail');

                toast.success(notification.title, { description: notification.description });
            }
        },
        onError: (error) => notifyHttpError(error, 'Unable to update mail settings'),
    });
};

export const useSendTestAdminMail = () =>
    useMutation({
        ...adminSendTestMailMutation(),
        onSuccess: () =>
            toast.success('Mail settings tested', {
                description: 'Mail settings have been saved and a test email has been sent to your account.',
            }),
        onError: (error) => notifyHttpError(error, 'Unable to test mail settings'),
    });

export const useUpdateAdminAdvancedSettings = () => {
    const queryClient = useQueryClient();

    return useMutation({
        ...adminUpdateAdvancedSettingsMutation(),
        onSuccess: async (_data, { body }) => {
            setSiteSettingsQueryData(queryClient, (settings) => ({
                ...settings,
                recaptcha: {
                    enabled: body['recaptcha:enabled'] === 'true',
                    siteKey: body['recaptcha:website_key'],
                },
            }));
            await queryClient.invalidateQueries({ queryKey: adminGetSettingsQueryKey() });
            const notification = adminSettingsUpdateToast('Advanced');

            toast.success(notification.title, { description: notification.description });
        },
        onError: (error) => notifyHttpError(error, 'Unable to update advanced settings'),
    });
};

export interface CloudflareSettingsStatus {
    enabled: boolean;
    configured: boolean;
    tokenConfigured: boolean;
    zoneId: string | null;
    zoneName: string | null;
    gameTarget: string | null;
    source: string;
    warnings: string[];
}

const toCloudflareStatus = (data: {
    enabled?: boolean;
    configured?: boolean;
    token_configured?: boolean;
    zone_id?: string | null;
    zone_name?: string | null;
    game_target?: string | null;
    source?: string;
    warnings?: unknown[];
}): CloudflareSettingsStatus => ({
    enabled: data.enabled ?? false,
    configured: data.configured ?? false,
    tokenConfigured: data.token_configured ?? false,
    zoneId: data.zone_id ?? null,
    zoneName: data.zone_name ?? null,
    gameTarget: data.game_target ?? null,
    source: data.source ?? 'none',
    warnings: (data.warnings ?? []) as string[],
});

export const useCloudflareSettings = () =>
    useQuery({
        ...adminGetCloudflareSubdomainSettingsOptions(),
        select: toCloudflareStatus,
    });

export interface CloudflareSettingsInput {
    enabled: boolean;
    apiToken: string;
    clearToken?: boolean;
    zoneId: string;
    zoneName: string;
    gameTarget: string;
}

export const useUpdateCloudflareSettings = () => {
    const queryClient = useQueryClient();

    return useMutation({
        ...adminUpdateCloudflareSubdomainSettingsMutation(),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: adminGetCloudflareSubdomainSettingsQueryKey() });
            toast.success('Subdomain settings saved');
        },
        onError: (error) => notifyHttpError(error, 'Unable to save subdomain settings'),
    });
};

export const cloudflareSettingsBody = (values: CloudflareSettingsInput) => ({
    enabled: values.enabled,
    // Blank keeps the stored token; the token is never sent back to the UI.
    api_token: values.apiToken.trim() === '' ? undefined : values.apiToken.trim(),
    clear_token: values.clearToken ?? false,
    zone_id: values.zoneId.trim(),
    zone_name: values.zoneName.trim().toLowerCase(),
    game_target: values.gameTarget.trim().toLowerCase(),
});

export const useTestCloudflareSettings = () =>
    useMutation({
        ...adminTestCloudflareSubdomainSettingsMutation(),
        onError: (error) => notifyHttpError(error, 'Cloudflare test failed'),
    });
