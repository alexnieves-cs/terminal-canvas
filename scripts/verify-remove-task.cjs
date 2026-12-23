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
  [{}, { starting: true }], [{}, { onCanvas: true }], [{}, { inCloud: true }]
].map(([item, around]) => [JSON.stringify([item, around]), removeWorkItem([{ ...draft, ...item }, other], 'a', { ...none, ...around })])
const slipped = kept.filter(([, r]) => r.kind !== 'refused' || !/^"Add login" stays: /.test(r.reason)).map(([k]) => k)
ok('remove-task.2 a lane, a chat, a pull request, a merge, a later state, a start under way, a card or a cloud lane each keeps the task, in a sentence', slipped.length === 0, slipped.join(' '))
ok('remove-task.3 a task that is not there is refused, not ignored', removeWorkItem(list, 'zz', none).kind === 'refused')
process.exit(failed ? 1 : 0)
