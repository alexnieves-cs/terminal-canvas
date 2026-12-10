/* Run with: node scripts/verify-recommended-presets.cjs
   M846 (AG6). A recommended preset per agent: for every CLI the app supports
   (src/shared/agent-support.ts), exactly one built-in preset is marked
   recommended; it runs that CLI, in a fresh worktree, and its approval mode
   is named in plain words. The spawn sheet marks it in its list and says the
   words under the choice. Plain node: presets.ts and the sheet's model are
   pure; the sheet's markup is read as text. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { existsSync, readFileSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8') } catch { return '' } }
const alias = { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
const build = (entry, out) => { buildSync({ entryPoints: [join(ROOT, entry)], outfile: join(ROOT, 'out/verify', out), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias, external: ['electron'] }); return require(join(ROOT, 'out/verify', out)) }
let R = null, P = null, S = null, A = null, loadError = null
try {
  if (!existsSync(join(ROOT, 'src/shared/recommended-presets.ts'))) throw new Error('src/shared/recommended-presets.ts does not exist')
  R = build('src/shared/recommended-presets.ts', 'rec-presets.cjs')
  P = build('src/main/presets.ts', 'rec-presets-main.cjs')
  S = build('src/renderer/palette/spawn-sheet.ts', 'rec-presets-sheet.cjs')
  A = build('src/shared/agent-support.ts', 'rec-presets-support.cjs')
} catch (e) { loadError = e.message }
const check = (id, test) => {
  try {
    if (R === null) { ok(id, false, loadError ?? 'not loaded'); return }
    const r = test()
    ok(id, r.pass, JSON.stringify(r.detail))
  } catch (e) { ok(id, false, e.message) }
}

check('rec-presets.one.1 every supported CLI has exactly one recommended built-in: it runs that CLI, in a fresh worktree, from ~', () => {
  const all = P.allPresets([])
  const bad = []
  for (const row of A.AGENT_SUPPORT) {
    const marked = all.filter((p) => R.isRecommended(p.id) && p.command === row.command)
    if (marked.length !== 1) { bad.push(`${row.command}: ${marked.length} recommended`); continue }
    const p = marked[0]
    if (p.worktree !== true || p.cwd !== '~') bad.push(`${p.id}: worktree ${p.worktree}, cwd ${p.cwd}`)
  }
  return { pass: A.AGENT_SUPPORT.length >= 8 && bad.length === 0, detail: bad }
})
check('rec-presets.words.1 each recommendation names its approval mode in plain words: a sentence, about asking, with no flag, mode id or dash in it', () => {
  const bad = []
  for (const row of A.AGENT_SUPPORT) {
    const r = R.recommendationFor(row.command)
    const w = r === undefined ? '' : r.approval
    if (!/^[A-Z].{20,}\.$/.test(w) || !/\bask/i.test(w) || /--|[—–]|\b(yolo|bypassPermissions|on-request|workspace-write|acceptEdits)\b/.test(w)) bad.push(`${row.command}: ${w}`)
  }
  return { pass: bad.length === 0, detail: bad }
})
check('rec-presets.sheet.1 the spawn sheet\'s list marks the recommended preset, and the sheet names its approval words when it is chosen', () => {
  const rec = R.recommendationFor('codex')
  const label = S.presetOptionLabel({ id: rec.presetId, name: 'Codex in a fresh worktree', available: true })
  const plain = S.presetOptionLabel({ id: 'codex', name: 'Codex', available: true })
  const missing = S.presetOptionLabel({ id: rec.presetId, name: 'Codex in a fresh worktree', available: false })
  const sheet = read('src/renderer/palette/SpawnSheet.tsx')
  const pass = label === 'Codex in a fresh worktree (recommended)' && plain === 'Codex' && missing === 'Codex in a fresh worktree (not on PATH)' &&
    /presetOptionLabel\(p\)/.test(sheet) && /data-sheet-recommended/.test(sheet) && /recommendationOfPreset\(/.test(sheet)
  return { pass, detail: { label, plain, missing } }
})
check('rec-presets.narrow.1 presets.ts takes the new rows in one place, after the built-ins a person already knows', () => {
  const ids = P.BUILT_IN_PRESETS.map((p) => p.id)
  const src = read('src/main/presets.ts')
  return { pass: ids[0] === 'shell' && new Set(ids).size === ids.length && (src.match(/WORKTREE_PRESETS/g) || []).length === 2 && ids.indexOf('claude-worktree') < ids.indexOf('codex-worktree'), detail: ids }
})

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
