import { FlaskConical } from 'lucide-react';
import { CatalogPage } from './CatalogPage';

export default function ModpacksPage() {
    return (
        <CatalogPage
            type='modpack'
            noun='modpacks'
            label='Minecraft modpacks'
            title='Modpacks'
            icon={FlaskConical}
            defaultLoader=''
            loaders={[
                { value: 'fabric', label: 'Fabric' },
                { value: 'quilt', label: 'Quilt' },
                { value: 'forge', label: 'Forge' },
                { value: 'neoforge', label: 'NeoForge' },
            ]}
            notice='Live Modrinth catalog. Installing a pack replaces your mods folder (backup first) and downloads its real server files. The loader jar is not inside the pack — match it from Versions or your egg.'
        />
    );
}
