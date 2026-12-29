import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const API = 'http://localhost:4317';
/** The public web demo is the same client built with OPENWORLD_DEMO_BUILD=1 (scripts/vercel-build.mjs). */
const DEMO = process.env.OPENWORLD_DEMO_BUILD === '1';
/** The page is written for the website. On your own computer it begins with the start screen (src/start): another picture, and dark from the first moment on. */
const ownComputer = (html: string) => html.replace(/ *<!-- The landing page is drawn by a script[^\n]*\n(?: *<link rel="preload" as="image"[^\n]*\n)+/, '')
  .replace('</style>', '  #title { background: #1b2430; } .boot, .boot h1, .boot a { color: #fff; } .boot a { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .4); } .boot a:first-child { background: #fff; color: #1a1a18; }\n    </style>');

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  server: {
    port: 5317,
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/ws': { target: API.replace('http', 'ws'), ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  define: { __OW_DEMO__: JSON.stringify(DEMO) },
  plugins: DEMO ? [] : [{ name: 'own-computer', transformIndexHtml: ownComputer }],
});
