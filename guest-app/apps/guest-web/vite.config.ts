import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/stayx-icon.svg', 'icons/stayx-192.png', 'icons/stayx-512.png'],
      manifest: {
        name: 'StayX — Digital Guest Services Portal',
        short_name: 'StayX',
        description: 'Mobile-first hotel guest services, in-room dining, housekeeping, maintenance, SOS & reception chat.',
        theme_color: '#102338',
        background_color: '#0F1B29',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icons/stayx-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/stayx-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,jpeg,webp,woff2}'],
        // Never cache live API mutations/responses — ordering requires active connectivity
        navigateFallbackDenylist: [/^\/api\//, /^\/socket\.io\//],
        runtimeCaching: [
          {
            urlPattern: /^\/api\/.*/,
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            if (!req.headers['x-forwarded-proto']) {
              proxyReq.setHeader('x-forwarded-proto', 'http');
            }
            if (req.headers.host && !req.headers['x-forwarded-host']) {
              proxyReq.setHeader('x-forwarded-host', req.headers.host);
            }
          });
        },
      },
      '/socket.io': {
        target: 'http://127.0.0.1:4000',
        ws: true,
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq, req) => {
            if (!req.headers['x-forwarded-proto']) {
              proxyReq.setHeader('x-forwarded-proto', 'http');
            }
            if (req.headers.host && !req.headers['x-forwarded-host']) {
              proxyReq.setHeader('x-forwarded-host', req.headers.host);
            }
          });
          proxy.on('proxyReqWs', (proxyReq, req) => {
            if (!req.headers['x-forwarded-proto']) {
              proxyReq.setHeader('x-forwarded-proto', 'http');
            }
            if (req.headers.host && !req.headers['x-forwarded-host']) {
              proxyReq.setHeader('x-forwarded-host', req.headers.host);
            }
          });
        },
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: true,
  },
});
