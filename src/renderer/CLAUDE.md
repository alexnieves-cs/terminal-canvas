# src/renderer — the library layer (M276–M277, Rounds 1–8)

(The `zod` row's door is in `src/shared/`.)


Every third-party library here is **confined to a named module set and reached through it**,
never imported ambiently. That is the rule; the modules are where to look:

| Library | Its one door | Why the confinement is load-bearing |
|---|---|---|
| `yjs` + `y-monaco` | `shared-text/replica.ts` + `shared-text/binding.ts` (+ M339's `value.ts`, yjs only), lazily `import()`ed by `CodeEditor` (Source) and `shared-text/useSharedValue.ts` (Rich) | Shared text only: y-monaco needs the Y.Text in the editor's process, so this is a REPLICA whose every update main re-judges (`main/presence/canvas-sync.ts`). Carets ride awareness, never the doc. Everything else stays yjs-free and speaks `canvas-ops.ts` (`verify:canvas-sync cs.door.1`, `text.door.1/.2`). |
| `monaco-editor` | `file/monaco.ts`, lazily `import()`ed by `CodeEditor` | A static import from anything `Canvas.tsx` reaches puts ~6MB in the first chunk, silently. `file/editor-registry.ts` exists precisely so the harness door can be installed without it. |
| `zod` | `shared/workflow-graph-schema.ts` | Adopted at the boundaries that had NO reader — **not** a retrofit of `parseTemplates`, which stays the layout file's hand-written reader. |
| `sonner` | `shell/toast.ts` + `shell/CanvasToaster.tsx` | `toast.door.1` pins the importer set so it cannot be walked around. A toast is for what is FINISHED; the attention system stays the source of truth for what is still outstanding. |
| `recharts` | `shell/MachineChart.tsx`, `shell/UsageChart.tsx`, each lazily `import()`ed by `shell/Inspector.tsx` (M770) | A static import of either chart puts recharts (~0.9MB) back in the first chunk; `verify:usage chart.lazy.1` pins the importers and reads the built entry. Colours come from `shell/chart-tokens.ts`, read off the live theme — `var()` does not resolve in SVG presentation attributes, so the natural spelling paints an invisible series with no error. |
| `@radix-ui/*` | `renderer/primitives/` | Adopters take the primitive, never the Radix package. |
| `@xyflow/react` + `zustand` | `renderer/workflow/` | The store is the flow editor's own; it is not an app-wide state layer and should not become one. |
| `three` + `@react-three/fiber` | `orchestration/OrchestrationCubes.tsx` and (M304) `orchestration/OrchestrationLive.tsx`, each lazily `import()`ed by `OrchestrationView` | The diorama and the Watch lens only. Measured at **+2.2MB in the FIRST chunk** when that import was static — the same trap as Monaco's row, and nothing pins it. |
| `three` (M920) | `movement/movement-scene.ts` and `movement/parts.ts`, reached only through `movement/MovementView.tsx`, itself behind the one `/* @__PURE__ */ lazy()` in `movement/MovementStage.tsx` | The watch on the back of the window. Raw three with its own `three/examples/jsm/postprocessing`, no fiber and no `postprocessing` package. `MovementBack.tsx` (the card, the list, the flat back) must stay free of it: it is the whole back on a machine with no WebGL. `verify:movement movement.door.1`–`.3`, `orch-zoom.3`. |
| `@modelcontextprotocol/sdk` (M487) | `cli/mcp.ts` (and `cli/tc-main.ts`'s stdio transport, `import()`ed only for `tc mcp`) | Not a renderer library: listed here because this is the table. The low-level `Server` with plain JSON Schema, so no zod schema is minted outside `shared/workflow-graph-schema.ts`. Every tool is a control-socket line, so the socket stays the one judge of what an outside caller may do (`verify:mcp`). |
| `motion` | `primitives/MotionSurface.tsx`, `workflow/` | Motion still answers to the token rules in `styles.css` (`verify:styles`). |
| `postprocessing` | `orchestration/orchestration-bloom.tsx`, reached only from the lazily-`import()`ed `OrchestrationCubes` | The diorama's bloom. It rides three.js's deferred chunk, so the first chunk pays nothing; a second importer undoes that silently, which is why `verify:orchestration orch.bloom-door.1/.2` and `bloom-door.1` pin the importer set and the `lazy()`. The raw library, NOT `@react-three/postprocessing`, whose peer range forced a `@react-three/fiber` bump under a working scene. |

**`@react-three/postprocessing` is not installed** (removed in M762: it sat in `dependencies` with no
importer), and neither is `@react-three/drei` (removed in M952 with the World, its only importer). Whoever adopts it again adds a row to this table in the same change: an ambient
import is the drift this table exists to
stop. drei re-exports enough that a careless named import can pull far more than the helper asked
for: measure the chunk if it ever comes back.

Installing the wrapper moved `@react-three/fiber` from 9.4.0 to 9.8.1 (its peer range) under the
working diorama. `npm run build` and `verify:orchestration` do not look at the scene; the bloom
and the Watch lens are judged by eye, so run `npm run shot` and look before trusting the
diorama's pixels after a fiber bump.

Renderer libraries are vite-bundled, so nothing here ships `node_modules` and the
`dependencies`/`devDependencies` split currently carries no rule — don't read one into it.
