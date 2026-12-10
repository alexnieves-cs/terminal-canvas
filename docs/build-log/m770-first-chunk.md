# M770: a smaller first renderer chunk

Refactor audit finding 9.

The window parses the renderer's first chunk (the entry `index.html` loads, plus every chunk it
imports statically) before anything paints. It was 6.9MB, unminified, and carried recharts for
two charts that sit in inspector sections a person opens on purpose.

| Build | First chunk |
|---|---|
| Before (dev at M769) | 6,928 kB |
| Charts lazy | 6,056 kB |
| Charts lazy + minified, identifiers kept | 4,433 kB |

- **The charts load when shown.** `shell/Inspector.tsx` reaches `MachineChart` and `UsageChart`
  through `lazy()` with a `Suspense` that renders nothing while the chunk arrives (each chart
  already renders nothing for an empty series, so the section reads the same).
  `verify:usage chart.lazy.1` pins the two recharts importers, refuses a static import of either
  chart, and walks the built entry's static imports for recharts' wrapper class.
- **The renderer build minifies** (`electron.vite.config.ts`): whitespace and syntax, with
  `esbuild.minifyIdentifiers: false`. Identifiers stay because `verify:orchestration orch-zoom.3`
  looks for three's class names in the first chunk to prove three is NOT there; with mangled
  names it would pass with nothing to find. A crash stack that names a component is also worth
  the bytes. CSS is left as written (`cssMinify: false`): its look is judged by eye and nothing
  measured says it costs the first paint.
- **zod stays.** It reaches the renderer through `shared/layout-schema/catalogues.ts`, which the
  layout load needs at startup, so it cannot move behind a lazy import without moving the load.
- Monaco's `editor.api` chunk (3.4MB minified) was already lazy and is unchanged.
- Checked: `typecheck`, `build`, `verify:orchestration` (orch-zoom.3 green against the minified
  build, with three's `WebGLRenderer` still found in its own lazy chunk), `verify:world`,
  `verify:usage`. The Electron tier reads `out/renderer`, so `verify-full.yml` runs on this branch
  before merge.
