import { FlaskConical } from 'lucide-react';
import { BrowseShell, MinecraftPage } from './MinecraftShell';

export default function ModpacksPage() {
    return (
        <MinecraftPage label='Minecraft modpacks' title='Modpacks' icon={FlaskConical}>
            <BrowseShell
                noun='modpacks'
                installedLabel='Installed modpacks'
                notice='The modpack installer is not enabled on this panel yet, so no catalog is loaded and nothing can be installed from here.'
            />
        </MinecraftPage>
    );
}
