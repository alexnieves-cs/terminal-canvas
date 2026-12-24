import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { version } from './package.json'
import { doorShapes } from './scripts/lib/door-shapes-plugin'

// M1004. `TC_TRY=1`: the practice room (src/web/try) as a page of its own, in out/try. Never part of the site.
const page = process.env.TC_TRY === '1' ? { root: 'src/web/try', out: 'out/try' } : { root: 'src/web', out: 'out/web' }

/**
 * Lane N (M565). The renderer as a web page: the same `src/renderer` tree,
 * entered through `src/web/main.ts`, which installs the fake bridge before a
 * single renderer module runs. Nothing here is part of the Electron build;
 * `electron.vite.config.ts` stays the app's only config.
 *
 * `base: './'` because GitHub Pages serves a project site under
 * `/<repo>/`, and every asset URL the renderer builds from
 * `import.meta.env.BASE_URL` has to follow it there.
 */
export default defineConfig({
  root: resolve(__dirname, page.root),
  base: './',
  publicDir: false,
  plugins: [react(), doorShapes(__dirname)],
  define: {
    __TC_VERSION__: JSON.stringify(version),
    // electron-vite compiles the renderer's `process.env` to `{}`; plain vite leaves it, and a browser has no `process`.
    'process.env': '{}'
  },
  build: {
    outDir: resolve(__dirname, page.out),
    emptyOutDir: true,
    rollupOptions: { input: { index: resolve(__dirname, page.root, 'index.html') },
      // The practice page is published file by file: its hundred small language files go in one.
      ...(page.out === 'out/try' ? { output: { manualChunks: (id: string) => (/monaco-editor\/.*\/(?:basic-languages|language)\/[^/]+\//.test(id) ? 'languages' : undefined) } } : {}) }
  },
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'src/shared'),
      '@renderer': resolve(__dirname, 'src/renderer')
    }
  }
})
