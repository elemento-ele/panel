import { Map } from 'lucide-react';
import { BrowseShell, MinecraftPage } from './MinecraftShell';

export default function WorldsPage() {
    return (
        <MinecraftPage label='Minecraft worlds' title='Worlds' icon={Map}>
            <BrowseShell
                noun='worlds'
                installedLabel='Installed worlds'
                notice='The world installer is not enabled on this panel yet. Upload a world folder in Files to use a custom map.'
            />
        </MinecraftPage>
    );
}
