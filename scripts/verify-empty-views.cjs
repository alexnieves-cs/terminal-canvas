/* Run with: node scripts/verify-empty-views.cjs
   M835 (FR7). The empty views audit: each empty page or pane says what it is
   for, as a sentence, and offers one verb where the surface has a door. The
   audit walked the web build with Playwright on an emptied canvas (the log
   lists every view and what it said); these checks keep what it fixed. The
   copy is read through the built module where it is data (EMPTY_STATES) and
   as text where a surface keeps its own sentence. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { readFileSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8') } catch { return '' } }
let E = null
let loadError = null
try {
  buildSync({ entryPoints: [join(ROOT, 'src/shared/empty-states.ts')], outfile: join(ROOT, 'out/verify/empty-views.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  E = require(join(ROOT, 'out/verify/empty-views.cjs'))
} catch (e) { loadError = e.message }

// A sentence: a capital (or a key glyph like ⌘) first, a full stop last, and
// no dash hanging a second clause off the first (unslop, M646).
const sentence = (s) => typeof s === 'string' && /^[A-Z⌘]/.test(s.trim()) && /\.$/.test(s.trim()) && !/[—–]/.test(s)
const literal = (file, re) => { const m = re.exec(read(file)); return m === null ? null : m[1] }

{
  const bad = E === null ? [loadError] : E.EMPTY_STATES.filter((e) => e.id !== 'minimap' && !sentence(e.sentence)).map((e) => `${e.id}: ${e.sentence}`)
  ok('empty-views.copy.1 every shared empty state is a sentence: a capital first, a full stop last, no dash (the minimap\'s caption is pinned by its words in rd-empty.verb.1)', E !== null && bad.length === 0, JSON.stringify(bad))
}
{
  const own = {
    command: literal('src/renderer/command/command-model.ts', /^\s*empty: '([^']*)',$/m),
    board: literal('src/renderer/shell/BoardPane.tsx', /^export const BOARD_EMPTY = '([^']*)'$/m),
    skills: literal('src/renderer/shell/SkillsPane.tsx', /^export const SKILLS_NO_CWD = '([^']*)'$/m),
    files: literal('src/renderer/canvas/ShellChrome.tsx', /\? '(Select a panel[^']*|select a panel[^']*)'/)
  }
  const bad = Object.entries(own).filter(([, s]) => !sentence(s)).map(([k, s]) => `${k}: ${s}`)
  ok('empty-views.copy.2 the surfaces that keep their own empty sentence (Command, Board, Skills, Files) say it as a sentence', bad.length === 0, JSON.stringify(bad))
}
{
  const host = read('src/renderer/command/CommandHost.tsx')
  const pages = read('src/renderer/canvas/CenterPages.tsx')
  ok('empty-views.verb.1 the empty Command page offers New task, the same door as Review\'s empty page (beginStartWork)',
    /data-command-empty[\s\S]{0,400}<button[^>]*data-command-new[^>]*onClick=\{p\.onNewTask\}[^>]*>\{COMMAND_WORDS\.newTask\}<\/button>/.test(host) &&
      /newTask: 'New task'/.test(read('src/renderer/command/command-model.ts')) &&
      /<CommandHost[\s\S]*?onNewTask=\{\(\) => paletteActions\.beginStartWork\(\)\}/.test(pages), '')
}
{
  const pane = read('src/renderer/shell/BoardPane.tsx')
  const nav = read('src/renderer/shell/Navigator.tsx')
  const chrome = read('src/renderer/canvas/ShellChrome.tsx')
  ok('empty-views.verb.2 the empty Board offers Add a task…, the palette row\'s own door (beginNewWorkItem), instead of a sentence pointing at ⌘K',
    /props\.items\.length === 0[\s\S]{0,500}data-board-add[\s\S]{0,120}props\.onAddTask[\s\S]{0,80}Add a task…/.test(pane) && !/⌘K, then/.test(pane) &&
      /<BoardPane \{\.\.\.props\.board\}[^>]*onAddTask=\{props\.onAddBoardTask\}/.test(nav) && /onAddBoardTask=\{paletteActions\.beginNewWorkItem\}/.test(chrome), '')
}
{
  const nav = read('src/renderer/shell/Navigator.tsx')
  const chrome = read('src/renderer/canvas/ShellChrome.tsx')
  const verb = E === null ? undefined : E.emptyState('panels').verb
  const verbShapes = E === null ? undefined : E.emptyState('panels-shapes').verb
  ok('empty-views.verb.3 the empty Panels list offers New task (what ⌘N in its sentence does), on both of its sentences',
    verb === 'New task' && verbShapes === 'New task' &&
      /<EmptyState id="panels-shapes" glyph=\{<Grid \/>\} onVerb=\{props\.onNewTask\} \/>/.test(nav) && /<EmptyState id="panels" glyph=\{<Grid \/>\} onVerb=\{props\.onNewTask\} \/>/.test(nav) &&
      /onNewTask=\{\(\) => paletteActions\.beginStartWork\(\)\}/.test(chrome), JSON.stringify({ verb, verbShapes }))
}

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
