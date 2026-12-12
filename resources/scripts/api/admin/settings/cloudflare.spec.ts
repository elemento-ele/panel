import { describe, expect, it } from 'vitest';
import { cloudflareSettingsBody } from '@/api/admin/settings/queries';

describe('cloudflareSettingsBody', () => {
    it('omits a blank token so the stored one is kept', () => {
        const body = cloudflareSettingsBody({
            enabled: true,
            apiToken: '  ',
            zoneId: ' zone123 ',
            zoneName: 'Example.COM',
            gameTarget: 'Node.Example.com',
        });

        expect(body.api_token).toBeUndefined();
        expect(body).toMatchObject({
            enabled: true,
            zone_id: 'zone123',
            zone_name: 'example.com',
            game_target: 'node.example.com',
        });
    });

    it('sends a newly entered token once, trimmed', () => {
        const body = cloudflareSettingsBody({
            enabled: false,
            apiToken: ' cfut_new_token ',
            zoneId: '',
            zoneName: '',
            gameTarget: '',
        });

        expect(body.api_token).toBe('cfut_new_token');
        expect(body.clear_token).toBe(false);
    });
});
