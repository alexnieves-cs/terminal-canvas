'use strict'
/* Run with: node scripts/verify-one-agents-profile.cjs
   M1252. What an agent's profile says: its record, counted from the rooms, and the words for it.
   What goes wrong silently: praise nobody earned, a cost nobody reported, and somebody else's work in its name.
   Opening it with a click is `verify-one-agents-open.cjs`. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-agents-profile.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `export * from './src/renderer/one/agents/record'\nexport * from './src/renderer/one/agents/words'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', tsconfig: join(ROOT, 'tsconfig.web.json'), alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const M = require(out)
const say = (x) => JSON.stringify(x)
const same = (id, got, want) => ok(id, JSON.stringify(got) === JSON.stringify(want), JSON.stringify(got))

const change = { head: 'a', diff: 'b' }, ANN = 't:ann', BOB = 't:bob', CYD = 't:cyd'
let clock = 0
const e = (kind, agent, more = {}) => ({ kind, at: (clock += 1), ...(agent === undefined ? {} : { agent }), change, ...more })
const built = (a = ANN) => e('built', a), held = (a = BOB) => e('held', a, { checks: [], required: [] }), found = (a = BOB) => e('found', a, { findings: ['x'] })
const read = (clean, a = CYD) => e('read', a, { clean, said: '' }), fixed = (a = ANN) => e('fixed', a), accepted = () => e('accepted', undefined, { by: 'you', merged: { into: 'dev', sha: 's', at: 1 } })
const room = (handovers, more = {}) => ({ id: 'r', name: 'Room', team: [{ agentId: ANN, panelId: 'p1' }, { agentId: BOB, panelId: 'p2' }, { agentId: CYD }], plan: handovers.map((_, i) => ({ itemId: `i${i}` })), handovers: handovers.map((events, i) => ({ itemId: `i${i}`, events })), ...more })
const of = (id, ...handovers) => M.recordOf([room(handovers)], id)
const first = (...events) => of(ANN, events).pieces.find((p) => p.did === 'built')?.outcome

same('profile.record.1 a first version holds only once somebody read it clean or it was accepted', [first(built()), first(built(), held()), first(built(), held(), read(true)), first(built(), accepted())], ['open', 'open', 'held', 'held'])
same('profile.record.2 a fault, a cold no and your own no all mean it came back, however well it ended', [first(built(), found(), fixed(), held(), read(true), accepted()), first(built(), held(), read(false)), first(built(), held(), read(true), e('sent-back', undefined, { by: 'you', words: 'no' }))], ['came back', 'came back', 'came back'])
same('profile.record.3 work changed by somebody else before anybody judged it is no credit to its builder', [first(built(), e('changed', undefined, { by: 'you' }), held(), read(true)), first(built(), e('changed'), held(), read(true)), first(built(), e('changed', ANN), held(), read(true))], ['open', 'open', 'held'])
same('profile.record.9 once it held, only your own no takes that back: a fault after a merge or a later change is of another version', [
  first(built(), held(), read(true), e('updated', undefined, { from: 'x', conflicts: [] }), found()), first(built(), held(), read(true), e('changed', ANN), read(false)), first(built(), held(), read(true), e('changed', ANN), e('sent-back', undefined, { by: 'you', words: 'no' }))], ['held', 'held', 'held'])
same('profile.record.4 a step taken back is not counted', of(BOB, [built(), found(), { kind: 'undone', at: 99, by: 'you' }]).broke, { goes: 0, found: 0 })
{
  const r = of(BOB, [built(), found(), fixed(), found(), fixed(), held(), read(true)], [built(BOB)])
  same('profile.record.5 each agent gets its own part of a piece of work, and nobody else’s', [r.built, r.broke, r.read, r.pieces.map((p) => `${p.itemId} ${p.did}: ${p.words}`)], [{ judged: 0, held: 0 }, { goes: 3, found: 2 }, { goes: 0, back: 0 }, ['i1 built: Built it. Nobody has judged it yet', 'i0 broke: Broke it twice']])
}
{
  const lent = [room([[built(), held()]]), { ...room([[built(), held(), read(true)]]), id: 'other', name: 'Other' }]
  same('profile.record.6 work in every room counts, a room it was lent to too', M.recordOf(lent, ANN).pieces.map((p) => [p.roomId, p.outcome]), [['other', 'held'], ['r', 'open']])
  const moved = [[e('built', ANN, { panelId: 'old' }), held()]]
  same('profile.record.7 the conversations it worked in are its own, and an old one still counts', M.recordOf([room(moved)], ANN).panels, ['p1', 'old'])
}
const good = (n, bad) => M.goodAt(of(ANN, ...Array.from({ length: n }, () => [built(), held(), read(true)]), ...Array.from({ length: bad }, () => [built(), found()])))
ok('profile.good.1 it is too early before three judged pieces, and with enough of them half is nothing to praise', /^Too early/.test(good(2, 0)) && good(2, 2) === 'Nothing stands out in its record yet.' && good(3, 1) === 'Building: 3 of 4 pieces held the first time', say([good(2, 0), good(2, 2), good(3, 1)]))
same('profile.record.8 a piece changed or given up before anybody judged it says that, and never that it is still to be judged', [[built(), e('changed', undefined, { by: 'you' }), held(), read(true), accepted()], [built(), { kind: 'dropped', at: 9, by: 'you', why: 'x' }], [built(), held()], [built(), e('changed', ANN)]].map((h) => of(ANN, h).pieces[0].words), ['Built it. It was changed before anybody judged it', 'Built it. It was given up before anybody judged it', 'Built it. Nobody has judged it yet', 'Built it. Nobody has judged it yet'])
same('profile.now.1 what it is at comes from where the work stands, and one that is away is where it was lent',
  [M.nowOf([room([[e('assigned', ANN, { by: 'lead' })]])], ANN), M.nowOf([room([]), { ...room([]), id: 'b' }].map((r, i) => (i === 0 ? { ...r, team: [{ agentId: ANN, panelId: 'p1', lentTo: 'b' }] } : r)), ANN).roomId, M.nowOf([], ANN)],
  [{ roomId: 'r', panelId: 'p1', itemId: 'i0' }, 'b', {}])

const spent = M.spentOf(['a', 'b', 'c'], (p) => ({ a: 1.2, b: 0 })[p])
same('profile.cost.1 a conversation that gave no figure is said to have given none', M.costWords(spent, 'claude'), '$1.20 over 2 conversations. 1 conversation gave no figure')
same('profile.cost.2 no figure is never nothing, and a little is never $0.00', [M.costWords(M.spentOf(['a'], () => undefined), 'codex'), M.costWords(M.spentOf(['a'], () => undefined), 'claude'), M.costWords(M.spentOf([], () => 1), 'codex'), M.dollars(0.004), M.dollars(0)], ['Codex does not say what it costs', 'No figure yet. It comes with the end of a turn', 'Nothing yet: it has had no conversation', 'under $0.01', '$0.00'])

same('profile.cost.3 a conversation this window knows nothing of is said to be not known, and never to have given no figure or to be closed', [M.costWords(M.spentOf(['a'], () => 'unknown'), 'claude'), M.costWords(M.spentOf(['a', 'b'], (p) => (p === 'a' ? 1 : 'unknown')), 'claude')], ['What its conversation cost is not known here', '$1.00 over 1 conversation. 1 more is not counted, because what it cost is not known here'])

const now = new Date(2026, 11, 24, 15, 0).getTime(), HOUR = 3600e3
ok('profile.when.1 a time that is not today has its day', !/Dec|24/.test(M.when(now - HOUR, now)) && /23/.test(M.when(now - 24 * HOUR, now)), M.when(now - 24 * HOUR, now))
same('profile.plan.1 a window that has opened again says so, and one with no time says nothing', [M.opensWords({ name: '5 hours', used: 1, resetsAt: now - 1 }, now), M.opensWords({ name: '5 hours', used: 1 }, now)], ['It has opened again since', ''])
const chose = (x) => M.choseWords(x === undefined ? undefined : { at: now, ...x }, now).replace(/ at [^.,]*(?=[.,])/, '')
same('profile.chose.1 who chose, why, and whether the lead may change it', [chose(), chose({ by: 'lead', model: 'x', why: 'Small work' }), chose({ by: 'you', model: 'x', fixed: true }), chose({ by: 'you' })],
  ['Nobody has chosen for it. A task that names another program gets that one.', 'The lead chose this. Small work.', 'You chose this, for good. The lead leaves it alone.', 'You took the last choice back.'])
same('profile.still.1 work in hand stays on what it began with, and only then is that said',
  [M.stillWords({ backend: 'codex' }, { backend: 'claude' }, 5, 1), M.stillWords({}, { model: 'x' }, 5, 1), M.stillWords({}, { model: 'x' }, 1, 5), M.stillWords(undefined, { backend: 'codex' }, 5, 1)],
  ['What it has in hand stays on Codex. This is for its next piece of work.', 'What it has in hand stays as it was. This is for its next piece of work.', undefined, undefined])

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length === 0 ? 0 : 1)
