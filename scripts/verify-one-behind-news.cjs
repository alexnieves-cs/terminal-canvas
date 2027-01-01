/* Run with: node scripts/verify-one-behind-news.cjs
   M1408. What the canvas says of the rooms behind it, and the undo stack a room's agent joins without being an edit. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-behind-news.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/renderer/one/behind-news'
    export * from './src/renderer/panels/history'
    export * from './src/renderer/canvas/left-rooms'
    export { waitingLine } from './src/renderer/one/floor/facts'
    export { toastDecision } from './src/renderer/shell/toast-decision'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty' }, define: { window: 'globalThis' }
})
const M = require(out), say = (x) => JSON.stringify(x)

const w = (id, line = 'x', room = 'Exports') => ({ id, line, room, place: { level: 'floor' } })
const all = [w('r/decide/t1/'), w('r/stuck/t1/'), w('r/blocked/t1/'), w('plan/d1'), w('r/lead/redo/t1'), w('r/request//ann/q1'), w('r/question//ann'), w('r/asking/t:ann'), w('outside')]
ok('one-behind.news.1 it says what the canvas cannot: finished work, a stop and a plan, and leaves out what an agent\'s own panel shows', say(M.news(all).map((x) => x.id)) === say(all.slice(0, 5).map((x) => x.id)), say(M.news(all)))
ok('one-behind.news.2 nothing new says nothing, and one thing is said as the room says it', M.newsToast([]) === null && M.newsToast([w('a', 'The plan is ready to read')]).sentence === 'The plan is ready to read')
const many = M.newsToast([w('a', 'x', 'One'), w('b', 'x', 'Two'), w('c', 'x', 'Three'), w('d', 'x', 'Three')])
ok('one-behind.news.3 several are one message, which names two rooms and counts the rest', many.sentence.startsWith('4 things') && /One, Two and 1 more\. To see them: View, then Your Rooms/.test(many.detail), say(many))
const lines = ['decide', 'stuck', 'blocked'].map((kind) => M.waitingLine({ kind, itemId: 't', since: 1, why: 'It went round three times' }, () => 'Ann', () => 'Write it').text)
const kept = [...lines, 'The plan is ready to read', many.sentence].map((sentence) => M.toastDecision({ sentence }, 'attention').kind)
ok('one-behind.news.4 none of it is taken for the count of what needs you, which the canvas keeps to one place', kept.every((k) => k === 'show'), say([lines, kept]))

const plan = { ...w('plan/d1'), plan: {} }
ok('one-behind.news.5 work that cannot go on does not get the mark of something done', [[w('r/stuck/t1/')], [w('r/blocked/t1/'), w('r/decide/t2/')], [w('plan/d1')]].every((x) => M.newsToast(x).outcome === 'refused') && [[w('r/decide/t1/')], [plan, w('r/decide/t1/')]].every((x) => M.newsToast(x).outcome === 'done'))

const add = (ps) => (ps.includes('agent') ? ps : [...ps, 'agent'])
let h = M.pushHistory(M.pushHistory(M.createHistory(['a']), ['a', 'b']), ['a', 'b', 'c'])
h = M.undoHistory(h)
const before = say(h), j = M.joinHistory(h, add)
ok('one-behind.undo.1 an agent\'s panel joins every state there is, so neither undo nor redo takes it away', [j, M.undoHistory(j), M.redoHistory(j)].every((x) => x.present.includes('agent')) && say(h) === before, say(j))
ok('one-behind.undo.2 and it is not an edit: the next undo is still the person\'s own, and what they can redo is kept', say(M.undoHistory(j).present) === say(['a', 'agent']) && say(M.redoHistory(j).present) === say(['a', 'b', 'c', 'agent']) && j.past.length === h.past.length)
ok('one-behind.undo.3 a starter caption that was put away at one of those states is still found at it, so its undo works after an agent came', h.past.every((s, i) => M.joinedState(h, j, s) === j.past[i]) && M.joinedState(h, j, h.present) === j.present && M.joinedState(h, j, h.future[0]) === j.future[0] && M.joinedState(h, j, add) === add)
M.leftRooms()
const first = [M.sayLeft(), M.sayLeft(), M.takeSeen(), M.takeSeen()]
M.leftRooms(); M.inRooms()
ok('one-behind.left.1 what is said on the way out is said once, and not at a launch or after going straight back', say(first) === say([true, false, true, false]) && !M.sayLeft() && !M.takeSeen(), say(first))

const bad = results.filter((r) => !r.pass)
console.log(`${results.length - bad.length}/${results.length} checks passed`)
process.exit(bad.length === 0 ? 0 : 1)
