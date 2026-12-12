import { toast } from 'sonner';

/**
 * Register the Hostimet service worker (public/sw.js) in production only.
 *
 * Update flow: when a new worker finishes installing while an old one
 * controls the page, the user gets a prompt instead of a silent swap.
 * Accepting posts SKIP_WAITING to the waiting worker and reloads once it
 * takes control, so the panel never runs a half-updated shell.
 */
export function registerServiceWorker(): void {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
        return;
    }

    let reloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!reloading) {
            reloading = true;
            window.location.reload();
        }
    });

    const promptUpdate = (registration: ServiceWorkerRegistration, worker: ServiceWorker) => {
        toast.info('A new Hostimet version is ready.', {
            duration: Infinity,
            action: {
                label: 'Reload',
                onClick: () => {
                    (registration.waiting ?? worker).postMessage({ type: 'SKIP_WAITING' });
                },
            },
        });
    };

    const watchRegistration = (registration: ServiceWorkerRegistration) => {
        registration.addEventListener('updatefound', () => {
            const worker = registration.installing;

            if (!worker) {
                return;
            }

            worker.addEventListener('statechange', () => {
                if (worker.state === 'installed' && navigator.serviceWorker.controller) {
                    promptUpdate(registration, worker);
                }
            });
        });
    };

    window.addEventListener('load', () => {
        void navigator.serviceWorker
            .register('/sw.js', { scope: '/' })
            .then(watchRegistration)
            .catch(() => {
                // The panel works without the service worker; a failed
                // registration (e.g. plain HTTP) must never break it.
            });
    });
}
