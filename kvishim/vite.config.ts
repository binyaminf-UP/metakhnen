import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// משחק נפרד באותו אתר: /metakhnen/kvishim/, עם manifest ו-service worker משלו
const BASE = '/metakhnen/kvishim/';
const URL_ = 'https://binyaminf-up.github.io' + BASE;
const TITLE = 'כבישים ופקקים', TEXT = 'משחק תכנון כבישים ורכבות על מפות סכמטיות של אזורים אמיתיים';
const meta = (o: Record<string, string>) => ({ tag: 'meta', attrs: o, injectTo: 'head' as const }), link = (rel: string, href: string) => ({ tag: 'link', attrs: { rel, href: BASE + href }, injectTo: 'head' as const });
// רק באתר, ולא בקובץ היחיד של tools/single.mjs
const head = { name: 'kvishim-head', transformIndexHtml: () => [
  meta({ name: 'description', content: TEXT }), meta({ name: 'theme-color', content: '#fafafa' }),
  meta({ property: 'og:type', content: 'website' }), meta({ property: 'og:locale', content: 'he_IL' }), meta({ property: 'og:title', content: TITLE }), meta({ property: 'og:description', content: TEXT }), meta({ property: 'og:url', content: URL_ }), meta({ property: 'og:image', content: URL_ + 'icon-512.png' }),
  link('icon', 'icon.svg'), link('apple-touch-icon', 'icon-180.png'),
] };

export default defineConfig({
  root: __dirname,
  base: BASE,
  publicDir: 'public',
  build: { outDir: '../dist/kvishim', emptyOutDir: true },
  plugins: [
    head,
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: TITLE, short_name: 'כבישים', description: TEXT,
        id: BASE, lang: 'he', dir: 'rtl', start_url: BASE, scope: BASE, display: 'standalone', background_color: '#fafafa', theme_color: '#fafafa',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png}'], navigateFallback: BASE + 'index.html' },
    }),
  ],
});
