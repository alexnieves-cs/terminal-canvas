import { hostInfo } from './os'

/**
 * Lane Q (M591). The two globals the preload reads that a page does not have:
 * `process.argv` and `process.platform`. vite.host.config.ts rewrites those
 * two expressions to the names below, rather than putting a fake `process`
 * on window, because libraries probe `typeof process` to decide they are in
 * Node and would take their Node paths in a tab.
 */
const info = hostInfo()
const g = globalThis as unknown as { __TC_HOST_ARGV__: string[]; __TC_HOST_PLATFORM__: string }
// M610. `--tc-hosted=1` tells the renderer it is in a tab (window.canvas.hosted).
// `--tc-home=` is the desktop window's argv flag for the home folder (main/bootstrap/window.ts).
g.__TC_HOST_ARGV__ = [`--tc-version=${info.version}`, '--tc-hosted=1', `--tc-home=${info.home}`]
g.__TC_HOST_PLATFORM__ = info.platform
