import { Puzzle } from 'lucide-react';
import { BrowseShell, MinecraftPage } from './MinecraftShell';

export default function PluginsPage() {
    return (
        <MinecraftPage label='Minecraft plugins' title='Plugins' icon={Puzzle}>
            <BrowseShell
                noun='plugins'
                installedLabel='Installed plugins'
                notice='The plugin installer is not enabled on this panel yet. Upload plugin jars to the plugins folder in Files for now.'
            />
        </MinecraftPage>
    );
}
