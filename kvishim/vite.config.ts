import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// משחק נפרד באותו אתר: /metakhnen/kvishim/, עם manifest ו-service worker משלו
const BASE = '/metakhnen/kvishim/';
const icon = (n: string) => '../' + n;

export default defineConfig({
  root: __dirname,
  base: BASE,
  publicDir: false,
  build: { outDir: '../dist/kvishim', emptyOutDir: true },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'כבישים ופקקים', short_name: 'כבישים', description: 'משחק תכנון כבישים ורכבות על מפות אמיתיות',
        id: BASE, lang: 'he', dir: 'rtl', start_url: BASE, scope: BASE, display: 'standalone', background_color: '#fafafa', theme_color: '#fafafa',
        icons: [
          { src: icon('icon-192.png'), sizes: '192x192', type: 'image/png' },
          { src: icon('icon-512.png'), sizes: '512x512', type: 'image/png' },
          { src: icon('icon-maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html}'], navigateFallback: BASE + 'index.html' },
    }),
  ],
});
