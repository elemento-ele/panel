import { Outlet } from '@tanstack/react-router';
import { ServerContext } from '@/state/server/context';
import { View } from '@/views/View';

/**
 * The authenticated shell. The server store provider lives here, above `layout.app`, because the
 * shell's sidebar renders server views (the power buttons) next to the routed server page: both
 * must share the one store the server area's websocket handler fills. ServerLayout clears the
 * store when the server route is left or switched, so no state leaks between servers.
 */
export default function AuthenticatedLayout() {
    return (
        <ServerContext.Provider>
            <View name='layout.app'>
                <Outlet />
            </View>
        </ServerContext.Provider>
    );
}
