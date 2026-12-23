/* verify:meta, part: the agent table, lb, affected and the IPC deps.
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { join } = require('node:path')

module.exports = ({ ROOT, read, ok }) => {
// M840 — agent-support.1 / .2. ONE SUPPORT TABLE (src/shared/agent-support.ts).
// The guide's table said what each agent CLI gets, and the code that decides
// each cell lived somewhere else, so the two agreed only while somebody
// remembered. .1 pins the guide's block to the rows (and the rows' derived
// cells to the backend registry, which is where they come from). .2 pins the
// other copies of the LIST: a row with no built-in preset is an agent the
// guide promises and the app cannot start, and a probed or offered CLI with
// no row is one the guide never mentions.
{
  let err = null
  let same = false
  let rows = []
  let unbacked = []
  let noPreset = []
  let noRow = []
  let cardKeys = []
  try {
    const T = require('../agent-table.cjs')
    const support = T.loadSupport()
    same = T.currentBlock(read('docs/guide/agents.md') || '') === T.renderBlock(support)
    rows = support.AGENT_SUPPORT
    // A derived cell is only as good as its source: Claude Code is the row every
    // column is Yes for, and a CLI with no chat door must not claim cost or permissions.
    const facts = Object.fromEntries(rows.map((row) => [row.id, support.supportFacts(row)]))
    unbacked = rows.filter((row) => !facts[row.id].chat && (facts[row.id].cost || facts[row.id].permissions !== 'no')).map((row) => row.id)
    if (!(facts.claude && facts.claude.chat && facts.claude.cost && facts.claude.permissions === 'yes' && facts.claude.subagents)) unbacked.push('claude is not all-yes')
    const presets = read('src/main/presets.ts') || ''
    noPreset = rows.filter((row) => !presets.includes(`command: '${row.command}'`)).map((row) => row.id)
    const env = read('src/shared/env-report.ts') || ''
    const probed = (/AGENT_CLIS: readonly AgentCli\[\] = \[([^\]]*)\]/.exec(env) || ['', ''])[1].split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean)
    const onboarding = read('src/shared/onboarding.ts') || ''
    const offered = [...(/ONBOARDING_AGENTS = \[([\s\S]*?)\] as const/.exec(onboarding) || ['', ''])[1].matchAll(/id: '([^']+)'/g)].map((m) => m[1])
    const ids = new Set(rows.map((row) => row.id))
    noRow = [...new Set([...probed, ...offered])].filter((id) => !ids.has(id))
    if (probed.length === 0) noRow.push('AGENT_CLIS not found')
    if (offered.length === 0) noRow.push('ONBOARDING_AGENTS not found')
    // The card's lines are the rows' lines: no second literal table in onboarding.ts.
    cardKeys = [/INSTALL_COMMANDS[^=]*= installCommandsFor\(/.test(onboarding), /SIGN_IN_COMMANDS[^=]*= signInCommandsFor\(/.test(onboarding)]
  } catch (e) { err = e.message }
  ok('agent-support.1 the table in docs/guide/agents.md is exactly what npm run agents:table generates, and no row claims cost or permission requests without a chat door in the backend registry',
    err === null && same && rows.length >= 8 && unbacked.length === 0, JSON.stringify({ err, same, rows: rows.length, unbacked }))
  ok('agent-support.2 every support row has a built-in preset, every probed or offered agent CLI has a row, and the first-run card takes its install and sign-in lines from the rows',
    err === null && noPreset.length === 0 && noRow.length === 0 && cardKeys.every(Boolean), JSON.stringify({ err, noPreset, noRow, cardKeys }))
  // M844. .2 asks only that a row's command appears in SOME preset, so the
  // Cursor Agent preset could run any binary while another preset happened to
  // carry the row's name. The pin that matters is per id: the built-in preset
  // named for a row runs that row's command, the binary the guide tells a
  // person to install and the probe looks for.
  let wrongCommand = []
  try {
    const presets = read('src/main/presets.ts') || ''
    wrongCommand = rows.map((row) => {
      const m = new RegExp(`id: '${row.id.replace(/[-]/g, '\\-')}',[^}]*?command: '([^']+)'`).exec(presets)
      return m === null ? `${row.id}: no preset with this id` : m[1] === row.command ? null : `${row.id}: runs ${m[1]}, the row says ${row.command}`
    }).filter(Boolean)
  } catch (e) { wrongCommand = [e.message] }
  ok('agent-support.3 the built-in preset with each support row\'s id runs exactly that row\'s command',
    err === null && rows.length >= 8 && wrongCommand.length === 0, JSON.stringify({ err, wrongCommand }))
}

// lb.1 / lb.2. `npm run lb` (scripts/lb.cjs) is how CLAUDE.md now says to
// search the load-bearing files. A parse that silently orphans text shrinks
// every search with no error — an unmatched ``` did that to all of
// load-bearing.md — so every line after the preamble must land in an entry,
// and a module the files are known to cite must come back named in a lead.
{
  const lb = require('../lb.cjs')
  const per = lb.FILES.map((f) => {
    const text = read(f) ?? ''
    const lost = lb.unowned(text, f)
    return { f, entries: lb.parseEntries(text, f).entries.length, lost: lost.length, first: lost.slice(0, 5) }
  })
  ok('lb.1 both load-bearing files parse into entries, and no line after a preamble belongs to none',
    per.every((p) => p.entries >= 150 && p.lost === 0), JSON.stringify(per))
  const hits = lb.search(lb.loadAll(), ['pty-manager'])
  ok('lb.2 a module the load-bearing files cite comes back as entries naming it in the lead',
    hits.some((h) => h.inLead), `${hits.length} entries`)
}

// affected.1 / affected.2. `npm run affected` derives each suite's sources
// (script -> entries -> the src import graph) instead of reading a table. Its
// failure is silent in the WORST direction — a suite it cannot see is never
// selected, and the narrowed run is green for a change it never tested. So:
// every suite resolves to something beyond its own script and the shared
// ok(), except a named exemption that must itself still resolve to nothing
// (so the sentence explaining it can never describe a suite that changed);
// and three known answers, including the three-state one.
{
  const affected = require('../affected.cjs')
  const runnerMod = require('../verify-all.cjs')
  // verify:pty drives node-pty from node_modules; it imports no module of ours.
  const NO_REPO_SOURCES = ['verify:pty']
  const blind = []
  const staleExempt = []
  for (const s of runnerMod.suites()) {
    const { files, dirs } = affected.sourcesOf(s.body)
    const own = [...files].filter((f) => !/^scripts\/(verify-[\w.-]+|lib\/checks)\.cjs$/.test(f))
    const sees = own.length + dirs.size > 0
    if (NO_REPO_SOURCES.includes(s.name)) { if (sees) staleExempt.push(s.name) } else if (!sees) blind.push(s.name)
  }
  ok('affected.1 every verify suite resolves to a repository source beyond its own script, and the exemption still resolves to none',
    blind.length === 0 && staleExempt.length === 0, JSON.stringify({ blind, staleExempt }))
  const pick = (files) => affected.select(files).picked.map((p) => p.suite.name)
  const vp = pick(['src/renderer/canvas/viewport.ts'])
  const lib = pick(['scripts/lib/checks.cjs'])
  const users = runnerMod.suites().filter((s) => affected.sourcesOf(s.body).files.has('scripts/lib/checks.cjs')).length
  const none = affected.select(['docs/no-such-file.md'])
  ok('affected.2 a canvas module selects its suite and the build consumers but no main-process-only suite; the shared ok() selects every suite requiring it; a file only a part of verify:meta reads selects verify:meta; an unread file is UNMAPPED',
    vp.includes('verify:viewport') && vp.includes('verify:panels:core') && !vp.includes('verify:credentials') &&
      // Spelled in two halves, or this very line would be the read that selects it.
      pick(['SECURITY' + '.md']).includes('verify:meta') &&
      users >= 30 && lib.length === users && none.picked.length === 0 && none.unmapped.length === 1,
    JSON.stringify({ viewport: vp, lib: lib.length, users, unmapped: none.unmapped }))
}

// affected.glb.1. A model under src/renderer/public is bytes, not a text read, so
// a changed .glb must not ride in on a suite that walks the whole directory — and
// is reported UNMAPPED rather than silently covered.
{
  const affected = require('../affected.cjs')
  const glb = affected.select(['src/renderer/public/models/some-model.glb'])
  // Any sheet the renderer has, so cutting styles.css up cannot strand this.
  const { readdirSync } = require('node:fs')
  const sheet = readdirSync(join(ROOT, 'src/renderer'), { recursive: true }).map(String).filter((f) => f.endsWith('.css'))
  const css = affected.select([`src/renderer/${sheet.includes('styles.css') ? 'styles.css' : sheet[0]}`])
  ok('affected.glb.1 a changed .glb selects no suite and is UNMAPPED, while a changed stylesheet in the same tree still selects the suites that walk it',
    glb.picked.length === 0 && glb.unmapped.length === 1 && css.picked.some((p) => p.suite.name === 'verify:styles'),
    JSON.stringify({ glb: glb.picked.map((p) => p.suite.name), unmapped: glb.unmapped }))
}

// M769 — ipc-deps.1. registerIpcHandlers takes ONE named object (IpcDeps). The
// harness entries are plain JS, so a misspelled or stale key there compiles
// and leaves that door on its inert default without a word: the Electron tier
// then proves a different app. Every key every caller passes must be a member
// of IpcDeps, and every caller must pass exactly one object.
{
  const ts = require('typescript')
  const ipcSrc = read('src/main/ipc.ts') ?? ''
  const ipcSf = ts.createSourceFile('ipc.ts', ipcSrc, ts.ScriptTarget.Latest, true)
  const members = new Set()
  ipcSf.forEachChild((n) => {
    if (ts.isInterfaceDeclaration(n) && n.name.text === 'IpcDeps') for (const m of n.members) if (m.name) members.add(m.name.getText(ipcSf))
  })
  const callers = ['src/main/index.ts', 'scripts/panels-harness.cjs', 'scripts/shot.cjs', 'scripts/verify-canvas.cjs', 'scripts/verify-ipc-surface.cjs']
  const bad = []
  let calls = 0
  for (const rel of callers) {
    const text = read(rel) ?? ''
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, rel.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS)
    const walk = (n) => {
      if (ts.isCallExpression(n) && n.expression.getText(sf) === 'registerIpcHandlers') {
        calls++
        const [arg, ...rest] = n.arguments
        if (arg === undefined || rest.length > 0 || !ts.isObjectLiteralExpression(arg)) { bad.push(`${rel}: not one object literal`); return }
        for (const p of arg.properties) {
          const key = p.name === undefined ? '(spread)' : p.name.getText(sf)
          if (!members.has(key)) bad.push(`${rel}: ${key}`)
        }
      }
      ts.forEachChild(n, walk)
    }
    walk(sf)
  }
  ok('ipc-deps.1 every registerIpcHandlers call (main and the harness entries) passes one object whose keys are all IpcDeps members',
    members.size > 40 && calls === callers.length && bad.length === 0,
    bad.length ? bad.join('; ') : `${calls} calls, ${members.size} members`)
}
}
