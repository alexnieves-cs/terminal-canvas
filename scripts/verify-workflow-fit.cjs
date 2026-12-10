/* Lane WF of the user-ready run (M850–M859): fitting the person's workflow.
   One suite for the lane's plain-node checks, each under its item's scoped id:

   wf3.*  M853. Search every panel's output: ⌘⇧F opens the search from any
          surface, and a terminal hit shows the matched line in the panel.
   wf4.*  M854. A repository carries its own setup (.terminal-canvas/setup.json),
          written by `tc init`, inert until a person reads it.
   wf5.*  M855. Six starter workflows shipped as data, each a palette row.

   Plain node: shared modules are bundled with esbuild and required. The
   Electron half (the camera move to an off-screen panel) is M42's, in
   verify:panels; nothing here needs a display. */
'use strict'
const { buildSync } = require('esbuild')
const { existsSync, mkdirSync, readFileSync, mkdtempSync, writeFileSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const os = require('node:os')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const ROOT = join(__dirname, '..')
const read = (rel) => {
  const p = join(ROOT, rel)
  return existsSync(p) ? readFileSync(p, 'utf8') : ''
}
const outDir = join(ROOT, 'out', 'verify')
mkdirSync(outDir, { recursive: true })
const alias = { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
function bundle(entryRel, name) {
  const entry = join(ROOT, entryRel)
  if (!existsSync(entry)) return {}
  const outfile = join(outDir, `workflow-fit-${name}.cjs`)
  try {
    buildSync({ entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', alias, logLevel: 'silent' })
    return require(outfile)
  } catch (err) {
    console.log(`bundle ${entryRel} failed: ${err && err.message}`)
    return {}
  }
}

// ── WF3 (M853) ──────────────────────────────────────────────────────────────
{
  const S = bundle('src/shared/shortcuts.ts', 'shortcuts')
  const list = Array.isArray(S.SHORTCUTS) ? S.SHORTCUTS : []
  const row = list.find((r) => r.id === 'search-panels')
  const dupes = typeof S.duplicateChords === 'function' ? S.duplicateChords(list) : ['no duplicateChords']
  ok('wf3.chord.1 ⌘⇧F is a registered canvas chord that opens the search, and no other row has it',
    row !== undefined && row.chord === '⌘⇧F' && row.scope === 'canvas' && (S.SHORTCUT_HANDLERS ?? {})['search-panels'] === 'openSearch' &&
      dupes.length === 0,
    JSON.stringify({ row, dupes }))

  const F = bundle('src/shared/find-line.ts', 'find-line')
  const find = typeof F.findLineRow === 'function' ? F.findLineRow : () => 'missing'
  const buf = ['$ npm test', '  Error: boom at line 4  ', 'ok 1', 'Error: boom at line 4', '$ ']
  ok('wf3.find.1 the newest buffer row holding the hit line wins; spacing is ignored; a miss or an empty line is null',
    find(buf, 'Error: boom at line 4') === 3 &&
      find(buf, '  error: BOOM at line 4 ') === 3 &&
      find(buf, 'nothing like this') === null &&
      find(buf, '   ') === null &&
      // A long log line wraps in a narrow terminal: the line's head is what a row can still hold.
      find(['Error: a very long line that the terminal wrapped', 'here'], 'Error: a very long line that the terminal wrapped here and more') === 0,
    JSON.stringify({ a: find(buf, 'Error: boom at line 4'), miss: find(buf, 'nothing like this') }))

  const pal = read('src/renderer/palette/usePalette.ts')
  const sess = read('src/renderer/terminal/session-factory.ts')
  ok('wf3.wire.1 the palette hook opens search on ⌘⇧F and the terminal session reveals a line through findLineRow',
    /shiftKey[\s\S]{0,200}KeyF|KeyF[\s\S]{0,200}shiftKey/.test(pal) && /openPalette\('search'\)/.test(pal) &&
      /revealLine\(/.test(sess) && /findLineRow\(/.test(sess),
    'usePalette.ts and session-factory.ts')
}

const passed = results.filter((r) => r.pass).length
console.log('\n' + passed + '/' + results.length + ' passed')
if (results.some((r) => !r.pass)) process.exitCode = 1
