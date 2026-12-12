import { Puzzle } from 'lucide-react';
import { CatalogPage } from './CatalogPage';

export default function PluginsPage() {
    return (
        <CatalogPage
            type='plugin'
            noun='plugins'
            label='Minecraft plugins'
            title='Plugins'
            icon={Puzzle}
            defaultLoader='paper'
            loaders={[
                { value: 'paper', label: 'Paper' },
                { value: 'purpur', label: 'Purpur' },
                { value: 'folia', label: 'Folia' },
                { value: 'spigot', label: 'Spigot' },
                { value: 'velocity', label: 'Velocity' },
                { value: 'waterfall', label: 'Waterfall' },
                { value: 'bungeecord', label: 'BungeeCord' },
            ]}
            notice='Live Modrinth catalog. Installs download the real jar into your plugins folder — restart the server to apply.'
        />
    );
}
