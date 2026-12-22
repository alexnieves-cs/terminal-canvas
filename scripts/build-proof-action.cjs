/* node scripts/build-proof-action.cjs — bundle the verify-proof Action.
   GitHub runs an Action from the files in the repository and installs nothing,
   so the bundle is committed. verify:proof builds it again and compares. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const OUT = join(ROOT, '.github/actions/verify-proof/index.cjs')
const build = (outfile) => buildSync({
  absWorkingDir: ROOT, entryPoints: ['src/cli/proof-action.ts'], outfile, bundle: true, platform: 'node', target: 'node20', format: 'cjs', logLevel: 'silent',
  banner: { js: '// Built by scripts/build-proof-action.cjs from src/cli/proof-action.ts. Do not edit.' }, alias: { '@shared': join(ROOT, 'src/shared') }
})
if (require.main === module) { build(OUT); console.log(`wrote ${OUT}`) }
module.exports = { build, OUT }
