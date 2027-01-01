import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import * as esbuild from 'esbuild'
import { version } from './package.json'
import { doorShapes } from './scripts/lib/door-shapes-plugin'
import { buildPhonePage } from './src/phone/build.mjs'

/** M1311. The phone's page, left beside main's bundle as `out/main/phone/`: main is what hands it out (`main/phone-pages.ts`). */
const phonePage = {
  name: 'phone-page',
  async generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: Uint8Array }) => string }): Promise<void> {
    for (const [name, source] of await buildPhonePage(esbuild, __dirname)) this.emitFile({ type: 'asset', fileName: `phone/${name}`, source })
  }
}

export default defineConfig({
  main: {
    // node-pty loads a native .node binary at runtime. externalizeDepsPlugin keeps
    // every `dependencies` entry out of the bundle so it is `require`d from
    // node_modules instead of being inlined (which would break the binary link).
    plugins: [externalizeDepsPlugin(), phonePage],
    build: {
      rollupOptions: {
        // M54. The tc CLI is a second main-process entry: out/main/tc.js,
        // run by the launcher as node. It must never import electron.
        // M1262. `voice-worker` turns speech into text in a process of its own.
        input: { index: resolve(__dirname, 'src/main/index.ts'), tc: resolve(__dirname, 'src/cli/tc-main.ts'), 'voice-worker': resolve(__dirname, 'src/main/voice-worker.ts') }
      }
    },
    resolve: {
      alias: { '@shared': resolve(__dirname, 'src/shared') }
    }
  },
  preload: {
    // The window is sandboxed, and a sandboxed preload can require only
    // `electron`: every other package is bundled in, never left as a require.
    // @sentry/electron is the one it imports (preload-namespaced, which itself
    // imports only electron). verify:meta sandbox.1 pins this list.
    plugins: [externalizeDepsPlugin({ exclude: ['@sentry/electron'] })],
    build: {
      rollupOptions: {
        // M1260. `quick` is the menu bar panel's own bridge. The two must share no VALUE import: what both
        // use would be moved to a third file, and a sandboxed preload cannot load a second one (one-voice.bridge.1).
        input: { index: resolve(__dirname, 'src/preload/index.ts'), quick: resolve(__dirname, 'src/quick/preload.ts') }
      }
    },
    resolve: {
      alias: { '@shared': resolve(__dirname, 'src/shared') }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react(), doorShapes(__dirname)],
    // Read by the practice room only (src/web/fake-bridge.ts); the app asks main.
    define: { __TC_VERSION__: JSON.stringify(version) },
    build: {
      // M770. electron-vite leaves the renderer unminified, and the first chunk
      // the window parses before anything paints was 6.9MB of it. Whitespace
      // and syntax are minified; IDENTIFIERS are kept (esbuild option below),
      // because checks read the built entry as text (orch-zoom.3 looks for
      // three's class names in the first chunk; a mangled name would pass it
      // vacuously) and a crash report that names a component is worth the bytes.
      minify: 'esbuild',
      // CSS stays as written: the styles are judged by eye, and no measurement
      // here says its 0.9MB costs the first paint anything.
      cssMinify: false,
      rollupOptions: {
        // M1260. The panel's page is a second document, so none of the app's own code runs in it.
        // M1292. The practice room is the same window over a played bridge, in a page of its own.
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          panel: resolve(__dirname, 'src/renderer/one/voice/panel/panel.html'),
          practice: resolve(__dirname, 'src/renderer/practice.html')
        }
      }
    },
    esbuild: { minifyIdentifiers: false },
    resolve: {
      alias: {
        '@shared': resolve(__dirname, 'src/shared'),
        '@renderer': resolve(__dirname, 'src/renderer')
      }
    }
  }
})
