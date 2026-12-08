/* Builds scripts/studio-entry.cjs once per run and hands back the pure
   studio modules, plus two small readers the three studio suites share. */
'use strict'
const { buildSync } = require('esbuild')
const { readFileSync, readdirSync, existsSync } = require('node:fs')
const { join } = require('node:path')

const ROOT = join(__dirname, '..', '..')
function loadStudio(name) {
  const out = join(ROOT, 'out', 'verify', `studio-${name}.cjs`)
  buildSync({
    entryPoints: [join(ROOT, 'scripts', 'studio-entry.cjs')],
    outfile: out, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error',
    alias: { '@shared': join(ROOT, 'src', 'shared') }
  })
  return require(out)
}
const read = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8') } catch { return '' } }
/* Code without comments, so a check about what code does is not satisfied
   (or failed) by a sentence explaining it. A comment starts a line or follows
   whitespace, which keeps "raw/*.mp4" and "https://" inside strings intact. */
const code = (rel) => read(rel).replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/(^|\s)\/\/[^\n]*/g, '$1')
const kitNames = () => {
  const dir = join(ROOT, 'src', 'web', 'studio', 'kits')
  return existsSync(dir) ? readdirSync(dir).filter((n) => !n.startsWith('_') && existsSync(join(dir, n, 'kit.json'))).sort() : []
}
function summary(results) {
  console.log('\n' + '='.repeat(60))
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
  process.exit(failed.length ? 1 : 0)
}
module.exports = { ROOT, loadStudio, read, code, kitNames, summary }
