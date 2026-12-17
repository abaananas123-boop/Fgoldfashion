import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        useCredentials: true,
        includeAssets: [
          'robots.txt',
          'app-logo.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'favicon.ico',
        ],
        manifest: {
          id: '/',
          name: 'F. Gold & Fashion',
          short_name: 'F. Gold',
          description:
            'Shop botanical skincare, curated boutique bags, artificial kundan jewellery, baby garments, western and eastern dresses at F. Gold & Fashion.',
          lang: 'en-US',
          dir: 'ltr',
          theme_color: '#6D2932',
          background_color: '#FFFFFF',
          display: 'standalone',
          display_override: ['tabbed', 'window-controls-overlay', 'standalone', 'minimal-ui'],
          tab_strip: {
            home_tab: {
              scope_patterns: [{ pathname: '/' }],
            },
            new_tab_button: {
              url: '/?category=All#catalog',
            },
          },
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['shopping', 'lifestyle', 'fashion'],
          iarc_rating_id: 'e84b072d-71b3-4d3e-86ae-31a8ce4e53b7',
          prefer_related_applications: false,
          related_applications: [
            {
              platform: 'play',
              url: 'https://play.google.com/store/apps/details?id=com.fgoldfashion.store',
              id: 'com.fgoldfashion.store',
            },
          ],
          scope_extensions: [
            { type: 'origin', origin: 'https://mega-timer-dwk2q.firebaseapp.com' },
            {
              type: 'origin',
              origin: 'https://ais-pre-bc5yzieuvqzuemmn6p6nfm-1007510665700.asia-east1.run.app',
            },
          ],
          launch_handler: {
            client_mode: ['focus-existing', 'auto'],
          },
          edge_side_panel: {
            preferred_width: 480,
          },
          note_taking: {
            new_note_url: '/?note=new',
          },
          share_target: {
            action: '/',
            method: 'GET',
            params: {
              title: 'share_title',
              text: 'share_text',
              url: 'share_url',
            },
          },
          protocol_handlers: [
            {
              protocol: 'web+fgold',
              url: '/?link=%s',
            },
            {
              protocol: 'mailto',
              url: '/?mailto=%s',
            },
          ],
          file_handlers: [
            {
              action: '/',
              accept: {
                'application/json': ['.fgold', '.json'],
              },
            },
          ],
          shortcuts: [
            {
              name: 'Browse Catalog',
              short_name: 'Catalog',
              description: 'Explore all departments and new arrivals',
              url: '/?category=All#catalog',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Flash Sale Deals',
              short_name: 'Deals',
              description: 'Shop featured boutique deals and seasonal drops',
              url: '/#flash-sale',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'My Account & Orders',
              short_name: 'Orders',
              description: 'Track orders, wishlist, and saved store details',
              url: '/?view=account#account',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Shopping Bag',
              short_name: 'Bag',
              description: 'Open your shopping bag and checkout',
              url: '/?view=cart',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
          screenshots: [
            {
              src: '/pwa-screenshot-wide-1.png',
              sizes: '1280x720',
              type: 'image/png',
              form_factor: 'wide',
              label: 'F. Gold & Fashion — All-Department Storefront',
            },
            {
              src: '/pwa-screenshot-wide-2.png',
              sizes: '1280x720',
              type: 'image/png',
              form_factor: 'wide',
              label: 'F. Gold & Fashion — Curated Collections & Deals',
            },
            {
              src: '/pwa-screenshot-narrow-1.png',
              sizes: '720x1280',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'F. Gold & Fashion — Mobile Storefront & Dresses',
            },
            {
              src: '/pwa-screenshot-narrow-2.png',
              sizes: '720x1280',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'F. Gold & Fashion — Artificial Jewellery & Accessories',
            },
          ],
          widgets: [
            {
              name: 'F. Gold & Fashion Highlights',
              short_name: 'F. Gold',
              description: 'Quick boutique highlights and direct store access.',
              tag: 'fgold-highlights',
              template: 'fgold-highlights',
              ms_ac_template: '/api/pwa/widget-template.json',
              data: '/api/pwa/widget-data.json',
              type: 'application/json',
              screenshots: [
                {
                  src: '/pwa-screenshot-wide-1.png',
                  sizes: '1280x720',
                  label: 'F. Gold & Fashion Storefront Widget',
                },
              ],
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
              auth: false,
              update: 86400,
            },
          ],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        } as Record<string, unknown>,
        workbox: {
          importScripts: ['/sw-push.js'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**', '**/uploads/**', '**/pwa-screenshot-*.png'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/uploads\//,
            /^\/__\//,
            /^\/robots\.txt$/i,
            /^\/sitemap\.xml$/i,
            /^\/s\//,
          ],
          runtimeCaching: [
            {
              urlPattern: /^\/(?:api\/)?manifest\.webmanifest/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'pwa-manifest-cache',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 60 * 60 * 24 * 7,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^\/api\/pwa\/(?:icon|badge)\//i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'pwa-icons-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^\/src\/assets\/images\//i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'store-static-images',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: ({ url, request }) =>
                url.pathname.startsWith('/api/media/c/') &&
                !request.headers.has('range'),
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'cloud-media-cache',
                expiration: {
                  maxEntries: 120,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'classic',
        },
      }),
      {
        name: 'pwa-html-dedupe',
        enforce: 'post',
        transformIndexHtml: {
          order: 'post',
          handler(html: string): string {
            let manifestSeen = false;
            return html
              .replace(/<link\b[^>]*rel=["']manifest["'][^>]*>\s*/gi, (match) => {
                if (manifestSeen) return '';
                manifestSeen = true;
                return match;
              })
              .replace(
                /<script\s+id=["']vite-plugin-pwa:register-dev-sw["'][^>]*>[\s\S]*?<\/script>\s*/gi,
                ''
              );
          },
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react-dom/') || id.includes('node_modules/react/')) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/firebase/') || id.includes('node_modules/@firebase/')) {
              return 'vendor-firebase';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
