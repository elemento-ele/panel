import { Database } from 'lucide-react';
import { CatalogPage } from './CatalogPage';

export default function DatapacksPage() {
    return (
        <CatalogPage
            type='datapack'
            noun='datapacks'
            label='Minecraft datapacks'
            title='Datapacks'
            icon={Database}
            defaultLoader=''
            loaders={[]}
            notice='Live Modrinth catalog. Installs download the real datapack zip into your world datapacks folder (from level-name in server.properties) — run /reload or restart to apply.'
        />
    );
}
