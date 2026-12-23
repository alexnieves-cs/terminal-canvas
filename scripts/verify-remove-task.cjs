'use strict'
/* M1002. Taking a task off the board: only one nobody has started goes. */
const { join } = require('node:path')
const { buildSync } = require('esbuild')
const ROOT = join(__dirname, '..')
let failed = 0
const ok = (name, pass, detail = '') => { if (!pass) failed += 1; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass || !detail ? '' : ` — ${detail}`}`) }

const out = buildSync({ entryPoints: [join(ROOT, 'src/shared/work-items.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', alias: { '@shared': join(ROOT, 'src/shared') } })
const mod = { exports: {} }
new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, require)
const { removeWorkItem } = mod.exports
const none = { starting: false, onCanvas: false, inCloud: false }
const draft = { id: 'a', source: 'typed', title: 'Add login', state: 'todo', teammateId: 't', createdAt: 1, updatedAt: 1 }
const other = { ...draft, id: 'b' }
const list = [draft, other]

const gone = removeWorkItem(list, 'a', none)
ok('remove-task.1 a task nobody started goes, the rest stay, and the list it was given is not changed',
  gone.kind === 'removed' && gone.items.length === 1 && gone.items[0] === other && list.length === 2, JSON.stringify(gone))

const kept = [
  [{ panelId: 'c1' }, {}], [{ worktreeId: 'w' }, {}], [{ pr: { number: 1, url: 'u' } }, {}], [{ merged: { into: 'main', sha: 's', at: 1 } }, {}],
  [{ state: 'working' }, {}], [{ state: 'review' }, {}], [{ state: 'done' }, {}],
  [{ plan: { steps: [], run: {} } }, {}], [{ plan: { steps: [{ owner: 'c2' }] } }, {}], [{ plan: { steps: [{ startedAt: 1 }] } }, {}],
  [{}, { starting: true }], [{}, { onCanvas: true }], [{}, { inCloud: true }]
].map(([item, around]) => [JSON.stringify([item, around]), removeWorkItem([{ ...draft, ...item }, other], 'a', { ...none, ...around })])
const slipped = kept.filter(([, r]) => r.kind !== 'refused' || !/^"Add login" stays: /.test(r.reason)).map(([k]) => k)
ok('remove-task.2 a lane, a chat, a pull request, a merge, a later state, a plan under way, a start under way, a card or a cloud lane each keeps the task, in a sentence', slipped.length === 0, slipped.join(' '))
ok('remove-task.3 a task that is not there is refused, not ignored', removeWorkItem(list, 'zz', none).kind === 'refused')

/* The wiring: the canvas's own verb, over stand-ins for the refs it reads. */
const board = buildSync({ entryPoints: [join(ROOT, 'src/renderer/canvas/palette-actions/board.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', jsx: 'automatic', loader: { '.css': 'empty', '.svg': 'text', '.png': 'empty', '.woff2': 'empty' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
const b = { exports: {} }
globalThis.window ??= globalThis
new Function('module', 'exports', 'require', board.outputFiles[0].text)(b, b.exports, require)
const run = ({ merged = false, starting = false, panels = [] } = {}) => {
  const ref = { current: list }
  let shown
  const verbs = b.exports.boardActions({ workItemsRef: ref, panelsRef: { current: panels }, mergedRef: { current: merged }, boardVerbsRef: { current: { starting: (id) => starting && id === 'a' } }, setWorkItems: (n) => { shown = n } })
  return { r: verbs.removeWorkItem('a'), left: ref.current.length, shown }
}
const went = run()
ok('remove-task.4 the canvas verb writes the shorter list to the state and to the mirror', went.r.kind === 'ran' && went.left === 1 && went.shown?.length === 1, JSON.stringify(went))
const stays = { merged: run({ merged: true }), starting: run({ starting: true }), card: run({ panels: [{ kind: 'work', rect: { id: 'k1' }, work: { itemId: 'a' } }] }) }
ok('remove-task.5 the canvas verb asks about the merged view, a start under way and a card, and writes nothing when it refuses',
  Object.values(stays).every((s) => s.r.kind === 'refused' && s.left === 2 && s.shown === undefined), JSON.stringify(stays))
process.exit(failed ? 1 : 0)
