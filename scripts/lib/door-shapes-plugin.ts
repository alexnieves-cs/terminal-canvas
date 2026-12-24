import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { Plugin } from 'vite'

/**
 * `virtual:tc-door-shapes`: each CanvasBridge door's declared return shape,
 * read off ipc-contract.ts at build time, so a contract change reshapes the
 * demo's stubs on the next build with nothing to regenerate by hand.
 *
 * The reader is plain CJS shared with verify:demo, so the builds and the suite
 * have one parser. It is required from the repo's root and not imported,
 * because electron-vite bundles what its config imports into an ES module,
 * and a `require` inside one throws.
 */
export function doorShapes(root: string): Plugin {
  const id = 'virtual:tc-door-shapes'
  const { bridgeShapes } = createRequire(join(root, 'package.json'))('./scripts/lib/bridge-shapes.cjs') as { bridgeShapes(root: string): unknown }
  return {
    name: 'tc-door-shapes',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load: (resolved) => (resolved === `\0${id}` ? `export default ${JSON.stringify(bridgeShapes(root))}` : null)
  }
}
