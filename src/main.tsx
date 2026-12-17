import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

export interface DeferredBeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __fgoldMounted?: boolean;
    __fgoldPauseAutoReload?: boolean;
    __fgoldPendingSwReload?: boolean;
    __fgoldFlushPendingSwReload?: () => void;
    __fgoldDeferredInstallPrompt?: DeferredBeforeInstallPromptEvent | null;
    __fgoldEarlyPromptBound?: boolean;
  }
}

if (typeof window !== 'undefined') {
  if (!window.__fgoldEarlyPromptBound) {
    window.__fgoldEarlyPromptBound = true;
    window.addEventListener('beforeinstallprompt', (event: Event) => {
      event.preventDefault();
      window.__fgoldDeferredInstallPrompt = event as DeferredBeforeInstallPromptEvent;
      window.dispatchEvent(new Event('fgold:installprompt-ready'));
    });

    window.addEventListener('appinstalled', () => {
      window.__fgoldDeferredInstallPrompt = null;
    });
  } else if (window.__fgoldDeferredInstallPrompt) {
    window.dispatchEvent(new Event('fgold:installprompt-ready'));
  }
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let lastSwUpdateCheckAt = 0;
    let swRegistration: ServiceWorkerRegistration | undefined;
    let reloading = false;

    const tryReloadForAppUpdate = () => {
      if (reloading || !window.__fgoldPendingSwReload) return;
      if (window.__fgoldPauseAutoReload) return;
      reloading = true;
      window.__fgoldPendingSwReload = false;
      window.location.reload();
    };

    window.__fgoldFlushPendingSwReload = tryReloadForAppUpdate;

    const checkForSwUpdate = (force = false) => {
      if (!swRegistration) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      if (!force && now - lastSwUpdateCheckAt < 15000) return;
      lastSwUpdateCheckAt = now;
      swRegistration.update().catch(() => {});
    };

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      window.__fgoldPendingSwReload = true;
      tryReloadForAppUpdate();
    });

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        swRegistration = registration;
        if (!registration) return;

        const handleResume = () => {
          if (document.visibilityState === 'visible') {
            checkForSwUpdate(false);
          }
        };

        document.addEventListener('visibilitychange', handleResume);
        window.addEventListener('focus', () => checkForSwUpdate(false));
        window.addEventListener('pageshow', () => checkForSwUpdate(false));
        window.addEventListener('online', () => checkForSwUpdate(true));
        window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            checkForSwUpdate(false);
          }
        }, 60 * 1000);
      },
    });
  } else {
    // Dev mode: clear any leftover Workbox dev-sw.js workers and register /sw.js (with offline cache + Web Push) without auto-reloading
    void (async () => {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        let hasRootSw = false;
        for (const reg of regs) {
          const scriptUrl =
            reg.active?.scriptURL ||
            reg.waiting?.scriptURL ||
            reg.installing?.scriptURL ||
            '';
          if (scriptUrl.includes('dev-sw')) {
            await reg.unregister().catch(() => {});
          } else if (
            reg.scope === `${window.location.origin}/` &&
            scriptUrl.endsWith('/sw.js')
          ) {
            hasRootSw = true;
            void reg.update().catch(() => {});
          }
        }
        if (!hasRootSw) {
          await navigator.serviceWorker
            .register('/sw.js', { scope: '/', updateViaCache: 'none' })
            .catch(() => {});
        }
      } catch {
        // Ignore ServiceWorker restrictions in preview frames
      }
    })();
  }
}

if (typeof window !== 'undefined') {
  window.__fgoldMounted = true;
  window.setTimeout(() => {
    try {
      window.sessionStorage.removeItem('fgold_boot_retries');
    } catch {
      // Ignore storage access errors
    }
  }, 3000);

  let lastKeepaliveAt = Date.now();
  const pingServerKeepalive = (force = false) => {
    if (document.visibilityState !== 'visible') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const now = Date.now();
    if (!force && now - lastKeepaliveAt < 90_000) return;
    lastKeepaliveAt = now;
    fetch(`/api/health?_=${now}`, {
      cache: 'no-store',
      credentials: 'same-origin',
      keepalive: true,
    }).catch(() => {});
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      pingServerKeepalive(false);
    }
  });
  window.addEventListener('online', () => {
    pingServerKeepalive(true);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => {
          const syncReg = reg as ServiceWorkerRegistration & {
            sync?: { register: (tag: string) => Promise<void> };
          };
          return syncReg.sync?.register('fgold-offline-sync');
        })
        .catch(() => {});
    }
  });
  window.setInterval(() => pingServerKeepalive(false), 3.5 * 60 * 1000);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then(async (reg) => {
        const periodicReg = reg as ServiceWorkerRegistration & {
          periodicSync?: {
            register: (tag: string, options?: { minInterval?: number }) => Promise<void>;
          };
        };
        if (!periodicReg.periodicSync) return;
        try {
          if (navigator.permissions && navigator.permissions.query) {
            const status = await navigator.permissions.query({
              name: 'periodic-background-sync' as PermissionName,
            });
            if (status.state !== 'granted') return;
          }
          await periodicReg.periodicSync.register('fgold-catalog-refresh', {
            minInterval: 12 * 60 * 60 * 1000,
          });
        } catch {
          // Periodic background sync is optional and browser-dependent
        }
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
