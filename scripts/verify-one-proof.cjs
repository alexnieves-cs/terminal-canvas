/* Run with: node scripts/verify-one-proof.cjs
   M1140. What the proof writes into a room's record. The merge has already
   happened when it gets here, so the one thing that must never be true is that
   the room says less than what happened, or something else. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-proof.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/rooms'
    export { noteRoom } from './src/renderer/rules/ask-room'
    export * from './src/renderer/one/proof/record'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const T = require(out)
const say = (x) => JSON.stringify(x)
const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }
const C = (n) => ({ base: 'a'.repeat(40), content: String(n).padStart(32, '0') })
const run = { key: 'k', panelId: 'w', command: 'npm test', exitCode: 0, startedAt: 40, at: 45, tested: C(1), change: C(1) }
const STEPS = [
  { kind: 'assigned', at: 10, by: 'lead', agent: 'p:1' }, { kind: 'built', at: 20, agent: 'p:1', change: C(1) },
  { kind: 'assigned', at: 30, by: 'lead', agent: 'p:2' }, { kind: 'held', at: 50, agent: 'p:2', change: C(1), checks: [run], required: ['npm test'] },
  { kind: 'assigned', at: 60, by: 'lead', agent: 'p:3' }, { kind: 'read', at: 70, agent: 'p:3', change: C(1), clean: true, said: 'fine' }
]
const room = (n, more = {}) => ({
  id: 'r', name: 'R', goal: 'g', rule: 'go', team: [1, 2, 3].map((k) => ({ agentId: `p:${k}`, panelId: String(k) })), plan: [{ itemId: 't' }], memory: [], moves: [], createdAt: 1, rev: 1,
  handovers: [{ itemId: 't', events: STEPS.slice(0, n).reduce((h, e) => must(T.applyEvent(h, e)), { itemId: 't', events: [] }).events }], ...more
})
const merged = { into: 'main', sha: 'f'.repeat(40), at: 90 }
const at = (rooms) => T.stateIn(rooms[0], 't')
const grant = { id: 'r', name: 'R', rule: 'go', risk: 'medium', change: C(1) }

const you = must(T.recordMerge([room(6)], 't', { by: 'you', change: C(1) }, merged, 91))
ok('one-proof.record.1 your accept of what was handed over is yours, with no step left out', at(you).accepted?.by === 'you' && at(you).accepted.skipped.length === 0 && at(you).accepted.merged.sha === merged.sha, say(at(you).accepted))
const early = must(T.recordMerge([room(2)], 't', { by: 'you', change: C(1) }, merged, 91))
ok('one-proof.record.2 accepted before it was tried or read, the record says which steps never happened', say(at(early).accepted?.skipped) === say(['breaking', 'reading']), say(at(early).accepted))
const moved = must(T.recordMerge([room(6)], 't', { by: 'you', change: C(2) }, merged, 91))
ok('one-proof.record.3 what you accepted had moved since it was read: still yours, and the record says it moved and was not checked again', at(moved).accepted?.by === 'you' && moved[0].handovers[0].events.some((e) => e.kind === 'changed' && e.change.content === C(2).content) && at(moved).accepted.skipped.includes('reading'), say(at(moved).accepted))
const none = must(T.recordMerge([room(1)], 't', { by: 'you', change: C(1) }, merged, 91))
ok('one-proof.record.4 merged though nobody ever said it was built: written as merged, and not as a decision the room was asked for', at(none).stage === 'accepted' && at(none).accepted.by === 'outside', say(at(none).accepted))
const byRule = must(T.recordMerge([room(6)], 't', { by: 'rule', grant }, merged, 91))
const wrongRule = must(T.recordMerge([room(6, { rule: 'ask' })], 't', { by: 'rule', grant }, merged, 91))
ok('one-proof.record.5 a rule\'s accept names the rule and its risk; one the room never had is not credited to it', at(byRule).accepted?.by === 'rule' && byRule[0].handovers[0].events.at(-1).risk === 'medium' && at(wrongRule).accepted?.by === 'outside', say([at(byRule).accepted, at(wrongRule).accepted]))
const again = must(T.recordMerge(you, 't', { by: 'outside' }, merged, 95))
ok('one-proof.record.6 said twice it is written once, and the first one stands', again === you && at(again).accepted.by === 'you', '')
ok('one-proof.record.7 a task in no room is left alone', !T.recordMerge([room(6)], 'x', { by: 'outside' }, merged, 91).ok, '')

const items = [{ id: 't', state: 'done', merged }, { id: 'z', state: 'done', merged }]
ok('one-proof.missed.1 only a merge its room does not know of is missed, and rooms not read yet miss nothing', say(T.unrecorded([room(6)], items).map((i) => i.id)) === '["t"]' && T.unrecorded(you, items).length === 0 && T.unrecorded(null, items).length === 0, '')
const live = [{ id: 't', state: 'doing' }]
const asked = [[room(6)], [room(6, { rule: 'ask' })], [room(4)], [room(6, { reviewed: false })], [room(6, { stopped: 5 })], null].map((rs) => T.askable(rs, live).length)
ok('one-proof.ask.1 main is asked only about work at its last step, in a room whose rule may answer, that you have looked over and have not stopped', say(asked) === '[1,0,0,0,0,0]', say(asked))
const blocked = must(T.recordEvent([room(6)], 't', { kind: 'blocked', at: 80, why: 'behind' }))
ok('one-proof.ask.2 once it waits for you, or is merged or done, it is not asked about', T.askable(blocked, live).length === 0 && T.askable([room(6)], items).length === 0, '')
ok('one-proof.ask.3 work written down as stuck waits for you, though the room\'s rule would have answered', T.waitingFor(blocked[0], { requests: [], requestsOf: () => [] })[0]?.kind === 'blocked' && T.waitingFor(room(6), { requests: [], requestsOf: () => [] }).length === 0, '')
const w = (more) => ({ kind: 'waiting', ruleId: 'room:r', reason: 'x', ...more }), MIN = 60_000
const stays = [[w(), false, 4], [w(), false, 5], [w({ behind: true }), true, 19], [w({ behind: true }), true, 20], [w({ running: true }), false, 19], [w({ running: true }), false, 20], [w({ yours: true }), false, 99], [{ kind: 'none' }, false, 99]].map(([a, behind, m]) => T.stays(a, { since: 0, behind }, m * MIN))
ok('one-proof.ask.4 a reason becomes a block after five minutes, or twenty when the branch is behind or a check is running, and never when the room already shows it to you', say(stays) === '[false,true,false,true,false,true,false,false]', say(stays))
const since = [[{ reason: 'a' }, 1], [{ reason: 'a' }, 2], [{ reason: 'a', behind: true }, 3], [{ reason: 'b' }, 4], [null, 5], [{ reason: 'b' }, 6]].map(([n, t]) => T.noteRoom('t', n, t)?.since ?? null)
ok('one-proof.ask.5 the clock runs from when a reason was first given, and starts again only when it changes or goes away', say(since) === '[1,1,3,4,null,6]', say(since))

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
