/* `node scripts/fixtures/moving/cut.cjs` (M1300). Has 7.0.0's own code save the
   canvas in year-of-work.cjs, so what a move is tried on is a file that
   release really wrote. By hand, with the tag fetched; the file is committed,
   because CI clones shallow. The way scripts/upgrade-fixtures.cjs does it.

   M1301. And that release's own reader, beside it: a canvas with rooms in it
   has to open in 7.0.0, and only 7.0.0's code can say whether it does. */
'use strict'
const { buildSync } = require('esbuild')
const { execFileSync } = require('node:child_process')
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { yearOfWork } = require('./year-of-work.cjs')

const ROOT = resolve(__dirname, '../../..')
const dir = mkdtempSync(join(tmpdir(), 'tc-moving-'))
try {
  execFileSync('tar', ['-x', '-C', dir], { input: execFileSync('git', ['archive', 'v7.0.0', 'src/shared'], { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 }) })
  const bundle = join(dir, 'bundle.cjs')
  const build = (outfile, more) => buildSync({
    stdin: { contents: "export { parseLayout, serialiseLayout } from './src/shared/layout-schema'", resolveDir: dir, loader: 'ts' },
    outfile, bundle: true, platform: 'node', format: 'cjs', nodePaths: [join(ROOT, 'node_modules')], alias: { '@shared': join(dir, 'src/shared') }, logLevel: 'silent', ...more
  })
  build(bundle)
  build(join(__dirname, 'v7.0.0.reader.cjs'), { minify: true, banner: { js: '/* 7.0.0\'s own parseLayout and serialiseLayout, built by cut.cjs. Never edited. */' } })
  const old = require(bundle)
  const { snapshot, warnings } = old.parseLayout(JSON.stringify(yearOfWork()))
  if (warnings.length > 0) throw new Error(`7.0.0 would not keep all of it: ${warnings.join('; ')}`)
  const { settings: _legacy, ...onDisk } = snapshot
  writeFileSync(join(__dirname, 'v7.0.0.layout.json'), `${old.serialiseLayout(onDisk)}\n`)
  console.log(`${snapshot.workspaces[0].panels.length} panels and ${snapshot.workspaces[0].workItems.length} tasks, as 7.0.0 saves them`)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
