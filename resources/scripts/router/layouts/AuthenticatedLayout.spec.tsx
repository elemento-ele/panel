/** @vitest-environment jsdom */
import { act, cleanup, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import {
    createMemoryHistory,
    createRootRoute,
    createRoute,
    createRouter,
    Outlet,
    RouterProvider,
} from '@tanstack/react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { currentUserQueryKey } from '@/api/account/queries';
import { serverResourceUsageQueryOptions } from '@/api/account/servers/queries';
import { queryClient } from '@/api/queryClient';
import { serverQueryOptions } from '@/api/server/queries';
import { siteSettingsQueryKey } from '@/api/settings/queries';
import { publishAreaNav } from '@/router/nav';
import type { SdkServerResources } from '@/sdk/server';
import { createTestServer } from '@/sdk/testing';
import AuthenticatedLayout from './AuthenticatedLayout';

beforeAll(() => {
    vi.stubGlobal(
        'ResizeObserver',
        class {
            observe() {}
            disconnect() {}
        }
    );
    publishAreaNav('server', [
        { segment: '', label: 'Console', exact: true, icon: 'square-terminal', group: 'General' },
        { segment: 'files', label: 'Files', permission: 'file.*', icon: 'folder', group: 'Management' },
    ]);
});

afterEach(() => {
    cleanup();
    queryClient.clear();
});

/**
 * Regression: the app shell's sidebar renders `server.power` outside the routed server page.
 * The production tree (authenticated layout around the server route, no test-host provider)
 * must supply the server store above the shell, or opening a server crashes with
 * "ServerContext.Provider is missing from the component tree."
 */
describe('AuthenticatedLayout', () => {
    it('renders the sidebar power buttons on a server route', async () => {
        const server = createTestServer({ identifier: 'a1b2c3d4', name: 'Survival' });

        queryClient.setQueryData(currentUserQueryKey, {
            uuid: 'test-user',
            username: 'Alex',
            email: 'alex@example.test',
            language: 'en',
            rootAdmin: false,
            useTotp: false,
            createdAt: new Date(0),
            updatedAt: new Date(0),
        });
        queryClient.setQueryData(siteSettingsQueryKey, {
            name: 'Hostimet',
            logo: null,
            locale: 'en',
            userAvatarsEnabled: false,
            recaptcha: { enabled: false, siteKey: '' },
        });
        queryClient.setQueryData(serverQueryOptions(server.attributes.identifier).queryKey, server);
        queryClient.setQueryData(serverResourceUsageQueryOptions(server.attributes.uuid).queryKey, {
            object: 'stats',
            attributes: { current_state: 'running' },
        } as SdkServerResources);

        const root = createRootRoute({ component: Outlet });
        const authenticated = createRoute({
            getParentRoute: () => root,
            id: 'authenticated',
            component: AuthenticatedLayout,
        });
        const serverRoute = createRoute({
            getParentRoute: () => authenticated,
            path: 'server/$id',
            component: Outlet,
        });
        const consoleRoute = createRoute({
            getParentRoute: () => serverRoute,
            path: '/',
            component: () => <p>Console page</p>,
        });
        const router = createRouter({
            routeTree: root.addChildren([authenticated.addChildren([serverRoute.addChildren([consoleRoute])])]),
            history: createMemoryHistory({ initialEntries: ['/server/a1b2c3d4'] }),
        });

        await act(async () => {
            render(
                <QueryClientProvider client={queryClient}>
                    <RouterProvider router={router} />
                </QueryClientProvider>
            );
        });

        expect(await screen.findByText('Console page')).toBeInTheDocument();
        expect(screen.getByText('Survival')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Restart' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
        expect(screen.queryByText(/ServerContext\.Provider is missing/)).not.toBeInTheDocument();
    });
});
