import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// מדיניות אבטחת תוכן (CSP) כתגית meta בתוך הדף – עובדת גם באחסון בלי כותרות שרת (GitHub Pages).
// מוזרקת רק בבנייה לפרודקשן, כדי לא להפריע לשרת הפיתוח.
function cspMeta(supabaseUrl: string | undefined): Plugin {
  let host = 'https://*.supabase.co';
  try { if (supabaseUrl) host = new URL(supabaseUrl).origin; } catch { /* ברירת מחדל */ }
  const ws = host.replace(/^http/, 'ws');
  const csp = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'",
    `img-src 'self' data: blob: ${host}`, `connect-src 'self' ${host} ${ws}`,
    "base-uri 'self'", "form-action 'self'", "object-src 'none'",
  ].join('; ');
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />',
      `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer" content="no-referrer" />`),
  };
}

// GitHub Pages מחזיר 404.html לכל נתיב לא מוכר – שם עותק של האפליקציה כדי שלינקים (למשל הזמנה) יעבדו
function spaFallback(): Plugin {
  let outDir = 'dist';
  return {
    name: 'spa-404-fallback',
    apply: 'build',
    configResolved: (c) => { outDir = path.resolve(c.root, c.build.outDir); },
    closeBundle: () => {
      const index = path.join(outDir, 'index.html');
      if (fs.existsSync(index)) fs.copyFileSync(index, path.join(outDir, '404.html'));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = env.VITE_BASE || '/';
  return {
    base,
    plugins: [
      react(),
      cspMeta(env.VITE_SUPABASE_URL),
      spaFallback(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'badge-96.png'],
        manifest: {
          name: 'מעגל – תיאום טיפול משפחתי',
          short_name: 'מעגל',
          description: 'מקום אחד לכל המשפחה: ביקורים, תרופות, רופאים, הוצאות ומשימות',
          lang: 'he',
          dir: 'rtl',
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#f6f4ef',
          theme_color: '#2f6f62',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // רק מעטפת האפליקציה נשמרת במטמון. מידע רפואי לא נשמר אופליין.
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: `${base}index.html`,
          runtimeCaching: [],
          importScripts: ['push-sw.js'], // קבלת התראות לטלפון
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
        },
      }),
    ],
    build: { chunkSizeWarningLimit: 800 },
    test: { include: ['src/**/*.test.ts'] },
  };
});
