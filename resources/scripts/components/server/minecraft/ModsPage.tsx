import { Blocks } from 'lucide-react';
import { CatalogPage } from './CatalogPage';

export default function ModsPage() {
    return (
        <CatalogPage
            type='mod'
            noun='mods'
            label='Minecraft mods'
            title='Mods'
            icon={Blocks}
            defaultLoader='fabric'
            loaders={[
                { value: 'fabric', label: 'Fabric' },
                { value: 'quilt', label: 'Quilt' },
                { value: 'forge', label: 'Forge' },
                { value: 'neoforge', label: 'NeoForge' },
            ]}
            notice='Live Modrinth catalog. Client-only mods are blocked; installs download the real jar into your mods folder — restart the server to apply.'
        />
    );
}
