/* Storefront Web Push & Offline-Safe Service Worker (v11) */

var IS_WORKBOX_IMPORT = typeof self.define === 'function';
var DEV_SHELL_CACHE = 'fgold-shell-v10';
var DEV_RUNTIME_CACHE = 'fgold-runtime-v10';

if (!IS_WORKBOX_IMPORT) {
  function isStorefrontHtmlText(text) {
    if (typeof text !== 'string' || !text) return false;
    return (
      text.indexOf('id="root"') !== -1 &&
      text.indexOf('Please wait while your application starts') === -1 &&
      text.indexOf('__cookie_check') === -1
    );
  }

  function isValidStorefrontHtmlResponse(resp) {
    if (!resp || !resp.ok || resp.status !== 200) {
      return Promise.resolve(false);
    }
    var contentType = (resp.headers && resp.headers.get('content-type')) || '';
    if (contentType.toLowerCase().indexOf('text/html') === -1) {
      return Promise.resolve(false);
    }
    try {
      return resp
        .clone()
        .text()
        .then(function (html) {
          return isStorefrontHtmlText(html);
        })
        .catch(function () {
          return false;
        });
    } catch {
      return Promise.resolve(false);
    }
  }

  function isValidAssetResponse(resp, url) {
    if (!resp || !resp.ok || resp.status !== 200) return false;
    var contentType = (resp.headers && resp.headers.get('content-type')) || '';
    var ctLower = contentType.toLowerCase();
    // Never cache Cloud Run / AI Studio HTML proxy splash screens under asset or manifest URLs
    if (ctLower.indexOf('text/html') !== -1) {
      return false;
    }
    if (
      url &&
      (url.pathname === '/api/manifest.webmanifest' || url.pathname === '/manifest.webmanifest')
    ) {
      return ctLower.indexOf('json') !== -1 || ctLower.indexOf('manifest') !== -1;
    }
    return true;
  }

  // Promote immediately with zero network blocking so any older cached worker is replaced cleanly
  self.addEventListener('install', function (event) {
    event.waitUntil(self.skipWaiting());
  });

  self.addEventListener('activate', function (event) {
    event.waitUntil(
      caches
        .keys()
        .then(function (keys) {
          return Promise.all(
            keys
              .filter(function (key) {
                return (
                  key.indexOf('fgold-') === 0 &&
                  key !== DEV_SHELL_CACHE &&
                  key !== DEV_RUNTIME_CACHE
                );
              })
              .map(function (key) {
                return caches.delete(key);
              })
          );
        })
        .catch(function () {
          return null;
        })
        .then(function () {
          return self.clients.claim();
        })
        .then(function () {
          // Silently warm offline storefront shell & core PWA assets in background
          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return null;
          }
          var warmShell = fetch('/', { cache: 'no-cache', credentials: 'same-origin' })
            .then(function (resp) {
              return isValidStorefrontHtmlResponse(resp).then(function (valid) {
                if (!valid) return null;
                return caches.open(DEV_SHELL_CACHE).then(function (cache) {
                  return cache.put('/', resp);
                });
              });
            })
            .catch(function () {
              return null;
            });
          var coreAssets = [
            '/manifest.webmanifest',
            '/pwa-192x192.png',
            '/pwa-512x512.png',
            '/apple-touch-icon.png',
            '/app-logo.png',
          ];
          var warmAssets = caches
            .open(DEV_RUNTIME_CACHE)
            .then(function (cache) {
              return Promise.allSettled(
                coreAssets.map(function (assetPath) {
                  return fetch(assetPath, { cache: 'no-cache', credentials: 'same-origin' })
                    .then(function (resp) {
                      var assetUrl = new URL(assetPath, self.location.origin);
                      if (isValidAssetResponse(resp, assetUrl)) {
                        return cache.put(assetPath, resp);
                      }
                      return null;
                    })
                    .catch(function () {
                      return null;
                    });
                })
              );
            })
            .catch(function () {
              return null;
            });
          return Promise.all([warmShell, warmAssets]);
        })
    );
  });

  function shouldBypassDevSw(request, url) {
    if (request.method !== 'GET') return true;
    if (request.headers && request.headers.has('range')) return true;

    if (url.origin !== self.location.origin) {
      return (
        url.hostname !== 'fonts.googleapis.com' &&
        url.hostname !== 'fonts.gstatic.com'
      );
    }

    var p = url.pathname;
    if (
      p.indexOf('/@vite/') === 0 ||
      p.indexOf('/@react-refresh') === 0 ||
      p.indexOf('/@id/') === 0 ||
      p.indexOf('/@fs/') === 0 ||
      p.indexOf('/node_modules/') === 0 ||
      p.indexOf('/__/') === 0 ||
      p.indexOf('/uploads/') === 0 ||
      p === '/sw.js' ||
      p === '/sw-push.js'
    ) {
      return true;
    }

    if (p.indexOf('/src/') === 0 && p.indexOf('/src/assets/images/') !== 0) {
      return true;
    }

    if (
      p.indexOf('/api/') === 0 &&
      p !== '/api/manifest.webmanifest' &&
      p.indexOf('/api/pwa/') !== 0 &&
      p.indexOf('/api/media/c/') !== 0
    ) {
      return true;
    }

    return false;
  }

  function isPwaStaticOrMediaAsset(url) {
    if (url.origin !== self.location.origin) {
      return (
        url.hostname === 'fonts.googleapis.com' ||
        url.hostname === 'fonts.gstatic.com'
      );
    }
    var p = url.pathname;
    return (
      p === '/api/manifest.webmanifest' ||
      p === '/manifest.webmanifest' ||
      p.indexOf('/api/pwa/') === 0 ||
      p.indexOf('/api/media/c/') === 0 ||
      p.indexOf('/src/assets/images/') === 0 ||
      p === '/app-logo.png' ||
      p === '/apple-touch-icon.png' ||
      p === '/favicon.ico' ||
      p.indexOf('/pwa-') === 0
    );
  }

  self.addEventListener('fetch', function (event) {
    var req = event.request;
    var url;
    try {
      url = new URL(req.url);
    } catch {
      return;
    }

    if (shouldBypassDevSw(req, url)) {
      return;
    }

    // Never intercept online navigations — let the browser/WebView navigate natively
    // without proxy redirect conflicts, timeouts, or intermediate wakeup cards.
    if (req.mode === 'navigate') {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        return;
      }
      event.respondWith(
        caches
          .match('/')
          .then(function (cachedHome) {
            return cachedHome || caches.match('/index.html');
          })
          .then(function (cachedDoc) {
            return cachedDoc || fetch(req);
          })
      );
      return;
    }

    if (url.pathname === '/api/manifest.webmanifest' || url.pathname === '/manifest.webmanifest') {
      event.respondWith(
        fetch(req)
          .then(function (resp) {
            if (isValidAssetResponse(resp, url)) {
              var clone = resp.clone();
              caches
                .open(DEV_RUNTIME_CACHE)
                .then(function (cache) {
                  return cache.put(req, clone);
                })
                .catch(function () {});
              return resp;
            }
            return caches.match(req).then(function (cached) {
              return cached || caches.match('/api/manifest.webmanifest') || resp;
            });
          })
          .catch(function () {
            return caches.match(req).then(function (cached) {
              return cached || caches.match('/api/manifest.webmanifest');
            });
          })
      );
      return;
    }

    if (isPwaStaticOrMediaAsset(url)) {
      event.respondWith(
        caches.open(DEV_RUNTIME_CACHE).then(function (cache) {
          return cache.match(req).then(function (cached) {
            var networkFetch = fetch(req)
              .then(function (resp) {
                if (isValidAssetResponse(resp, url)) {
                  cache.put(req, resp.clone()).catch(function () {});
                }
                return resp;
              })
              .catch(function () {
                return cached;
              });
            return cached || networkFetch;
          });
        })
      );
    }
  });
}

function isSafeTargetUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '/';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (
      parsed.origin === self.location.origin &&
      (parsed.protocol === 'https:' || parsed.protocol === 'http:')
    ) {
      return parsed.pathname + parsed.search + parsed.hash;
    }
  } catch {
    // fallback safely
  }
  return '/';
}

self.addEventListener('push', function (event) {
  let payload = {
    title: 'f. Gold & fashion',
    body: 'New arrivals & updates are now live in store.',
    icon: '/api/pwa/icon/192.png',
    badge: '/api/pwa/badge/96.png',
    url: '/',
    tag: 'fgold-' + Date.now(),
    timestamp: Date.now(),
    actionTitle: 'Shop Now',
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...payload,
          ...parsed,
        };
      }
    }
  } catch {
    try {
      const textBody = event.data ? event.data.text() : '';
      if (textBody) {
        payload.body = textBody;
      }
    } catch {
      // keep default payload
    }
  }

  const title = String(payload.title || 'f. Gold & fashion');
  const targetUrl = isSafeTargetUrl(payload.url);
  const tag = String(payload.tag || 'fgold-' + Date.now());
  const icon = String(payload.icon || '/api/pwa/icon/192.png');
  const badge = String(payload.badge || '/api/pwa/badge/96.png');

  const coreOptions = {
    body: String(payload.body || ''),
    icon: icon,
    badge: badge,
    tag: tag,
    renotify: true,
    silent: false,
    requireInteraction: false,
    timestamp:
      typeof payload.timestamp === 'number' && Number.isFinite(payload.timestamp)
        ? payload.timestamp
        : Date.now(),
    vibrate: [200, 100, 200],
    data: {
      url: targetUrl,
    },
  };

  const fullOptions = {
    ...coreOptions,
    actions: [
      {
        action: 'open',
        title: String(payload.actionTitle || 'Shop Now').slice(0, 24),
      },
    ],
  };

  if (payload.image && typeof payload.image === 'string') {
    fullOptions.image = payload.image;
  }

  event.waitUntil(
    self.registration.showNotification(title, fullOptions).catch(function () {
      return self.registration.showNotification(title, coreOptions);
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const targetPath = isSafeTargetUrl(
    event.notification && event.notification.data
      ? event.notification.data.url
      : '/'
  );
  const fullTargetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        for (let i = 0; i < clientList.length; i += 1) {
          const client = clientList[i];
          if (client.url && client.url.startsWith(self.location.origin)) {
            if ('focus' in client) {
              return client.focus().then(function () {
                if ('navigate' in client) {
                  return client.navigate(fullTargetUrl).catch(function () {
                    return client;
                  });
                }
                return client;
              });
            }
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(fullTargetUrl);
        }
        return null;
      })
  );
});

self.addEventListener('sync', function (event) {
  if (!event || (event.tag && event.tag.indexOf('fgold') !== 0 && event.tag !== 'sync-storefront')) {
    return;
  }
  event.waitUntil(
    Promise.allSettled([
      fetch('/api/health', { cache: 'no-store', credentials: 'same-origin' }),
      fetch('/manifest.webmanifest', { cache: 'no-cache', credentials: 'same-origin' }),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
        clients.forEach(function (client) {
          client.postMessage({ type: 'FGOLD_BACKGROUND_SYNC_COMPLETE', tag: event.tag || 'fgold-offline-sync' });
        });
      }),
    ])
  );
});

self.addEventListener('periodicsync', function (event) {
  if (event && event.tag && event.tag !== 'fgold-catalog-refresh') {
    return;
  }
  event.waitUntil(
    Promise.allSettled([
      fetch('/manifest.webmanifest', { cache: 'no-cache', credentials: 'same-origin' }),
      fetch('/api/pwa/widget-data.json', { cache: 'no-cache', credentials: 'same-origin' }),
      fetch('/api/push/latest', { cache: 'no-cache', credentials: 'same-origin' }),
    ])
  );
});

