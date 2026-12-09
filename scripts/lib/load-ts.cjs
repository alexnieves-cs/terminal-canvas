/* M766. The esbuild loader nine plain-node suites each carried a copy of:
   bundle one `src` entry to out/verify/<prefix>-<name>.cjs and require it,
   answering `{ mod }` or `{ error }` (the first line of the build or load
   error) so every check still reports when its module fails to load.

   The alias set is the caller's to pass. Which bundles NEED `@renderer` is
   settled by deleting it and building, never by reading imports (CLAUDE.md),
   so each suite keeps exactly the aliases it had. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')

const ROOT = resolve(__dirname, '..', '..')
const BOTH = { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }

/**
 * @param {string} prefix  the suite's name, so two suites never share an outfile
 * @param {{ alias?: Record<string, string>, loader?: Record<string, string> }} [opts]
 */
function createLoader(prefix, opts = {}) {
  const alias = opts.alias ?? BOTH
  return function load(entry, name) {
    try {
      const outfile = join(ROOT, 'out/verify', `${prefix}-${name}.cjs`)
      buildSync({ entryPoints: [join(ROOT, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', alias, logLevel: 'silent', ...(opts.loader ? { loader: opts.loader } : {}) })
      return { mod: require(outfile) }
    } catch (error) {
      return { error: error.message.split('\n')[0] }
    }
  }
}

module.exports = { createLoader, ROOT }
