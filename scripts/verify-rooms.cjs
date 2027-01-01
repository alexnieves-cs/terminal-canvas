/* Run with: node scripts/verify-rooms.cjs
   M1030. A room: the handover between agents, when it asks you, every move and
   its undo, and what survives being saved.

   Plain node. What these guard is SILENT in a running app: an agent checking
   its own work under another name, a stage reached on evidence about an older
   change, a rule nobody gave, a layout that opens with a room missing and says
   nothing. The random walks at the end of the handover and the moves are the
   ones that find what nobody thought to write down; a failure prints its seed. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/rooms.cjs')
buildSync({ entryPoints: [join(ROOT, 'src/shared/rooms/index.ts')], outfile: out, bundle: true, platform: 'node', format: 'cjs' })
const M = require(out)
/* A second entry for the two things only main can say. */
const mainOut = join(ROOT, 'out/verify/rooms-main.cjs')
buildSync({ entryPoints: [join(ROOT, 'src/main/review-identity.ts')], outfile: mainOut, bundle: true, platform: 'node', format: 'cjs', external: ['electron'] })
const EMPTY_REVIEW_CONTENT = require(mainOut).EMPTY_REVIEW_CONTENT
/* The layout as the app keeps it: the parser, the store, a restore, and the window's client. */
const storeOut = join(ROOT, 'out/verify/rooms-store.cjs')
buildSync({
  stdin: { contents: "export { parseLayout, serialiseLayout } from './src/shared/layout-schema'\nexport { createLayoutStore } from './src/main/layout-store'\nexport { restoreFromSnapshot } from './src/main/layout-snapshots'\nexport { createRoomsClient, roomsClient } from './src/renderer/rooms/rooms-client'", resolveDir: ROOT, loader: 'ts' },
  outfile: storeOut, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const S = require(storeOut)

const check = (id, test) => {
  try { const r = test(); ok(id, r === true || r.pass === true, r === true ? '' : JSON.stringify(r)?.slice(0, 1500)) } catch (error) { ok(id, false, error.stack) }
}
const eq = require('node:util').isDeepStrictEqual
const parse = (raw) => { const warnings = []; return { rooms: M.parseRooms(raw, warnings), warnings } }
const rnd = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const pick = (r, xs) => xs[Math.floor(r() * xs.length)]

const change = (n) => ({ base: 'abc123', content: n.toString(16).padStart(32, '0') })
const EMPTY = { base: 'abc123', content: EMPTY_REVIEW_CONTENT }
const run = (n, at, exitCode = 0, command = 'npm test', more = {}) => ({ key: `ledger:p:${at}`, panelId: 'checks', command, exitCode, startedAt: at, at, tested: change(n), change: change(n), ...more })
/* Nothing waits unless a check says so; the app has to say it every time. */
const rec = (room, id, event, waiting = []) => M.recordHandover(room, id, event, waiting)
const merged = { into: 'main', sha: 'f00d', at: 90 }
const [ADA, BO, CY, DEE] = ['t:ada', 't:bo', 'p:c3', 't:dee']

const E = {
  give: (agent, at, by = 'lead') => ({ kind: 'assigned', agent, at, by }),
  built: (agent, n, at) => ({ kind: 'built', agent, at, change: change(n) }),
  fixed: (agent, n, at) => ({ kind: 'fixed', agent, at, change: change(n) }),
  found: (agent, n, at) => ({ kind: 'found', agent, at, change: change(n), findings: ['Two clicks run it twice'] }),
  held: (agent, n, at, checks = [run(n, at)], required = ['npm test']) => ({ kind: 'held', agent, at, change: change(n), checks, required }),
  read: (agent, n, at, clean = true) => ({ kind: 'read', agent, at, change: change(n), clean, said: 'Reads well' }),
  back: (by, at) => ({ kind: 'undone', by, at }),
  drop: (by, at, why = 'Not needed') => ({ kind: 'dropped', by, at, why }),
  blocked: (at, why = 'Nobody left to break it') => ({ kind: 'blocked', at, why }),
  outside: (at) => ({ kind: 'accepted', by: 'outside', at, merged }),
  changed: (n, at, agent) => ({ kind: 'changed', at, change: change(n), ...(agent ? { agent } : {}) }),
  mine: (n, at) => ({ kind: 'accepted', by: 'you', at, change: change(n), merged }),
  rule: (n, at, rule, risk) => ({ kind: 'accepted', by: 'rule', rule, risk, at, change: change(n), merged })
}
/** Every event, or the first refusal. */
const walk = (events, h = { itemId: 'w', events: [] }) => {
  for (const e of events) { const r = M.applyEvent(h, e); if (!r.ok) return { refused: r.reason, at: e.kind, h }; h = r.value }
  return { h, s: M.handoverState(h) }
}
const TO_BREAK = [E.give(ADA, 1), E.built(ADA, 1, 2)]
const TO_READ = [...TO_BREAK, E.give(BO, 3), E.held(BO, 1, 5)]
const TO_DECIDE = [...TO_READ, E.give(CY, 6), E.read(CY, 1, 7)]
const refuses = (before, event, words) => { const r = walk([...before, event]); return (r.refused !== undefined && r.at === event.kind && (words === undefined || r.refused.includes(words))) || { got: r.refused ?? r.s, wanted: words } }

const ls = { tool: 'Bash', input: { command: 'npm test' } }, rm = { tool: 'Bash', input: { command: 'cd x && rm -rf y' } }
const base = (over = {}) => ({ ...M.newRoom({ id: 'web', name: 'Web app', goal: 'Members can take their recipes with them', at: 1 }).value, ...over })
const works = (n, p = 'w') => Array.from({ length: n }, (_, i) => ({ itemId: `${p}${i + 1}` }))
const facts = (over = {}) => ({ requests: [], requestsOf: () => [ls], ...over })

/* ── The handover ─────────────────────────────────────────────────────── */

check('handover.path.1 build, break, fix, break again, read cold, accepted by you: each stage in turn', () => {
  const steps = [
    [E.give(ADA, 1), 'building'], [E.built(ADA, 1, 2), 'breaking'], [E.give(BO, 3), 'breaking'], [E.found(BO, 1, 4), 'fixing'],
    [E.give(ADA, 5), 'fixing'], [E.fixed(ADA, 2, 5), 'breaking'], [E.give(BO, 6), 'breaking'], [E.held(BO, 2, 7), 'reading'], [E.give(CY, 8), 'reading'],
    [E.read(CY, 2, 9), 'deciding'], [E.mine(2, 10), 'accepted']]
  let h = { itemId: 'w', events: [] }
  for (const [e, stage] of steps) { const r = M.applyEvent(h, e); if (!r.ok || M.handoverState(r.value).stage !== stage) return { pass: false, e, r }; h = r.value }
  const s = M.handoverState(h)
  return { pass: s.accepted.by === 'you' && s.accepted.skipped.length === 0 && s.agent === undefined, s }
})
check('handover.path.2 work that comes back is nobody\'s until it is given again, and says who built it and what was found', () => {
  const at = [...TO_BREAK, E.give(BO, 3), E.found(BO, 1, 4)], { s } = walk(at)
  return { pass: s.stage === 'fixing' && s.agent === undefined && s.builder === ADA && eq(s.findings, ['Two clicks run it twice']) && refuses(at, E.fixed(ADA, 2, 5), 'Nobody has been given') === true && M.whoCouldTake(s, [CY, BO, ADA])[0] === ADA, s }
})
check('handover.who.1 the builder cannot be given the breaking or the reading', () => {
  const a = refuses(TO_BREAK, E.give(ADA, 3), 'built this'), b = refuses(TO_READ, E.give(ADA, 6), 'built this')
  return { pass: a === true && b === true, a, b }
})
check('handover.who.2 the breaker cannot read it, build it or fix it', () => {
  const a = refuses(TO_READ, E.give(BO, 6), 'tried to break'), b = refuses([...TO_BREAK, E.give(BO, 3), E.found(BO, 1, 4)], E.give(BO, 5), 'tried to break')
  return { pass: a === true && b === true, a, b }
})
check('handover.who.3 a reader who sent it back can neither fix it nor break it', () => {
  const back = [...TO_READ, E.give(CY, 6), E.read(CY, 1, 7, false)]
  const a = refuses(back, E.give(CY, 8), 'read this'), b = refuses([...back, E.give(ADA, 8), E.fixed(ADA, 2, 8)], E.give(CY, 9), 'read this')
  return { pass: a === true && b === true, a, b }
})
check('handover.who.4 only the agent holding the work reports on it', () => {
  const a = refuses(TO_BREAK, E.held(BO, 1, 3), 'Nobody has been given'), b = refuses([...TO_BREAK, E.give(BO, 3)], E.held(CY, 1, 4), 'Another agent')
  return { pass: a === true && b === true, a, b }
})
check('handover.who.5 a teammate is one agent in every panel; a conversation with no teammate is its panel', () =>
  M.agentIdOf({ teammateId: 'ada', panelId: 'c1' }) === ADA && M.agentIdOf({ teammateId: 'ada', panelId: 'c9' }) === ADA && M.agentIdOf({ panelId: 'c3' }) === CY && M.agentIdOf({}) === undefined)

const breaking = [...TO_BREAK, E.give(BO, 4)]
check('handover.evidence.1 a build that changed nothing is not a build', () => {
  const a = refuses([E.give(ADA, 1)], { kind: 'built', agent: ADA, at: 2, change: EMPTY }, 'Nothing was changed')
  const b = refuses([...breaking, E.found(BO, 1, 5), E.give(ADA, 6)], E.fixed(ADA, 1, 6), 'same change')
  return { pass: a === true && b === true && M.NO_CHANGE === EMPTY_REVIEW_CONTENT, a, b }
})
check('handover.evidence.2 "it holds" needs a check that passed, on this change, since the breaker took it', () => {
  const t = [
    refuses(breaking, E.held(BO, 1, 5, []), 'Nothing was run'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 3)]), 'before the breaker'),
    refuses(breaking, E.held(BO, 1, 5, [run(2, 5)]), 'different change'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 5, 1)]), 'failed'),
    refuses(breaking, E.held(BO, 1, 6, [run(1, 5, 0), run(1, 6, 1)]), 'failed'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 5), run(1, 5, 1, 'npm run lint')]), 'failed'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 5, 0, ' ')])),
    // Started before the breaker had it and ended after: the builder's own run, still going.
    refuses(breaking, E.held(BO, 1, 6, [run(1, 6, 0, 'npm test', { startedAt: 2 })]), 'before the breaker'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 9)]), 'not ended'),
    refuses(breaking, E.held(BO, 1, 9, [run(1, 6, 0, 'npm test', { startedAt: 8 })]), 'not ended'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 5)], ['npm test', 'npm run lint']), 'npm run lint has not been run'),
    refuses([E.give(ADA, 1), { ...E.built(ADA, 1, 2), panelId: 'c1' }, E.give(BO, 4)], E.held(BO, 1, 5, [run(1, 5, 0, 'npm test', { panelId: 'c1' })]), 'another agent')
  ]
  return { pass: t.every((x) => x === true) && walk([...breaking, E.held(BO, 1, 6, [run(1, 6, 0)])]).s?.stage === 'reading' && refuses(breaking, E.held(BO, 1, 6, [run(1, 6, 0, 'ls')], []), 'names no check') === true &&
    // Its own panel is where a breaker usually runs them.
    walk([...TO_BREAK, { ...E.give(BO, 4), panelId: 'c2' }, E.held(BO, 1, 6, [run(1, 6, 0, 'npm test', { panelId: 'c2' })])]).s?.stage === 'reading', t }
})
check('handover.evidence.3 a finding, a read, a sent-back and a drop each need words', () => {
  const t = [
    refuses(breaking, { ...E.found(BO, 1, 5), findings: ['  '] }), refuses([...TO_READ, E.give(CY, 6)], { ...E.read(CY, 1, 7), said: '' }),
    refuses(TO_DECIDE, { kind: 'sent-back', by: 'you', at: 8, words: ' ' }), refuses(TO_BREAK, { kind: 'dropped', by: 'lead', at: 8, why: '' })]
  return { pass: t.every((x) => x === true), t }
})
check('handover.evidence.4 accepted needs the merge, and of the change that was read', () => {
  const t = [refuses(TO_DECIDE, { ...E.mine(1, 8), merged: { ...merged, sha: '' } }, 'missing something'), refuses(TO_DECIDE, { ...E.mine(1, 8), merged: { ...merged, into: '' } }, 'missing something'), refuses(TO_DECIDE, E.mine(2, 8), 'changed after')]
  return { pass: t.every((x) => x === true), t }
})
check('handover.evidence.5 every stage says what it needs', () =>
  ['building', 'breaking', 'fixing', 'reading', 'deciding', 'accepted', 'dropped'].every((s) => typeof M.STAGE_NEEDS[s] === 'string' && M.STAGE_NEEDS[s].length > 10))

check('handover.stale.1 work that changes after a check goes back to be checked, from reading and from deciding', () => {
  const a = walk([...TO_READ, E.changed(2, 8)]).s, b = walk([...TO_DECIDE, E.changed(2, 8)]).s
  return { pass: a.stage === 'breaking' && b.stage === 'breaking' && b.change.content === change(2).content && b.agent === undefined, a, b }
})
check('handover.stale.2 a change during the breaking makes the earlier run worthless and leaves the breaker on it', () => {
  const s = [...breaking, E.changed(2, 6, DEE)]
  const a = walk(s).s, b = refuses(s, E.held(BO, 2, 7, [run(2, 5)]), 'before the breaker')
  return { pass: walk([...breaking, { ...E.changed(2, 6), by: 'you' }]).s.agent === BO && a.agent === BO && a.since === 6 && b === true && !('agent' in walk([...TO_BREAK, E.changed(2, 6)]).s) && walk([...TO_READ, E.give(CY, 6), E.changed(2, 7)]).s.agent === undefined, a, b }
})
check('handover.stale.3 whoever changed it is a builder now: the breaker that edited it can no longer break or read it', () => {
  const s = [...breaking, E.changed(2, 6, BO)]
  const a = walk(s).s, b = refuses(s, E.give(BO, 7), 'built this')
  return { pass: a.agent === undefined && a.builders.includes(BO) && !a.breakers.includes(BO) && b === true, a, b }
})
check('handover.stale.4 an unchanged change is not a change, and an unhanded one cannot go stale', () =>
  refuses(TO_DECIDE, E.changed(1, 8), 'same change') === true && refuses([E.give(ADA, 1)], E.changed(1, 8), 'being worked on') === true && refuses([E.give(ADA, 1)], E.changed(1, 8, ADA), 'being worked on') === true)

check('handover.rounds.1 the third time it comes back broken it waits for you, and the lead cannot restart it', () => {
  const s = [...TO_BREAK]
  let at = 3
  for (let n = 1; n <= 3; n += 1) { s.push(E.give(BO, at++), E.found(BO, n, at++)); if (n < 3) s.push(E.give(ADA, at++), E.fixed(ADA, n + 1, at++)) }
  const a = walk(s).s
  const b = refuses(s, E.give(ADA, at), 'waits for you'), c = refuses(s, E.fixed(ADA, 9, at), 'Nobody has been given')
  const d = walk([...s, E.give(ADA, at, 'you')]).s
  return { pass: a.stuck && a.agent === undefined && b === true && c === true && !d.stuck && d.agent === ADA && d.rounds === 0, a, b, c, d }
})
check('handover.you.1 you can accept early, and the record says which steps never happened', () => {
  const a = walk([...TO_BREAK, E.mine(1, 9)]).s, b = walk([...TO_READ, E.mine(1, 9)]).s
  return { pass: eq(a.accepted.skipped, ['breaking', 'reading']) && eq(b.accepted.skipped, ['reading']) && refuses([E.give(ADA, 1)], E.mine(1, 9), 'Nothing has been built') === true, a, b }
})
check('handover.rule.1 a rule never accepts early, never in Ask me, and never a risky or unrecorded piece in Ask if risky', () => {
  const t = [
    refuses(TO_READ, E.rule(1, 9, 'go', 'low'), 'Only work'), refuses(TO_DECIDE, E.rule(1, 9, 'ask', 'low'), 'asks you'),
    refuses(TO_DECIDE, E.rule(1, 9, 'ask-risky', 'high'), 'risky'), refuses(TO_DECIDE, E.rule(1, 9, 'ask-risky', 'unknown'), 'not recorded')]
  return { pass: t.every((x) => x === true) && walk([...TO_DECIDE, E.rule(1, 9, 'ask-risky', 'medium')]).s?.accepted.by === 'rule' && walk([...TO_DECIDE, E.rule(1, 9, 'go', 'high')]).s?.accepted.by === 'rule', t }
})
check('handover.undo.1 you take back the newest step and the record keeps both', () => {
  const r = walk([...TO_DECIDE, { kind: 'undone', by: 'you', at: 8 }])
  return { pass: r.s?.stage === 'reading' && r.s.agent === undefined && eq(r.s.readers, [CY]) && r.h.events.length === TO_DECIDE.length + 1, r }
})
check('handover.undo.2 a merge and a change to the work cannot be taken back, and the lead cannot take back a finding', () => {
  const back = (by) => ({ kind: 'undone', by, at: 20 })
  const t = [
    refuses([...TO_DECIDE, E.mine(1, 8)], back('you'), 'merged'), refuses([...TO_DECIDE, E.changed(2, 8)], back('you'), 'did change'),
    refuses([...breaking, E.found(BO, 1, 5)], back('lead'), 'Only you'), refuses([], back('you'), 'Nothing has happened')]
  return { pass: t.every((x) => x === true) && walk([...breaking, back('lead')]).s?.agent === undefined, t }
})
check('handover.side.1 an agent takes its side when it is given the work: taking that back, or giving it to another, does not free it to check', () => {
  const undone = [E.give(ADA, 1), E.back('you', 2), E.give(DEE, 3), E.built(DEE, 1, 4)]
  const passed = [E.give(ADA, 1), E.give(DEE, 3), E.built(DEE, 1, 4)]
  const reader = [...TO_READ, E.give(CY, 6), E.back('lead', 7), E.changed(2, 8, DEE)]
  const t = [refuses(undone, E.give(ADA, 5), 'built this'), refuses(passed, E.give(ADA, 5), 'built this'), refuses(reader, E.give(CY, 9), 'read this')]
  return { pass: t.every((x) => x === true), t }
})
check('handover.side.2 an agent seen editing while another fixes becomes a builder, and the fixer keeps the work', () => {
  const s = [...breaking, E.found(BO, 1, 5), E.give(ADA, 6), E.changed(2, 7, DEE)]
  const a = walk(s).s, b = refuses([...s, E.fixed(ADA, 2, 8)], E.give(DEE, 9), 'built this')
  return { pass: a.agent === ADA && a.builders.includes(DEE) && b === true, a, b }
})
check('handover.alias.1 one conversation under two names cannot be on both sides', () => {
  const t = [
    refuses([{ ...E.give(ADA, 1), panelId: 'c3' }, E.built(ADA, 1, 2)], E.give(CY, 3), 'another name'),
    refuses([{ ...E.give(ADA, 1), panelId: 'c1' }, E.built(ADA, 1, 2)], { ...E.give(BO, 3), panelId: 'c1' }, 'another name')]
  return { pass: t.every((x) => x === true), t }
})
check('handover.over.1 nothing follows a merge; a drop can be taken back, and followed only by a merge that happened outside the room', () => {
  const all = [E.give(DEE, 9), E.built(ADA, 2, 9), E.held(BO, 1, 9), E.read(CY, 1, 9), E.changed(2, 9), E.blocked(9), E.mine(1, 9), E.rule(1, 9, 'go', 'low'), E.outside(9), E.drop('you', 9), { kind: 'sent-back', by: 'you', at: 9, words: 'no' }]
  const bad = all.filter((e) => refuses([...TO_DECIDE, E.mine(1, 8)], e, 'already merged') !== true || (e.by !== 'outside' && refuses([...TO_DECIDE, E.drop('you', 8)], e, 'was dropped') !== true))
  const merged = walk([...TO_DECIDE, E.drop('you', 8), E.outside(9)]).s
  const back = walk([...TO_DECIDE, E.drop('you', 8), E.back('you', 9)]).s
  return { pass: bad.length === 0 && back.stage === 'deciding' && merged.stage === 'accepted' && merged.accepted.skipped.length === 2, bad, back }
})
check('handover.back.1 only finished work is sent back, with your words on it and the count started again', () => {
  const back = { kind: 'sent-back', by: 'you', at: 20, words: 'Wrong file' }
  const once = [...breaking, E.found(BO, 1, 5), E.give(ADA, 6), E.fixed(ADA, 2, 7), E.give(BO, 8), E.held(BO, 2, 9), E.give(CY, 10), E.read(CY, 2, 11)]
  const s = walk([...once, back]).s
  return { pass: walk(once).s.rounds === 1 && s.stage === 'fixing' && s.rounds === 0 && eq(s.findings, ['Wrong file']) && refuses(TO_READ, back, 'not waiting') === true && refuses(TO_DECIDE, { ...back, by: 'lead' }, 'missing something') === true, s }
})
check('handover.found.1 a finding is about this change, and a check beside it is one that failed on this change or on the breaker\'s own test', () => {
  const with_ = (more) => ({ ...E.found(BO, 1, 5), ...more })
  const t = [
    refuses(breaking, E.found(BO, 2, 5), 'different change'), refuses(breaking, with_({ check: run(1, 5, 0) }), 'does not show'), refuses(breaking, with_({ check: run(2, 5, 1) }), 'does not show'),
    refuses(breaking, with_({ check: { command: 'x' } }), 'missing something'), refuses(breaking, with_({ on: 'x' }), 'missing something'), refuses(breaking, with_({ findings: Array(M.FINDINGS_MAX + 1).fill('x') }), 'missing something')]
  const own = walk([...breaking, with_({ on: change(7), check: run(7, 5, 1) })]).s
  return { pass: t.every((x) => x === true) && walk([...breaking, with_({ check: run(1, 5, 1) })]).s?.stage === 'fixing' && own?.change.content === change(7).content, t, own }
})
check('handover.blocked.1 work that cannot go on waits for you: the lead can neither move it, drop it nor have a rule accept it', () => {
  const s = [...TO_DECIDE, E.blocked(8, 'The merge failed')], early = [...TO_BREAK, E.blocked(3)]
  const t = [refuses(s, E.rule(1, 9, 'go', 'low'), 'blocked'), refuses(early, E.give(BO, 4), 'blocked'), refuses(early, E.drop('lead', 4), 'only you'), refuses(TO_BREAK, E.blocked(3, ' '), 'in the way'), refuses(TO_DECIDE, E.drop('lead', 8), 'only you')]
  const on = walk([...early, E.give(BO, 4, 'you')]).s
  return { pass: t.every((x) => x === true) && walk(early).s.blocked === 'Nobody left to break it' && walk(early).s.stage === 'breaking' && on.blocked === undefined && on.agent === BO, t, on }
})
check('handover.outside.1 work merged by something else is over, whatever step it was at, and says which steps never happened', () => {
  const a = walk([E.give(ADA, 1), E.outside(2)]).s, b = walk([...TO_READ, E.outside(9)]).s
  return { pass: a.stage === 'accepted' && a.accepted.by === 'outside' && eq(a.accepted.skipped, ['building', 'breaking', 'reading']) && eq(b.accepted.skipped, ['reading']), a, b }
})
check('handover.yours.1 a change you made yourself goes to be checked like any other', () => {
  const mine = (n, at) => ({ ...E.changed(n, at), by: 'you' })
  const s = walk([E.give(ADA, 1), mine(1, 2)]).s
  return { pass: s.stage === 'breaking' && s.agent === undefined && s.builders.includes(ADA) && refuses(TO_BREAK, { ...mine(2, 3), agent: ADA }, 'missing something') === true && refuses([E.give(ADA, 1)], { ...mine(1, 2), change: EMPTY }, 'Nothing was changed') === true && refuses([...breaking, E.found(BO, 1, 5)], mine(1, 6), 'same change') === true, s }
})
check('handover.updated.1 the branch moved on: the work is checked again, or its builder settles the clash first, and keeping its own version is an answer', () => {
  const up = (n, at, conflicts = []) => ({ kind: 'updated', at, change: change(n), from: 'main', conflicts })
  const clean = walk([...TO_DECIDE, up(2, 8)]).s, clash = walk([...TO_DECIDE, up(2, 8, ['a.ts'])]).s
  const kept = walk([...TO_DECIDE, up(2, 8, ['a.ts']), E.give(ADA, 9), E.fixed(ADA, 2, 10)]).s
  const later = [...TO_DECIDE, up(2, 8, ['a.ts']), E.give(ADA, 9), E.fixed(ADA, 2, 10), E.give(BO, 11), E.found(BO, 2, 12), E.give(ADA, 13)]
  const no = [refuses(TO_READ, up(2, 9), 'still being worked on'), refuses(TO_DECIDE, up(1, 8), 'same change'), refuses([...TO_DECIDE, up(2, 8)], E.back('you', 9), 'cannot be taken back'), refuses([...TO_DECIDE, up(2, 8)], E.mine(1, 9)), refuses(later, E.fixed(ADA, 2, 14), 'found broken')]
  return { pass: clean.stage === 'breaking' && clash.stage === 'fixing' && eq(clash.findings, ['a.ts']) && kept.stage === 'breaking' && kept.settle === undefined && no.every((x) => x === true), clean, clash, kept, no }
})
check('handover.updated.2 the branch moving on never answers what waits for you, a clash needs its files named, and a room saved before that was so keeps its history', () => {
  const up = (conflicts) => ({ kind: 'updated', at: 9, change: change(2), from: 'main', conflicts }), room = (events) => base({ plan: works(1), handovers: [{ itemId: 'w1', events }] })
  const stuck = [...TO_DECIDE, E.blocked(8, 'It could not be merged')], says = (events, e) => { const r = rec(room(events), 'w1', e); return r.ok ? 'kept' : r.reason }
  const old = [...stuck, up(['a.ts'])], read = parse([room(old)])
  const t = [says(stuck, up([])), says(stuck, up(['a.ts'])), says(TO_DECIDE, up([' ', 'a.ts'])), says(TO_DECIDE, up(['a.ts'])), says(TO_DECIDE, up([]))]
  return { pass: t.slice(0, 2).every((x) => x.includes('waits for you')) && t[2].includes('only spaces') && t[3] === 'kept' && t[4] === 'kept' && read.warnings.length === 0 && read.rooms[0].handovers[0].events.length === old.length, t, read }
})
check('rule.stopped.2 in a stopped room begun work is given on by you alone', () => {
  const room = base({ rule: 'go', plan: works(1), handovers: [{ itemId: 'w1', events: TO_BREAK }], team: [{ agentId: ADA }, { agentId: BO }], stopped: 5 }), { stopped: _s, ...going } = room
  const give = (r, by) => M.recordHandover(r, 'w1', E.give(BO, 9, by), []).ok
  return { pass: !give(room, 'lead') && give(room, 'you') && give(going, 'lead') }
})
check('rule.stopped.1 in a stopped room the lead starts nothing and no rule accepts, and anything unreadable there still counts as stopped', () => {
  const room = base({ rule: 'go', plan: works(1), handovers: [{ itemId: 'w1', events: TO_DECIDE }] })
  const held = parse([{ ...room, stopped: 5 }]).rooms[0], odd = parse([{ ...room, stopped: 'yes' }]).rooms[0], free = parse([room]).rooms[0]
  return { pass: held.stopped === 5 && odd.stopped === 0 && !('stopped' in free) && [held, odd].every((r) => M.startProblem(r, []) !== null && !M.ruleAccepts(r, 'w1', [ls]).ok) && M.startProblem(free, []) === null && M.ruleAccepts(free, 'w1', [ls]).ok, held, odd }
})
check('handover.empty.1 work that came to nothing can be found wanting or accepted by you, never held, read or accepted by a rule', () => {
  const none = (e) => ({ ...e, change: EMPTY })
  const s = [...TO_BREAK, none(E.changed(1, 3)), E.give(BO, 4)]
  const t = [refuses(s, { ...none(E.held(BO, 1, 5)), checks: [run(1, 5, 0, 'npm test', { tested: EMPTY, change: EMPTY })] }, 'nothing in it')]
  return { pass: t.every((x) => x === true) && walk([...s, none(E.found(BO, 1, 5))]).s?.stage === 'fixing' && walk([...s, none(E.mine(1, 5))]).s?.stage === 'accepted', t }
})
check('handover.undo.3 the lead takes back only what the lead did', () => {
  const t = [refuses([E.give(ADA, 1, 'you')], E.back('lead', 2), 'Only you'), refuses([...TO_BREAK, E.drop('you', 3)], E.back('lead', 4), 'Only you')]
  return { pass: t.every((x) => x === true) && walk([...TO_BREAK, E.drop('lead', 3), E.back('lead', 4)]).s?.stage === 'breaking', t }
})
check('handover.could.1 who could take it: nobody on the wrong side, no bad ids, and the ones who have not seen it first', () => {
  const s = walk([E.give(DEE, 1), E.give(ADA, 2), E.built(ADA, 1, 3), E.give(BO, 4), E.changed(2, 5, ADA)]).s
  const back = walk([...breaking, E.found(BO, 1, 5)]).s
  return { pass: eq(M.whoCouldTake(s, [ADA, BO, 'nobody', DEE, CY]), [CY, BO]) && eq(M.whoCouldTake(back, [CY, ADA, BO]), [ADA, CY]) && eq(M.whoCouldTake(walk(TO_DECIDE).s, [DEE]), []), s: M.whoCouldTake(s, [ADA, BO, DEE, CY]) }
})
check('handover.check.1 a check record becomes evidence only with an exit code, the content it ran on, and a start', () => {
  const rec = { key: 'ledger:c1:40', panelId: 'c1', command: 'npm test', exitCode: 0, at: 60, tested: change(1), source: 'ledger', observed: 'observed' }
  const of = (r, now = { change: change(1), here: change(1) }) => M.handoverCheckOf(r, now)
  const a = of(rec), { exitCode: _e, ...open } = rec, { tested: _t, ...blind } = rec
  return { pass: a?.startedAt === 40 && a.at === 60 && a.panelId === 'c1' && of(open) === null && of(blind) === null && of({ ...rec, key: 'ledger' }) === null && of({ ...rec, observed: 'running' }) === null, a }
})
check('handover.time.1 a clock set back does not freeze the piece: it is kept as it was said, and a check run since then counts', () => {
  const late = [E.give(ADA, 1000), E.built(ADA, 1, 1001), E.give(BO, 100)]
  const r = walk([...late, E.held(BO, 1, 300, [run(1, 200)])])
  return { pass: r.s?.stage === 'reading' && r.h.events[2].at === 100 && refuses(late, E.held(BO, 1, 300, [run(1, 90)]), 'before the breaker') === true && refuses(TO_BREAK, E.give(BO, NaN), 'missing something') === true && refuses(TO_BREAK, E.give(BO, Infinity), 'missing something') === true, r }
})
/* What the app really has: a change measured from where the lane began, and runs stamped against the HEAD of the moment. */
const HEAD = (n) => ({ base: 'def456', content: n.toString(16).padStart(32, '0') })
const watched = (command, more = {}) => ({ key: 'watcher:v:5', panelId: 'v', command, exitCode: 0, at: 6, tested: HEAD(9), source: 'watcher', observed: 'passed', outcome: 'passed', context: { cwd: '/w' }, ...more })
check('handover.base.1 work its agent has committed can pass: the run is judged at its own commit and the change from where the lane began', () => {
  const c = M.handoverCheckOf(watched('npm test'), { change: change(1), here: HEAD(9) })
  const own = M.handoverCheckOf(watched('npm test', { exitCode: 1 }), { change: change(7), here: HEAD(9) })
  const t = [
    refuses(breaking, E.held(BO, 1, 7, [M.handoverCheckOf(watched('npm test'), { change: change(2), here: HEAD(9) })]), 'different change'),
    // One commit for both: then what it ran on is what was built, or it is not.
    refuses(breaking, E.held(BO, 1, 7, [{ ...c, tested: change(2) }]), 'different change'), refuses(breaking, E.held(BO, 1, 7, [{ ...c, change: undefined }]), 'missing something')]
  return { pass: eq(c.tested, HEAD(9)) && walk([...breaking, E.held(BO, 1, 7, [c])]).s?.stage === 'reading' && walk([...breaking, { ...E.found(BO, 1, 7), on: change(7), check: own }]).s?.stage === 'fixing' && t.every((x) => x === true), c, t }
})
check('handover.base.2 a run is not evidence when the folder has moved since, or when nobody could read it again', () =>
  M.handoverCheckOf(watched('npm test'), { change: change(1), here: HEAD(8) }) === null && M.handoverCheckOf(watched('npm test'), { change: change(1), here: undefined }) === null && M.handoverCheckOf(watched('npm test'), { change: change(1), here: change(9) }) === null)
check('handover.command.1 a check the app ran through the shell, or joined to the others, is the check the task asks for', () => {
  const via = (command) => M.handoverCheckOf(watched(command), { change: change(1), here: HEAD(9) })
  const held = (command, required) => walk([...breaking, E.held(BO, 1, 7, [via(command)], required)])
  const odd = 'npm test -- "a b" > out.txt'
  return { pass: via(`/bin/sh -c ${odd}`).command === odd && held(`/bin/sh -c ${odd}`, [odd]).s?.stage === 'reading' && held('/bin/sh -c npm test && npm run lint', ['npm test', 'npm run lint']).s?.stage === 'reading' && held('npm run lint', ['npm  run lint']).s?.stage === 'reading' &&
    // A failure thrown away is not a pass, and neither is a word in a quote.
    held('/bin/sh -c npm test || true', ['npm test']).refused?.includes('has not been run') && held('/bin/sh -c npm test && npm run lint\ntrue', ['npm test']).refused?.includes('has not been run') && held('/bin/sh -c echo "x && npm test"', ['npm test']).refused?.includes('has not been run') && via('/bin/sh -c npm test').command === '/bin/sh -c npm test', got: held(`/bin/sh -c ${odd}`, [odd]) }
})
check('handover.unseen.1 an edit nobody was seen making takes the work from the breaker, and nobody who has had it can check it again', () => {
  const a = [...breaking, E.changed(2, 6)], b = [...TO_DECIDE, E.changed(2, 8)], c = [...breaking, E.found(BO, 1, 5), E.changed(2, 6)]
  const t = [refuses(a, E.held(BO, 2, 7, [run(2, 7)]), 'Nobody has been given'), refuses(a, E.give(BO, 7), 'built this'), refuses(b, E.give(BO, 9), 'built this'), refuses(b, E.give(CY, 9), 'built this'), refuses([...c, E.give(ADA, 7), E.fixed(ADA, 3, 8)], E.give(BO, 9), 'built this'), refuses([], E.changed(1, 1), 'Nobody has started'), refuses(c, E.changed(2, 7), 'already known'), refuses([...c, E.changed(4, 7, DEE)], E.changed(4, 8, DEE), 'already known')]
  return { pass: t.every((x) => x === true) && walk([...b, E.give(DEE, 9)]).s?.agent === DEE, t }
})
check('handover.waits.1 an agent\'s edit does not answer what waits for you; your own does, and starts the count again', () => {
  const s = [...TO_BREAK, E.blocked(3, 'No check')], mine = (n, at) => ({ ...E.changed(n, at), by: 'you' })
  const stuck = [...TO_BREAK]
  let at = 3
  for (let n = 1; n <= M.ROUNDS_MAX; n += 1) { stuck.push(E.give(BO, at++), E.found(BO, n, at++)); if (n < M.ROUNDS_MAX) stuck.push(E.give(ADA, at++), E.fixed(ADA, n + 1, at++)) }
  const a = walk([...s, E.changed(2, 4, ADA)]).s, b = walk([...s, mine(2, 4)]).s, c = walk([...stuck, mine(8, 40), E.give(BO, 41), E.found(BO, 8, 42)]).s
  return { pass: a.blocked === 'No check' && refuses([...s, E.changed(2, 4, ADA)], E.give(BO, 5), 'waits for you') === true && b.blocked === undefined && c.rounds === 1 && !c.stuck && walk([...stuck, E.changed(8, 40, DEE)]).s.stuck, a, b, c }
})
check('handover.alias.2 an edit made from a panel counts for every name that panel has had', () => {
  const s = [E.give(BO, 1), { ...E.changed(5, 2, ADA), panelId: 'c3' }, E.built(BO, 1, 3)]
  const both = walk([{ ...E.give(ADA, 1), panelId: 'c1' }, E.built(ADA, 1, 2), { ...E.give(BO, 3), panelId: 'c2' }, { ...E.changed(2, 4, DEE), panelId: 'c2' }]).s
  // Already a builder, but not known to have been in that panel.
  const moved = [{ ...E.give(ADA, 1), panelId: 'c1' }, E.back('you', 2), E.give(BO, 3), { ...E.changed(5, 4, ADA), panelId: 'c3' }]
  // The same for whoever has it: the edit is no news, the panel is.
  const held = [{ ...E.give(ADA, 1), panelId: 'c1' }, { ...E.changed(5, 2, ADA), panelId: 'c3' }], s2 = walk(held).s
  // And when the panel had been another agent's, that one made the edit too.
  const bos = walk([...TO_BREAK, { ...E.give(BO, 4), panelId: 'c2' }, E.found(BO, 1, 5), E.give(ADA, 6), { ...E.changed(5, 7, ADA), panelId: 'c2' }]).s
  return { pass: bos?.builders.includes(BO) && bos.agent === ADA && s2?.stage === 'building' && s2.agent === ADA && refuses([...held, E.built(ADA, 1, 3)], E.give(CY, 4), 'another name') === true && refuses([...moved, E.built(BO, 1, 5)], E.give(CY, 6), 'another name') === true && refuses(moved, { ...E.changed(5, 5, ADA), panelId: 'c3' }, 'already known') === true && refuses(s, E.give(CY, 4), 'another name') === true && both.agent === undefined && [BO, DEE].every((x) => both.builders.includes(x)) && refuses(TO_BREAK, { ...E.changed(2, 3), panelId: 'c1' }, 'missing something') === true, both }
})
check('handover.long.1 a long record is read back in time that grows with it, not with its square', () => {
  const events = [...TO_BREAK, ...Array.from({ length: 6000 }, (_, i) => E.changed(i + 2, 3 + i, ADA))], t0 = Date.now()
  const { rooms: r } = parse([base({ plan: works(1), handovers: [{ itemId: 'w1', events }] })]), ms = Date.now() - t0
  return { pass: r[0].handovers[0]?.events.length === events.length && ms < 4000, ms }
})
check('handover.full.1 a record that is full still takes a merge and a drop', () => {
  const h = { itemId: 'w', events: [...TO_BREAK, ...Array.from({ length: M.HANDOVER_EVENTS_MAX }, (_, i) => E.give(BO, 3 + i))] }
  const at = 999
  return { pass: !M.applyEvent(h, E.give(CY, at)).ok && !M.applyEvent(h, E.drop('lead', at)).ok && M.applyEvent(h, E.mine(1, at)).ok && [E.drop('you', at), E.back('you', at), E.blocked(at), E.changed(2, at), E.outside(at)].every((e) => M.applyEvent(h, e).ok) &&
    // And it says so where you will see it.
    eq(M.waitingFor(base({ plan: works(1), handovers: [{ ...h, itemId: 'w1' }] }), facts()).map((x) => [x.kind, x.why.includes('too long')]), [['blocked', true]]) }
})
check('handover.walk.1 4,000 random walks: nobody checks their own work, and no stage is reached without its evidence', () => {
  const agents = [ADA, BO, CY, DEE]
  let accepted = 0, steps = 0
  for (let seed = 1; seed <= 4000; seed += 1) {
    const r = rnd(seed)
    let h = { itemId: 'w', events: [] }
    const hands = new Set() // everybody who was ever given the building of it, or was seen changing it
    for (let at = 1; at < 40; at += 1) {
      const a = pick(r, agents), n = 1 + Math.floor(r() * 3), s0 = M.handoverState(h)
      const who = r() < 0.7 && s0.agent ? s0.agent : a, m = r() < 0.8 && s0.change ? parseInt(s0.change.content, 16) : n
      const e = pick(r, [
        E.blocked(at), { ...E.changed(n, at), by: 'you' },
        E.give(a, at, r() < 0.5 ? 'lead' : 'you'), E.give(a, at), E.built(who, n, at), E.fixed(who, n, at), E.found(who, m, at), E.held(who, m, at, [run(m, r() < 0.8 ? at : at - 5, r() < 0.8 ? 0 : 1)]), E.held(who, m, at),
        E.read(who, m, at, r() < 0.7), E.read(who, m, at), E.changed(n, at, r() < 0.5 ? a : undefined), E.mine(m, at), E.rule(m, at, pick(r, M.ROOM_RULES), pick(r, ['low', 'medium', 'high', 'unknown'])),
        { kind: 'sent-back', by: 'you', words: 'no', at }, { kind: 'undone', by: pick(r, ['lead', 'you']), at }])
      const at0 = s0.stage
      const next = M.applyEvent(h, e)
      if (!next.ok) { if (typeof next.reason !== 'string' || next.reason === '') return { pass: false, seed, e }; continue }
      h = next.value; steps += 1
      if ((e.kind === 'assigned' && ['building', 'fixing'].includes(at0)) || (e.kind === 'changed' && e.agent)) hands.add(e.agent)
      const s = M.handoverState(h), live = M.standingEvents(h.events)
      const both = s.builders.filter((x) => s.breakers.includes(x) || s.readers.includes(x)).concat(s.breakers.filter((x) => s.readers.includes(x)))
      if (both.length > 0) return { pass: false, seed, both, events: h.events }
      // Judged from the raw events, not from the machine's own state.
      const lastWork = live.map((x) => ['built', 'fixed', 'changed'].includes(x.kind)).lastIndexOf(true)
      const after = live.slice(lastWork + 1), made = live[lastWork]
      const byRule = s.accepted?.by === 'rule'
      if (['reading', 'deciding'].includes(s.stage) || byRule) {
        const held = after.find((x) => x.kind === 'held')
        if (!held || hands.has(held.agent) || !held.checks.every((c) => c.exitCode === 0 && eq(c.tested, made.change))) return { pass: false, seed, why: 'held', events: h.events }
        if (s.stage === 'deciding' || byRule) {
          const read = after.find((x) => x.kind === 'read')
          if (!read || !read.clean || read.agent === held.agent || hands.has(read.agent) || !eq(read.change, made.change)) return { pass: false, seed, why: 'read', events: h.events }
        }
      }
      if (s.stage === 'accepted') { accepted += 1; break }
    }
  }
  return { pass: accepted > 200, accepted, steps }
})

/* ── When it asks you ─────────────────────────────────────────────────── */

check('rule.request.1 Ask me asks everything that is not known to stay in its own copy; the other two answer what is not high risk; nothing ever answers high risk for you', () => {
  const who = (rule, r) => M.answerRequest(rule, r).who
  return { pass: who('ask', ls) === 'you' && who('ask-risky', ls) === 'rule' && who('go', ls) === 'rule' && M.ROOM_RULES.every((r) => who(r, rm) === 'you' && who(r, { ...rm, own: 'reads' }) === 'you' && who(r, { ...ls, own: 'reads' }) === 'rule') && who('nonsense', ls) === 'you' }
})
check('rule.request.2 a request that reaches outside the folder of the work is yours under every rule', () => {
  const who = (rule, r) => M.answerRequest(rule, r).who
  return { pass: M.ROOM_RULES.every((r) => who(r, { ...ls, outside: true }) === 'you') && who('go', ls) === 'rule' }
})
check('rule.work.1 finished work: Ask me asks, Go ahead does not, Ask if risky asks for a high-risk command and for work nobody recorded', () => {
  const who = (rule, r) => M.answerWork(rule, r).who
  return { pass: who('ask', [ls]) === 'you' && who('go', null) === 'rule' && who('ask-risky', [ls]) === 'rule' && who('ask-risky', [ls, rm, ls]) === 'you' && who('ask-risky', null) === 'you' && who('nonsense', [ls]) === 'you' }
})
check('rule.risk.1 risky is approval-risk.ts and the rule file keeps no list of its own', () => {
  const src = require('node:fs').readFileSync(join(ROOT, 'src/shared/rooms/rule.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
  return { pass: /approvalRisk\(/.test(src) && !/RegExp|\/\\b|\brm\b|sudo|publish/.test(src) && M.workRisk([]) === 'low' && M.workRisk(null) === 'unknown' && M.workRisk([ls, rm]) === 'high' }
})

const two = [{ itemId: 'w1', events: TO_DECIDE }, { itemId: 'w2', events: TO_DECIDE }]
check('pause.1 one waiting item goes on, two pause the room, and answering one starts it again', () => {
  const one = base({ plan: works(3), handovers: two.slice(0, 1) }), both = base({ plan: works(3), handovers: two })
  const a = M.waitingFor(one, facts()), b = M.waitingFor(both, facts())
  const answered = base({ plan: works(3), handovers: [two[0], { itemId: 'w2', events: [...TO_DECIDE, E.mine(1, 9)] }] })
  return { pass: a.length === 1 && !M.roomPaused(a) && M.startProblem(one, a) === null && b.length === 2 && M.roomPaused(b) && M.startProblem(both, b) !== null && !M.roomPaused(M.waitingFor(answered, facts())) && M.startProblem({ ...one, reviewed: false }, []).includes('looked this room over'), a, b }
})
check('pause.2 work the rule will accept is not waiting for you; a request, a question and stuck work are', () => {
  const room = base({ rule: 'ask-risky', plan: works(3), handovers: two })
  const w = M.waitingFor(room, facts({ requestsOf: (id) => (id === 'w1' ? [ls] : [rm]), requests: [{ id: 'r1', agentId: ADA, ...ls }, { id: 'r2', agentId: ADA, ...rm }], questions: [{ id: 'q1', agentId: BO }] }))
  return { pass: eq(w.map((x) => x.kind), ['decide', 'request', 'question']) && w[0].itemId === 'w2' && w[1].requestId === 'r2', w }
})
check('pause.3 a paused room gives the lead no new work, still moves what is under way, and never stops you', () => {
  const room = base({ team: [{ agentId: ADA }, { agentId: BO }, { agentId: CY, panelId: 'c3' }, { agentId: DEE }], plan: works(4), handovers: [...two, { itemId: 'w3', events: TO_BREAK }] })
  const w = M.waitingFor(room, facts())
  const lead = rec(room, 'w4', E.give(ADA, 9), w), under = rec(room, 'w3', E.give(BO, 9), w), you = rec(room, 'w4', E.give(ADA, 9, 'you'), w)
  return { pass: !lead.ok && lead.reason.includes('2 things') && under.ok && you.ok, lead, under: under.ok, you: you.ok }
})
check('ruleaccepts.1 asked before the merge, it answers with the change to merge and what it saw', () => {
  const at = (rule, events, req) => M.ruleAccepts(base({ rule, plan: works(1), handovers: [{ itemId: 'w1', events }] }), 'w1', req)
  const yes = at('ask-risky', TO_DECIDE, [ls])
  return { pass: yes.ok && eq(yes.value.change, change(1)) && yes.value.risk === 'medium' && !at('ask', TO_DECIDE, [ls]).ok && !at('go', TO_READ, [ls]).ok && !at('ask-risky', TO_DECIDE, [rm]).ok && !M.ruleAccepts({ ...base({ rule: 'go', plan: works(1), handovers: two }), reviewed: false }, 'w1', [ls]).ok, yes }
})
check('pause.4 blocked and stuck work wait for you, oldest first, and a task that left the plan does not', () => {
  const stuck = []
  let at = 10
  stuck.push(E.give(ADA, at++), E.built(ADA, 1, at++))
  for (let n = 1; n <= M.ROUNDS_MAX; n += 1) { stuck.push(E.give(BO, at++), E.found(BO, n, at++)); if (n < M.ROUNDS_MAX) stuck.push(E.give(ADA, at++), E.fixed(ADA, n + 1, at++)) }
  const room = base({ plan: works(3), handovers: [{ itemId: 'w1', events: stuck }, { itemId: 'w2', events: [...TO_BREAK, E.blocked(3)] }, { itemId: 'w3', events: TO_DECIDE }, { itemId: 'gone', events: TO_DECIDE }] })
  const w = M.waitingFor(room, facts())
  return { pass: eq(w.map((x) => [x.kind, x.itemId]), [['blocked', 'w2'], ['decide', 'w3'], ['stuck', 'w1']]) && w[0].why === 'Nobody left to break it' && w[2].why.includes('3 times'), w }
})
check('ruleaccepts.2 not for blocked work, nor for a task that is not in the plan', () => {
  const at = (events, plan) => M.ruleAccepts(base({ rule: 'go', plan, handovers: [{ itemId: 'w1', events }] }), 'w1', [ls])
  return !at([...TO_DECIDE, E.blocked(8)], works(1)).ok && !at(TO_DECIDE, []).ok && at(TO_DECIDE, works(1)).ok
})

/* ── Moves ────────────────────────────────────────────────────────────── */

let ids = 0
const by = (who, why = 'Because it helps') => ({ id: `m${++ids}`, at: 50 + ids, by: who, ...(why === null ? {} : { why }) })
const rooms = () => [
  base({ team: [{ agentId: ADA, panelId: 'c1' }, { agentId: BO }, { agentId: CY, panelId: 'c3' }], plan: works(4) }),
  { ...base({ id: 'pay', name: 'Payments' }), team: [{ agentId: DEE }], plan: works(2, 'x') }
]
/** The rooms without their move log: what an undo must give back exactly. */
const body = (rs) => rs.map(({ moves: _m, ...r }) => r)
const ACTS = [
  { kind: 'plan', roomId: 'web', work: works(2, 'n'), at: 1 }, { kind: 'unplan', roomId: 'web', itemId: 'w2' }, { kind: 'reorder', roomId: 'web', order: ['w3', 'w1', 'w4', 'w2'] },
  { kind: 'hire', roomId: 'web', agentId: 't:eve', panelId: 'c5' }, { kind: 'release', roomId: 'web', agentId: ADA }, { kind: 'lend', roomId: 'web', agentId: BO, to: 'pay' },
  { kind: 'remember', roomId: 'web', note: { id: 'k', text: 'Money code waits', by: ADA, at: 5 } }, { kind: 'goal', roomId: 'web', goal: 'Another goal' }, { kind: 'rename', roomId: 'web', name: 'Site' }, { kind: 'rule', roomId: 'web', rule: 'go' }, { kind: 'bring', roomId: 'web', panelIds: ['y1', 'y2', 'y3'] }]
check('move.undo.1 every kind of move, taken back, leaves the rooms exactly as they were', () => {
  const bad = []
  const all = ACTS.map((a) => [rooms(), a])
  const lent = M.makeMove(rooms(), { kind: 'lend', roomId: 'web', agentId: BO, to: 'pay' }, by('lead')).value
  all.push([lent, { kind: 'return', roomId: 'web', agentId: BO }], [lent, { kind: 'return', roomId: 'pay', agentId: BO }])
  all.push([M.makeMove(rooms(), ACTS[6], by('you')).value, { kind: 'forget', roomId: 'web', noteId: 'k' }])
  const brought = M.makeMove(rooms(), ACTS[10], by('you')).value
  all.push([brought, { kind: 'take-out', roomId: 'web', panelIds: ['y2'] }], [brought, { kind: 'take-out', roomId: 'web', panelIds: ['y1', 'y2', 'y3'] }], [brought, { kind: 'bring', roomId: 'pay', panelIds: ['y2'] }], [brought, { kind: 'hire', roomId: 'pay', agentId: 'p:y1' }])
  for (const [before, a] of all) {
    const s = by('you'), was = JSON.stringify(before), done = M.makeMove(before, a, s)
    const back = done.ok ? M.undoMove(done.value, s.id, { at: 99, by: 'you' }) : done
    if (!back.ok || eq(body(done.value), body(before)) || !eq(body(back.value), body(before)) || JSON.stringify(before) !== was) bad.push({ kind: a.kind, back })
    else if (back.value.flatMap((r) => r.moves).find((m) => m.id === s.id)?.undone?.by !== 'you' || M.undoMove(back.value, s.id, { at: 100, by: 'you' }).ok) bad.push({ kind: a.kind, twice: true })
  }
  return { pass: bad.length === 0 && new Set(all.map(([, a]) => a.kind)).size === 14, bad }
})
check('move.bring.1 what you opened yourself is in one room, never an agent\'s too, at most so many, and only you put it there', () => {
  const go = (rs, a, who = 'you') => M.makeMove(rs, a, by(who)), bring = (roomId, panelIds) => ({ kind: 'bring', roomId, panelIds })
  const r = go(rooms(), bring('web', ['y1', 'y1', 'y2'])).value, moved = go(r, bring('pay', ['y1'])).value
  const hired = go(r, { kind: 'hire', roomId: 'web', agentId: 'p:y1' }, 'lead'), sat = M.seatPanel(r, BO, 'y2')
  const no = [go(r, bring('web', ['y1'])), go(r, bring('web', [])), go(r, bring('web', [''])), go(r, bring('pay', ['c1'])), go(r, bring('pay', ['y3']), 'lead'), go(r, { kind: 'take-out', roomId: 'web', panelIds: ['y1'] }, 'lead'), go(r, { kind: 'take-out', roomId: 'pay', panelIds: ['y1'] }), go(r, bring('web', Array.from({ length: M.ROOM_YOURS_MAX - 1 }, (_, i) => `z${i}`)))]
  const full_ = go(r, bring('web', Array.from({ length: M.ROOM_YOURS_MAX - 2 }, (_, i) => `z${i}`)))
  const unseen = go([{ ...rooms()[0], reviewed: false }, rooms()[1]], bring('web', ['y1']))
  return { pass: eq(r[0].yours, ['y1', 'y2']) && eq([moved[0].yours, moved[1].yours], [['y2'], ['y1']]) && hired.ok && eq(hired.value[0].yours, ['y2']) && sat.ok && eq(sat.value[0].yours, ['y1']) && no.every((x) => !x.ok) && full_.ok && unseen.ok && unseen.value[0].reviewed === false, no: no.map((x) => x.reason) }
})
check('move.bring.2 no undo puts a panel in two rooms, or beside the agent that works in it by now', () => {
  const s = by('you'), t = by('you')
  const r = M.makeMove(rooms(), { kind: 'bring', roomId: 'web', panelIds: ['y1'] }, by('you')).value
  const elsewhere = M.makeMove(M.makeMove(r, { kind: 'take-out', roomId: 'web', panelIds: ['y1'] }, s).value, { kind: 'bring', roomId: 'pay', panelIds: ['y1'] }, by('you')).value
  const worked = M.makeMove(M.makeMove(r, { kind: 'take-out', roomId: 'web', panelIds: ['y1'] }, t).value, { kind: 'hire', roomId: 'pay', agentId: 'p:y1' }, by('you')).value
  const back = [M.undoMove(elsewhere, s.id, { at: 99, by: 'you' }), M.undoMove(worked, t.id, { at: 99, by: 'you' })]
  return { pass: back.every((x) => !x.ok), back: back.map((x) => x.reason) }
})
check('move.record.1 a lead\'s move says who, when and why in one line, and is refused without a reason', () => {
  const s = by('lead', 'Search is\n behind'), r = M.makeMove(rooms(), ACTS[5], s)
  const m = r.value[0].moves[0]
  return { pass: m.by === 'lead' && m.why === 'Search is behind' && m.at === s.at && m.kind === 'lend' && new Set(m.changes.map((c) => c.roomId)).size === 2 && !M.makeMove(rooms(), ACTS[5], by('lead', '  ')).ok && !M.makeMove(rooms(), ACTS[5], by('lead', null)).ok && M.makeMove(rooms(), ACTS[5], by('you', null)).ok, m }
})
check('move.yours.1 the lead cannot change the goal, the name or the rule, nor take back what you did', () => {
  const s = by('you'), r = M.makeMove(rooms(), ACTS[3], s)
  return { pass: [7, 8, 9].every((i) => !M.makeMove(rooms(), ACTS[i], by('lead')).ok && M.makeMove(rooms(), ACTS[i], by('you')).ok) && !M.undoMove(r.value, s.id, { at: 99, by: 'lead' }).ok }
})
check('move.lend.1 an agent lent out works there and not here, keeps who it is, and cannot be in two places', () => {
  const r = M.makeMove(rooms(), { kind: 'lend', roomId: 'web', agentId: ADA, to: 'pay' }, by('lead')).value
  const seat = r[1].team.find((s) => s.agentId === ADA)
  return { pass: !M.workingHere(r[0]).includes(ADA) && M.workingHere(r[1]).includes(ADA) && seat.from === 'web' && seat.panelId === 'c1' &&
    !M.makeMove(r, { kind: 'lend', roomId: 'web', agentId: ADA, to: 'pay' }, by('lead')).ok && !M.makeMove(r, { kind: 'hire', roomId: 'pay', agentId: ADA }, by('lead')).ok && !M.makeMove(r, { kind: 'release', roomId: 'web', agentId: ADA }, by('lead')).ok &&
    !M.makeMove(rooms(), { kind: 'hire', roomId: 'pay', agentId: ADA }, by('lead')).ok, seat }
})
check('move.alias.1 one conversation cannot be hired under a second name', () => {
  const r = M.makeMove(rooms(), { kind: 'hire', roomId: 'web', agentId: 't:ada2', panelId: 'c1' }, by('lead'))
  return { pass: !r.ok && r.reason.includes('another name') && !M.seatPanel(rooms(), BO, 'c1').ok && M.seatPanel(rooms(), ADA, 'c8').value[0].team[0].panelId === 'c8', r }
})
check('move.hands.1 nobody is lent, released or unhired with work in their hands, and started work stays in the plan', () => {
  const s = by('lead')
  let r = M.makeMove(rooms(), { kind: 'hire', roomId: 'web', agentId: 't:eve' }, s).value
  r = [rec(r[0], 'w1', E.give('t:eve', 60)).value, r[1]]
  const p = by('lead'), planned = M.makeMove(rooms(), ACTS[0], p).value, started = [rec(planned[0], 'n1', E.give(ADA, 60)).value, planned[1]]
  const t = [M.makeMove(r, { kind: 'lend', roomId: 'web', agentId: 't:eve', to: 'pay' }, by('lead')), M.makeMove(r, { kind: 'release', roomId: 'web', agentId: 't:eve' }, by('lead')), M.undoMove(r, s.id, { at: 99, by: 'you' }), M.makeMove(r, { kind: 'unplan', roomId: 'web', itemId: 'w1' }, by('you')), M.undoMove(started, p.id, { at: 99, by: 'you' })]
  return { pass: t.every((x) => !x.ok), t: t.map((x) => x.reason) }
})
check('move.undo.2 an old move comes back out around what came later, and refuses when what it touched has changed', () => {
  const s = by('lead'), a = M.makeMove(rooms(), ACTS[2], s).value
  const later = M.makeMove(a, { kind: 'plan', roomId: 'web', work: [{ itemId: 'z' }], at: 2 }, by('lead')).value
  const back = M.undoMove(later, s.id, { at: 99, by: 'you' })
  const again = M.makeMove(a, { kind: 'reorder', roomId: 'web', order: ['w1', 'w3', 'w4', 'w2'] }, by('you')).value
  const no = M.undoMove(again, s.id, { at: 99, by: 'you' })
  return { pass: back.ok && eq(back.value[0].plan.map((w) => w.itemId), ['w1', 'w2', 'z', 'w3', 'w4']) && !no.ok && no.reason.includes('changed since'), back: back.value?.[0].plan, no }
})
check('move.undo.3 an agent that moved to another panel is still the agent that was hired', () => {
  const s = by('lead'), a = M.makeMove(rooms(), ACTS[3], s).value, b = M.seatPanel(a, 't:eve', 'c77').value
  const l = by('lead'), lent = M.seatPanel(M.makeMove(rooms(), { kind: 'lend', roomId: 'web', agentId: ADA, to: 'pay' }, l).value, ADA, 'c78').value
  const home = M.undoMove(lent, l.id, { at: 99, by: 'you' })
  return { pass: M.undoMove(b, s.id, { at: 99, by: 'you' }).ok && home.ok && home.value[0].team[0].panelId === 'c78', home }
})
check('move.scrub.1 a key in a memory, a reason, a finding or a goal is gone before it is kept', () => {
  const key = `ghp_${'a'.repeat(36)}`
  let r = M.makeMove(rooms(), { kind: 'remember', roomId: 'web', note: { id: 'k', text: `use ${key}`, by: ADA, at: 5 } }, by('lead', `it said ${key}`)).value
  r = M.makeMove(r, { kind: 'goal', roomId: 'web', goal: `ship ${key}` }, by('you')).value
  let room = r[0]
  for (const e of [E.give(ADA, 60), E.built(ADA, 1, 61), E.give(BO, 62), { ...E.found(BO, 1, 63), findings: [`prints ${key}`], check: run(1, 63, 1, `curl ${key}`) }]) room = rec(room, 'w1', e).value
  const padded = M.makeMove(rooms(), { kind: 'remember', roomId: 'web', note: { id: 'k', text: `${'x'.repeat(M.ROOM_TEXT_MAX - 12)} ${key}`, by: ADA, at: 5 } }, by('lead')).value
  return { pass: !JSON.stringify([r, room, padded]).includes('ghp_') && room.handovers[0].events.length === 4, text: r[0].memory }
})
check('record.1 only an agent working in the room, with free hands, is given a piece in the plan', () => {
  const [room] = rooms(), busy = rec(room, 'w1', E.give(ADA, 9)).value
  return { pass: !rec(room, 'w1', E.give(DEE, 9)).ok && !rec(room, 'nope', E.give(ADA, 9)).ok && !rec(busy, 'w2', E.give(ADA, 10)).ok && rec(busy, 'w2', E.give(BO, 10)).ok && room.handovers.length === 0 }
})
check('room.new.1 a new room is scrubbed, asks you, and needs a name, an id and a time', () => {
  const mk = (over) => M.newRoom({ id: 'r', name: ' My\nroom ', goal: `use ghp_${'a'.repeat(36)}`, at: 1, ...over })
  const r = mk({}).value
  return { pass: r.name === 'My room' && !r.goal.includes('ghp_') && r.rule === 'ask' && [{ name: ' ' }, { id: '' }, { at: NaN }].every((o) => !mk(o).ok), r }
})
check('move.plan.1 one task is in one plan once, waits only for what is before it, and does not start clean in a second room', () => {
  const [w, p] = rooms(), go = (work, rs = rooms(), roomId = 'web') => M.makeMove(rs, { kind: 'plan', roomId, work }, by('you'))
  const seen = [{ ...w, plan: w.plan.slice(1), handovers: [{ itemId: 'w1', events: [...TO_BREAK, E.drop('you', 3)] }] }, p]
  const t = [go([{ itemId: 'w1' }]), go([{ itemId: 'x1' }]), go([{ itemId: 'n' }, { itemId: 'n' }]), go([]), go([{ itemId: '' }]), go([{ itemId: 'n', after: ['m'] }, { itemId: 'm' }]), go([{ itemId: 'w1' }], seen, 'pay')]
  const ok_ = go([{ itemId: 'm' }, { itemId: 'n', after: ['m', 'm', 'w1'] }])
  return { pass: t.every((x) => !x.ok) && t[6].reason.includes('worked on in') && eq(ok_.value[0].plan.slice(-2), [{ itemId: 'm' }, { itemId: 'n', after: ['m', 'w1'] }]) && go([{ itemId: 'w1' }], seen).ok, t: t.map((x) => x.reason) }
})
check('move.after.1 a task waits until what it comes after is accepted; you may start it anyway, and one that left the plan is not waited for', () => {
  const [w] = rooms(), room = { ...w, plan: [{ itemId: 'w1' }, { itemId: 'w2', after: ['w1', 'gone'] }] }
  const done = { ...room, handovers: [{ itemId: 'w1', events: [...TO_DECIDE, E.mine(1, 8)] }] }, dropped = { ...room, handovers: [{ itemId: 'w1', events: [...TO_BREAK, E.drop('you', 8)] }] }
  const go = (r, who) => rec(r, 'w2', E.give(ADA, 9, who))
  return { pass: !go(room, 'lead').ok && go(room, 'you').ok && go(done, 'lead').ok && !go(dropped, 'lead').ok, r: go(room, 'lead') }
})
check('move.reorder.1 an order names every task once, and is a change', () =>
  [['w1', 'w2', 'w3'], ['w1', 'w1', 'w2', 'w3'], ['w1', 'w2', 'w3', 'zz'], ['w1', 'w2', 'w3', 'w4'], ['w2', 'w1', 'w3', 'w4', 'w4']].every((order) => !M.makeMove(rooms(), { kind: 'reorder', roomId: 'web', order }, by('you')).ok))
check('move.full.1 a full plan, team or memory takes no more, not even from an undo or a loan', () => {
  const [w, p] = rooms(), fill = (n, f) => Array.from({ length: n }, (_, i) => f(i))
  const team = (n) => fill(n, (i) => ({ agentId: `t:f${i}` })), plan = fill(M.ROOM_PLAN_MAX, (i) => ({ itemId: `f${i}` })), memory = fill(M.ROOM_MEMORY_MAX, (i) => ({ id: `f${i}`, text: 'x', by: 'you', at: 1 }))
  const t = [
    M.makeMove([{ ...w, plan }, p], ACTS[0], by('you')), M.makeMove([{ ...w, team: team(M.ROOM_TEAM_MAX) }, p], ACTS[3], by('you')),
    M.makeMove([w, { ...p, team: team(M.ROOM_TEAM_MAX) }], ACTS[5], by('you')), M.makeMove([{ ...w, memory }, p], ACTS[6], by('you'))]
  const undoInto = (part, a, full) => { const s = by('you'), r = M.makeMove(rooms(), a, s).value; r[0][part] = full(r[0][part]); return M.undoMove(r, s.id, { at: 99, by: 'you' }) }
  const back = undoInto('plan', ACTS[1], (xs) => [...xs, ...plan.slice(xs.length)]), seat = undoInto('team', ACTS[4], (xs) => [...xs, ...team(M.ROOM_TEAM_MAX).slice(xs.length)])
  return { pass: t.every((x) => !x.ok) && !back.ok && back.reason.includes('full') && !seat.ok && seat.reason.includes('full'), t: t.map((x) => x.reason), back }
})
check('move.log.1 only the newest moves are kept, one id is one move, and a move too old to find says so', () => {
  let r = rooms()
  const first = by('you')
  r = M.makeMove(r, ACTS[8], first).value
  const twice = M.makeMove(r, ACTS[7], first)
  for (let i = 0; i < M.ROOM_MOVES_MAX; i += 1) r = M.makeMove(r, { kind: 'rename', roomId: 'web', name: `n${i}` }, by('you')).value
  const old = M.undoMove(r, first.id, { at: 99, by: 'you' })
  return { pass: !twice.ok && r[0].moves.length === M.ROOM_MOVES_MAX && !old.ok && old.reason.includes('too long ago') && !M.makeMove(r, ACTS[7], { ...by('you'), id: '' }).ok && !M.makeMove(r, ACTS[7], { ...by('you'), at: NaN }).ok, old }
})
check('move.memory.1 nobody writes in your name, the lead cannot remove what you wrote, and one id is one memory', () => {
  const note = (who, id = 'k') => ({ kind: 'remember', roomId: 'web', note: { id, text: 'x', by: who, at: 1 } })
  const r = M.makeMove(rooms(), note('you'), by('you')).value, forget = { kind: 'forget', roomId: 'web', noteId: 'k' }
  const no = [M.makeMove(rooms(), note('you'), by('lead')), M.makeMove(rooms(), note('import'), by('you')), M.makeMove(rooms(), note('someone'), by('you')), M.makeMove(r, forget, by('lead')), M.makeMove(r, note(ADA), by('you')), M.makeMove(rooms(), { ...note('you'), note: { ...note('you').note, text: ' ' } }, by('you'))]
  return { pass: no.every((x) => !x.ok) && M.makeMove(r, forget, by('you')).ok && M.makeMove(rooms(), note('lead'), by('lead')).ok, no: no.map((x) => x.reason) }
})
check('move.seat.1 a conversation is its panel and cannot sit in another; an agent on loan is sent back, not let go or lent on', () => {
  const three = [...rooms(), base({ id: 'ops', name: 'Ops' })], lent = M.makeMove(three, ACTS[5], by('you')).value
  const t = [
    M.makeMove(rooms(), { kind: 'hire', roomId: 'web', agentId: 'p:c9', panelId: 'c8' }, by('you')), M.seatPanel(rooms(), CY, 'c8'), M.seatPanel(rooms(), CY, undefined), M.seatPanel(rooms(), ADA, ''),
    M.makeMove(lent, { kind: 'release', roomId: 'pay', agentId: BO }, by('you')), M.makeMove(lent, { kind: 'lend', roomId: 'pay', agentId: BO, to: 'ops' }, by('you')),
    M.makeMove(three, { ...ACTS[5], to: 'web' }, by('you')), M.makeMove(three, { ...ACTS[5], to: 'nowhere' }, by('you')), M.makeMove(rooms(), { kind: 'hire', roomId: 'web', agentId: 'ada' }, by('you')), M.makeMove(rooms(), { kind: 'rule', roomId: 'web', rule: 'yolo' }, by('you'))]
  return { pass: t.every((x) => !x.ok) && M.makeMove(rooms(), { kind: 'hire', roomId: 'web', agentId: 'p:c9' }, by('you')).value[0].team.at(-1).panelId === 'c9', t: t.map((x) => x.reason ?? 'allowed') }
})
check('move.undo.4 a later move that touched the same thing is in the way, even when the thing looks the same again', () => {
  const s = by('you')
  let r = M.makeMove(rooms(), { kind: 'rule', roomId: 'web', rule: 'go' }, s).value
  r = M.makeMove(r, { kind: 'rule', roomId: 'web', rule: 'ask' }, by('you')).value
  r = M.makeMove(r, { kind: 'rule', roomId: 'web', rule: 'go' }, by('you')).value
  const l = by('you'), home = M.makeMove(M.makeMove(rooms(), ACTS[5], l).value, { kind: 'return', roomId: 'pay', agentId: BO }, by('you')).value
  // The return is written in the other room's list, so only its place among all the moves says which came first.
  const a = M.undoMove(r, s.id, { at: 99, by: 'you' }), b = M.undoMove(M.makeMove(home, ACTS[5], by('you')).value, l.id, { at: 99, by: 'you' })
  return { pass: !a.ok && a.reason.includes('changed since') && !b.ok && b.reason.includes('changed since'), a, b }
})
check('move.undo.5 an agent let go and hired elsewhere since is not put in two homes by an undo', () => {
  const s = by('you'), r = M.makeMove(M.makeMove(rooms(), ACTS[4], s).value, { kind: 'hire', roomId: 'pay', agentId: ADA }, by('you')).value
  const back = M.undoMove(r, s.id, { at: 99, by: 'you' })
  return { pass: !back.ok && back.reason.includes('already works in'), back }
})
check('record.2 the record keeps which panel each agent was in, so a teammate and its bare panel are one', () => {
  const [w] = rooms(), a = rec(w, 'w1', E.give(ADA, 9)).value, b = rec(a, 'w1', E.built(ADA, 1, 10)).value
  // Ada's teammate is taken off the panel, and the panel is hired bare.
  const bare = { ...b, team: [...b.team.filter((s) => s.agentId !== ADA), { agentId: 'p:c1', panelId: 'c1' }] }
  const r = rec(bare, 'w1', E.give('p:c1', 11))
  return { pass: b.handovers[0].events[0].panelId === 'c1' && !r.ok && r.reason.includes('another name'), r }
})
check('record.3 a merge by a rule is refused when the room never had that rule, and kept when you have changed it since', () => {
  const r = M.makeMove(M.makeMove(rooms(), ACTS[9], by('you')).value, { kind: 'rule', roomId: 'web', rule: 'ask' }, by('you')).value
  const at = (room, rule) => rec({ ...room, handovers: [{ itemId: 'w1', events: TO_DECIDE }] }, 'w1', E.rule(1, 9, rule, 'low'))
  // Before this work was ready it is no answer to it, however it was given.
  const early = { ...r[0], moves: r[0].moves.map((m) => ({ ...m, at: 3 })) }
  return { pass: !at(early, 'go').ok && at(r[0], 'go').ok && !at(r[0], 'ask-risky').ok && !at(rooms()[0], 'go').ok, r: at(rooms()[0], 'go') }
})
check('record.5 a run in another agent\'s conversation is not the breaker\'s, even in a panel that agent moved to since', () => {
  let rs = rooms()
  for (const e of [E.give(ADA, 9), E.built(ADA, 1, 10), E.give(BO, 11)]) rs = [rec(rs[0], 'w1', e).value, rs[1]]
  const [room] = M.seatPanel(rs, ADA, 'c8').value, held = (panelId) => rec(room, 'w1', E.held(BO, 1, 13, [run(1, 12, 0, 'npm test', { panelId })]))
  return { pass: !held('c8').ok && !held('c1').ok && held('checks').ok, r: held('c8') }
})
check('record.6 an agent seen editing a task nobody started has not started it: the pause and the order still hold, and it can leave the plan', () => {
  const [w, p] = rooms(), room = rec({ ...w, plan: [{ itemId: 'w1' }, { itemId: 'w2', after: ['w1'] }] }, 'w2', E.changed(3, 9, BO)).value
  const wait = [{ kind: 'question', questionId: '1', agentId: BO }, { kind: 'question', questionId: '2', agentId: BO }]
  const a = rec(room, 'w2', E.give(ADA, 10)), b = rec({ ...room, plan: [{ itemId: 'w2' }] }, 'w2', E.give(ADA, 10), wait)
  return { pass: !a.ok && a.reason.includes('starts after') && !b.ok && b.reason.includes('2 things') && M.makeMove([room, p], { kind: 'unplan', roomId: 'web', itemId: 'w2' }, by('lead')).ok, a, b }
})
check('move.cycle.1 two tasks never wait for each other, whether by a plan, an undo or a file', () => {
  const un = by('lead'), go = (r, a, s = by('lead')) => M.makeMove(r, { roomId: 'web', ...a }, s)
  let r = go(rooms(), { kind: 'plan', work: [{ itemId: 'a' }, { itemId: 'b', after: ['a'] }] }).value
  r = go(r, { kind: 'unplan', itemId: 'a' }, un).value
  const ring = go(r, { kind: 'plan', work: [{ itemId: 'a', after: ['b'] }] })
  const read = parse([base({ plan: [{ itemId: 'a', after: ['b'] }, { itemId: 'b', after: ['a'] }, { itemId: 'c', after: ['c'] }, { itemId: 'd', after: ['b'] }] })])
  // One that only waits for the ring keeps waiting.
  const tail = parse([base({ plan: [{ itemId: 'd', after: ['a'] }, { itemId: 'a', after: ['b'] }, { itemId: 'b', after: ['a'] }] })])
  return { pass: !ring.ok && ring.reason.includes('wait for each other') && go(r, { kind: 'plan', work: [{ itemId: 'a' }] }).ok && M.undoMove(r, un.id, { at: 99, by: 'you' }).ok && read.warnings.length === 2 && M.roomsProblem(read.rooms) === null && read.rooms[0].plan.length === 4 && eq(read.rooms[0].plan[3].after, ['b']) && eq(tail.rooms[0].plan[0].after, ['a']) && tail.warnings.length === 1, ring, read }
})
check('move.yours.2 the lead cannot take out of the plan what waits for you, by a move or by an undo', () => {
  const p = by('lead'), planned = M.makeMove(rooms(), { kind: 'plan', roomId: 'web', work: [{ itemId: 'n' }] }, p).value, r = [rec(planned[0], 'n', E.blocked(60, 'No agent')).value, planned[1]]
  const out = (who) => [M.makeMove(r, { kind: 'unplan', roomId: 'web', itemId: 'n' }, by(who)), M.undoMove(r, p.id, { at: 99, by: who })]
  return { pass: out('lead').every((x) => !x.ok && x.reason.includes('only you')) && out('you').every((x) => x.ok), t: out('lead') }
})
check('move.undo.8 taking a task back into a plan does not start it clean when another room has worked on it', () => {
  const un = by('you'), away = by('you')
  let r = M.makeMove(rooms(), { kind: 'unplan', roomId: 'web', itemId: 'w1' }, un).value
  r = M.makeMove(r, { kind: 'plan', roomId: 'pay', work: [{ itemId: 'w1' }] }, away).value
  for (const e of [E.give(DEE, 60), E.built(DEE, 1, 61), E.drop('you', 62)]) r = [r[0], rec(r[1], 'w1', e).value]
  r = M.undoMove(r, away.id, { at: 98, by: 'you' }).value
  const back = M.undoMove(r, un.id, { at: 99, by: 'you' })
  const twice = parse([{ ...r[0], plan: works(1), handovers: r[1].handovers }, r[1]])
  return { pass: !back.ok && back.reason.includes('worked on in Payments') && twice.warnings.length === 1 && twice.rooms[1].handovers.length === 0, back, w: twice.warnings }
})
check('move.undo.9 two moves about the same agent said in two rooms come back newest first, whatever the clock said', () => {
  const bad = [[20, 20], [20, 19]].filter(([a, b]) => {
    const l = { ...by('you'), at: a }, h = { ...by('you'), at: b }
    const r = M.makeMove(M.makeMove(rooms(), ACTS[5], l).value, { kind: 'return', roomId: 'pay', agentId: BO }, h).value
    const early = M.undoMove(r, l.id, { at: 30, by: 'you' }), one = M.undoMove(r, h.id, { at: 30, by: 'you' }), two_ = one.ok && M.undoMove(one.value, l.id, { at: 31, by: 'you' })
    return early.ok || !two_.ok || !eq(body(two_.value), body(rooms()))
  })
  return { pass: bad.length === 0, bad }
})
check('move.undo.10 a seat put back is where the agent is now, and never in a panel somebody else has', () => {
  const s = by('you'), g = by('you')
  let r = M.makeMove(rooms(), { kind: 'lend', roomId: 'web', agentId: ADA, to: 'pay' }, by('you')).value
  r = M.seatPanel(M.makeMove(r, { kind: 'return', roomId: 'web', agentId: ADA }, s).value, ADA, 'c8').value
  const back = M.undoMove(r, s.id, { at: 99, by: 'you' }), seats = back.value?.flatMap((x) => x.team.filter((y) => y.agentId === ADA).map((y) => y.panelId))
  const off = M.undoMove(M.seatPanel(r, ADA, undefined).value, s.id, { at: 99, by: 'you' })
  const gone = M.makeMove(M.makeMove(rooms(), ACTS[4], g).value, { kind: 'hire', roomId: 'web', agentId: 'p:c1' }, by('you')).value, taken = M.undoMove(gone, g.id, { at: 99, by: 'you' })
  return { pass: eq(seats, ['c8', 'c8']) && off.ok && !off.value.some((x) => x.team.some((y) => y.agentId === ADA && 'panelId' in y)) && taken.ok && !('panelId' in taken.value[0].team.find((y) => y.agentId === ADA)), seats, taken }
})
check('room.close.1 closing a room sends loans home and lets its team go, leaves the others working, and waits for work in hand', () => {
  let r = M.makeMove(rooms(), ACTS[5], by('you')).value
  r = M.makeMove(r, { kind: 'lend', roomId: 'pay', agentId: DEE, to: 'web' }, by('you')).value
  const web = M.closeRoom(r, 'web'), pay = M.closeRoom(r, 'pay')
  const lent = [r[0], rec(r[1], 'x1', E.give(BO, 60)).value], own = [rec(r[0], 'w1', E.give(ADA, 60)).value, r[1]]
  const t = [M.closeRoom(lent, 'web'), M.closeRoom(lent, 'pay'), M.closeRoom(own, 'web'), M.closeRoom(r, 'nope')]
  return { pass: web.ok && web.value.length === 1 && eq(web.value[0].team, [{ agentId: DEE }]) && pay.ok && pay.value[0].team.every((s) => s.lentTo === undefined && s.from === undefined) && pay.value[0].team.length === 3 && M.makeMove(pay.value, ACTS[7], by('you')).ok && t.every((x) => !x.ok) && t[0].reason.includes('in its hands in Payments') && M.closeRoom(own, 'pay').ok && r.length === 2, web, t }
})
check('move.walk.2 800 random runs undone in random order: each undo is refused in words or leaves rooms that agree and read back the same', () => {
  let done = 0, refused = 0
  for (let seed = 1; seed <= 800; seed += 1) {
    const r = rnd(seed)
    let now = rooms()
    const made = []
    for (let i = 0; i < 10; i += 1) {
      const room = pick(r, now), other = now.find((x) => x !== room), agentId = pick(r, [ADA, BO, CY, DEE])
      const a = pick(r, [{ kind: 'lend', agentId, to: other.id }, { kind: 'return', agentId }, { kind: 'hire', agentId }, { kind: 'release', agentId }, { kind: 'plan', work: [{ itemId: pick(r, ['q1', 'q2', 'w1', 'x1']) }], at: 1 }, { kind: 'unplan', itemId: pick(r, room.plan)?.itemId ?? 'none' }, { kind: 'reorder', order: room.plan.map((w) => w.itemId).reverse() }])
      const s = by(pick(r, ['lead', 'you'])), next = M.makeMove(now, { ...a, roomId: room.id }, s)
      if (next.ok) { made.push(s.id); now = next.value }
    }
    for (const id of made.sort(() => r() - 0.5)) {
      const back = M.undoMove(now, id, { at: 9999, by: 'you' })
      if (!back.ok) { refused += 1; if (!back.reason) return { pass: false, seed }; continue }
      done += 1; now = back.value
      const warnings = [], read = M.parseRooms(JSON.parse(JSON.stringify(now)), warnings)
      if (M.roomsProblem(now) !== null || warnings.length > 0 || !eq(read, now)) return { pass: false, seed, id, warnings, problem: M.roomsProblem(now) }
    }
  }
  return { pass: done > 1000 && refused > 200, done, refused }
})
check('move.refuse.1 a move that changes nothing, or names something that is not here, is refused in its own words', () => {
  const lent = M.makeMove(rooms(), ACTS[5], by('you')).value, w = { roomId: 'web' }
  const t = [
    [rooms(), { ...ACTS[1], roomId: 'nowhere' }, 'not here'], [rooms(), { kind: 'unplan', ...w, itemId: 'zz' }, 'not in the plan'], [rooms(), { kind: 'hire', ...w, agentId: ADA }, 'already works here'], [rooms(), { kind: 'hire', ...w, agentId: 't:q', panelId: '' }, 'not a panel'],
    [lent, { kind: 'release', ...w, agentId: BO }, 'Bring it back'], [lent, { kind: 'release', roomId: 'pay', agentId: BO }, 'Send it back'], [lent, { ...ACTS[5] }, 'already lent'], [rooms(), { ...ACTS[5], to: 'web' }, 'no other room'], [rooms(), { kind: 'return', ...w, agentId: BO }, 'not on loan'], [rooms(), { kind: 'return', ...w, agentId: 't:q' }, 'not on loan'],
    [rooms(), { ...ACTS[6], note: { ...ACTS[6].note, id: '' } }, 'not something'], [rooms(), { ...ACTS[6], note: { ...ACTS[6].note, at: NaN } }, 'not something'], [rooms(), { kind: 'forget', ...w, noteId: 'zz' }, 'does not remember'],
    [rooms(), { kind: 'goal', ...w, goal: ` ${rooms()[0].goal}` }, 'already the goal'], [rooms(), { kind: 'rename', ...w, name: ' ' }, 'a name'], [rooms(), { kind: 'rename', ...w, name: 'Web app' }, 'already has'], [rooms(), { kind: 'rule', ...w, rule: 'ask' }, 'already the rule']]
  const bad = t.map(([rs, a, words]) => [words, M.makeMove(rs, a, by('you'))]).filter(([words, r]) => r.ok || !r.reason.includes(words))
  return { pass: bad.length === 0, bad }
})
check('move.where.1 a plan goes where it was asked to, last when it was not, and keeps no empty "after"', () => {
  const go = (at) => M.makeMove(rooms(), { kind: 'plan', roomId: 'web', work: [{ itemId: 'n', after: [] }], ...(at === undefined ? {} : { at }) }, by('you')).value[0].plan
  return { pass: [[undefined, 4], [0, 0], [2, 2], [99, 4], [-3, 0], [1.5, 4]].every(([at, i]) => eq(go(at)[i], { itemId: 'n' })) }
})
check('move.over.1 finished and dropped work can leave the plan, and the lead can forget what an agent wrote', () => {
  const [w, p] = rooms(), out = (events) => M.makeMove([{ ...w, handovers: [{ itemId: 'w1', events }] }, p], { kind: 'unplan', roomId: 'web', itemId: 'w1' }, by('lead'))
  const two_ = M.makeMove(M.makeMove(rooms(), ACTS[6], by('you')).value, { ...ACTS[6], note: { ...ACTS[6].note, id: 'k2', by: 'you' } }, by('you')).value
  return { pass: out([...TO_DECIDE, E.mine(1, 8)]).ok && out([...TO_BREAK, E.drop('you', 8)]).ok && !out(TO_BREAK).ok && M.makeMove(two_, { kind: 'forget', roomId: 'web', noteId: 'k' }, by('lead')).ok && !M.makeMove(two_, { kind: 'forget', roomId: 'web', noteId: 'k2' }, by('lead')).ok }
})
check('move.undo.6 an old move whose room is gone, or whose thing was changed by hand, is refused; what was put in stays out of the way', () => {
  const s = by('lead'), r = M.makeMove(rooms(), ACTS[5], s).value
  const g = by('you'), goal = M.makeMove(rooms(), ACTS[7], g).value, m = by('you'), mem = M.makeMove(rooms(), ACTS[6], m).value
  const o = by('you'), ordered = M.makeMove(rooms(), ACTS[2], o).value
  const swapped = [{ ...ordered[0], plan: [...ordered[0].plan].reverse() }, ordered[1]]
  const back = (rs, st) => M.undoMove(rs, st.id, { at: 99, by: 'you' })
  const t = [back([r[0]], s), back([{ ...goal[0], goal: 'Third' }, goal[1]], g), back([{ ...mem[0], memory: [{ ...mem[0].memory[0], text: 'Other' }] }, mem[1]], m), back(swapped, o), M.undoMove(r, 'never', { at: 99, by: 'you' })]
  return { pass: t.every((x) => !x.ok) && t[0].reason.includes('gone') && t.slice(1, 4).every((x) => x.reason.includes('changed since')) && M.undoMove(r, s.id, { at: 99, by: 'lead' }).ok, t }
})
check('move.undo.7 a memory put back into a full room is refused', () => {
  const s = by('you'), a = M.makeMove(M.makeMove(rooms(), ACTS[6], by('you')).value, { kind: 'forget', roomId: 'web', noteId: 'k' }, s).value
  a[0].memory = Array.from({ length: M.ROOM_MEMORY_MAX }, (_, i) => ({ id: `f${i}`, text: 'x', by: 'you', at: 1 }))
  const r = M.undoMove(a, s.id, { at: 99, by: 'you' })
  return { pass: !r.ok && r.reason.includes('full'), r }
})
check('record.4 leaving a panel, your own change and a merge by you are all recorded as they are', () => {
  const [w, p] = rooms(), off = M.seatPanel([w, p], ADA, undefined).value[0]
  const a = rec(off, 'w1', E.give(ADA, 9)).value
  const b = rec(rec(w, 'w1', E.give(ADA, 9)).value, 'w1', { ...E.changed(1, 10), by: 'you' })
  const c = b.ok && rec(b.value, 'w1', E.changed(2, 11, ADA)), d = c && c.ok && rec(c.value, 'w1', E.mine(2, 12))
  return { pass: !('panelId' in off.team[0]) && !('panelId' in a.handovers[0].events[0]) && c.ok && c.value.handovers[0].events[2].panelId === 'c1' && d.ok && rec(a, 'w1', E.give(ADA, 10)).ok, c, d }
})
check('move.walk.1 1,500 random runs of moves: placements always agree, and taking them all back newest first restores the start exactly', () => {
  for (let seed = 1; seed <= 1500; seed += 1) {
    const r = rnd(seed), start = rooms()
    let now = start
    const made = []
    for (let i = 0; i < 14; i += 1) {
      const room = pick(r, now), other = now.find((x) => x !== room), agentId = pick(r, [ADA, BO, CY, DEE, 't:eve', 't:fay'])
      const a = pick(r, [
        { kind: 'lend', agentId, to: other.id }, { kind: 'return', agentId }, { kind: 'hire', agentId }, { kind: 'release', agentId },
        { kind: 'plan', work: [{ itemId: `s${seed}-${i}` }], at: Math.floor(r() * 4) }, { kind: 'unplan', itemId: pick(r, room.plan)?.itemId ?? 'none' }, { kind: 'reorder', order: room.plan.map((w) => w.itemId).sort(() => r() - 0.5) },
        { kind: 'remember', note: { id: `k${i}`, text: 'a fact', by: 'you', at: 1 } }, { kind: 'forget', noteId: pick(r, room.memory)?.id ?? 'none' }, { kind: 'rule', rule: pick(r, M.ROOM_RULES) }])
      const s = by('you'), next = M.makeMove(now, { ...a, roomId: room.id }, s)
      if (!next.ok) continue
      if (M.roomsProblem(next.value) !== null) return { pass: false, seed, a }
      const warnings = [], read = M.parseRooms(JSON.parse(JSON.stringify(next.value)), warnings)
      if (warnings.length > 0 || !eq(read, next.value)) return { pass: false, seed, a, warnings }
      made.push(s.id); now = next.value
    }
    for (const id of made.reverse()) { const back = M.undoMove(now, id, { at: 9999, by: 'you' }); if (!back.ok) return { pass: false, seed, back }; now = back.value }
    if (!eq(body(now), body(start))) return { pass: false, seed, now: body(now) }
  }
  return true
})

/* ── Saved and read back ──────────────────────────────────────────────── */

const full = () => {
  let r = rooms()
  for (const i of [0, 2, 3, 5, 6, 7, 8, 9]) r = M.makeMove(r, i === 2 ? { ...ACTS[2], order: ['n1', 'w3', 'w1', 'w4', 'w2', 'n2'] } : ACTS[i], by('you')).value
  r = M.makeMove(r, { kind: 'remember', roomId: 'web', note: { id: 'k2', text: 'Search is slow', by: 'lead', at: 6 } }, by('lead')).value
  r = M.makeMove(r, { kind: 'remember', roomId: 'web', note: { id: 'k3', text: 'Exports are big', by: CY, at: 7 } }, by('lead')).value
  r = M.undoMove(r, r[0].moves[2].id, { at: 99, by: 'you' }).value
  r = M.makeMove(r, ACTS[10], by('you')).value
  r = M.makeMove(r, { kind: 'take-out', roomId: 'web', panelIds: ['y2'] }, by('you')).value
  return [{ ...r[0], handovers: [{ itemId: 'w1', events: [...TO_DECIDE, E.back('you', 8), { ...E.give(CY, 8), panelId: 'c3' }, E.read(CY, 1, 9), E.rule(1, 10, 'go', 'low')] }, { itemId: 'w2', events: [...breaking, E.found(BO, 1, 5)] }] }, r[1]]
}

const edit = (fn) => { const r = JSON.parse(JSON.stringify(full())); fn(r[0], r); return parse(r) }
check('saved.round.1 goal, team, plan, handovers, memory, rule and moves come back exactly, twice over', () => {
  const f = full(), a = parse(JSON.parse(JSON.stringify(f))), b = parse(JSON.parse(JSON.stringify(a.rooms)))
  return { pass: a.warnings.length === 0 && eq(a.rooms, f) && eq(b.rooms, f), warnings: a.warnings }
})
check('saved.absent.1 a layout from before rooms has none and warns nothing', () => { const r = parse(undefined); return { pass: r.rooms === undefined && r.warnings.length === 0 } })
check('saved.bad.1 a malformed room is dropped by name and the others are kept', () => {
  const cases = [(r) => { delete r.goal }, (r) => { r.team = 'x' }, (r) => { r.handovers = null }, (r) => { r.name = '' }, (r) => { r.createdAt = 'soon' }, (r) => { delete r.moves }]
  const bad = cases.map(edit).filter((x) => x.rooms.length !== 1 || x.rooms[0].id !== 'pay' || !x.warnings.some((w) => w.startsWith('dropped room web')))
  return { pass: bad.length === 0 && eq(parse('x').rooms, []) && parse([null, 5, []]).rooms.length === 0, bad }
})
check('saved.bad.2 a bad seat, note, move or piece of work costs itself and says so', () => {
  const x = edit((r) => { r.team.push({ agentId: 'nobody' }); r.memory.push({ id: 'q' }); r.moves[0].changes.push({ part: 'soul' }); r.plan.push({ itemId: 'w1' }) })
  return { pass: x.warnings.length === 4 && x.rooms.length === 2 && x.rooms[0].plan.length === full()[0].plan.length && x.rooms[0].moves.length === full()[0].moves.length - 1, x: x.warnings }
})
check('saved.yours.1 a thing of yours that cannot be read costs itself, one in two rooms stays in the first, and one an agent works in is the agent\'s', () => {
  const x = edit((r, all) => { r.yours.push(5, '', 'c1', 'y1', 'y9'); all[1].yours = ['y1', 'y4'] }), odd = edit((r) => { r.yours = 'y1' }), old = edit((r) => { delete r.yours })
  const lead = edit((r) => { r.moves.at(-1).by = 'lead' })
  return { pass: eq([x.rooms[0].yours, x.rooms[1].yours], [['y1', 'y3', 'y9'], ['y4']]) && x.warnings.length === 5 && odd.rooms.length === 2 && !('yours' in odd.rooms[0]) && !('yours' in old.rooms[0]) && old.warnings.length === 0 && lead.rooms[0].moves.length === full()[0].moves.length - 1, w: x.warnings, lead: lead.warnings }
})
check('saved.forged.1 a file cannot claim a stage it has no evidence for', () => {
  const bad = [
    (h) => { h.events = [E.give(ADA, 1), E.mine(1, 2)] }, (h) => { h.events = TO_DECIDE.filter((e) => e.kind !== 'held') }, (h) => { h.events[3].checks[0].exitCode = 1 },
    (h) => { h.events[3].agent = ADA }, (h) => { delete h.events[1].change }, (h) => { h.events.reverse() }].map((f) => edit((r) => f(r.handovers[0]))).filter((x) => x.rooms[0].handovers.some((h) => h.itemId === 'w1') || x.warnings.length !== 1)
  return { pass: bad.length === 0, bad: bad.map((b) => b.warnings) }
})
check('saved.count.1 a save count that is not one reads as none, and a memory kept twice is kept once', () => {
  const twice = edit((r) => { r.memory.push(r.memory[0]) })
  return { pass: [-1, 1.5, '3', null].every((v) => edit((r) => { r.rev = v }).rooms[0].rev === 0) && edit((r) => { r.rev = 4 }).rooms[0].rev === 4 && twice.rooms[0].memory.length === full()[0].memory.length && twice.warnings.length === 1 }
})
check('saved.loan.3 mending one broken loan leaves a good one alone', () => {
  const x = edit((r, all) => { r.team.push({ agentId: 't:q', from: 'gone' }); all.push({ ...JSON.parse(JSON.stringify(all[1])), id: 'ops', plan: [], moves: [], team: [{ agentId: BO, from: 'web' }] }) })
  const at = (i) => x.rooms[i].team.find((s) => s.agentId === BO)
  const crossed = [base({ id: 'a', team: [{ agentId: ADA, lentTo: 'b' }, { agentId: BO }] }), base({ id: 'b', team: [{ agentId: BO, from: 'a' }] }), base({ id: 'c', team: [{ agentId: ADA, from: 'a' }] })]
  return { pass: x.warnings.length === 2 && at(0).lentTo === 'pay' && at(1).from === 'web' && at(2) === undefined && M.roomsProblem(crossed) !== null && M.roomsProblem(crossed.slice(0, 2)) !== null && M.roomsProblem([crossed[0]]) !== null, w: x.warnings, x: x.rooms.map((r) => r.team) }
})
check('saved.rule.1 a rule that cannot be read is Ask me, and says so', () => { const x = edit((r) => { r.rule = 'Go ahead' }); return { pass: x.rooms[0].rule === 'ask' && x.warnings.length === 1, x: x.warnings } })
check('saved.loan.1 a loan whose other half is gone comes home, and nobody is lost or in two places', () => {
  const a = edit((_r, all) => { all.pop() }), b = edit((r) => { r.team = r.team.filter((s) => s.agentId !== BO) }), c = edit((_r, all) => { all[1].team.push({ agentId: ADA }) })
  const t = [a, b, c].map((x) => [M.roomsProblem(x.rooms), x.warnings.length])
  return { pass: t.every(([p, n]) => p === null && n > 0) && a.rooms[0].team.some((s) => s.agentId === BO && s.lentTo === undefined) && !c.rooms[1].team.some((s) => s.agentId === ADA), t }
})
check('saved.scrub.1 a key typed into the file is scrubbed on the way in', () => { const x = edit((r) => { r.memory[0].text = `AKIA${'A'.repeat(16)}` }); return { pass: !JSON.stringify(x.rooms).includes('AKIA') } })
check('import.1 a room from somebody else brings its goal and memory, asks, and starts nothing until you look', () => {
  const f = { ...full()[0], reviewed: true }, { room } = M.importRoom(JSON.parse(JSON.stringify(f)), { id: 'new', at: 7 })
  const w = { ...room, team: [{ agentId: ADA }], plan: works(1) }
  const seen = M.reviewRoom(w)
  return { pass: room.reviewed === false && room.rule === 'ask' && room.goal === f.goal && room.memory.length === 3 && [room.team, room.plan, room.handovers, room.moves].every((x) => x.length === 0) &&
    !rec(w, 'w1', E.give(ADA, 9, 'you')).ok && rec(seen, 'w1', E.give(ADA, 9, 'you')).ok && !('reviewed' in seen) && 'reason' in M.importRoom({}, { id: 'n', at: 1 }), room }
})
check('import.2 any stored mark at all reads as not looked at', () => ({ pass: [true, false, null, 'yes'].every((v) => edit((r) => { r.reviewed = v }).rooms[0].reviewed === false) && !('reviewed' in full()[0]) }))
check('saved.bad.3 two rooms with one id, too many rooms, and lists that are too long keep the first and say so', () => {
  const twin = edit((r, all) => { all[1].id = 'web' }), many = parse(Array.from({ length: M.ROOMS_MAX + 2 }, (_, i) => base({ id: `r${i}` })))
  const long = parse([base({ plan: works(M.ROOM_PLAN_MAX + 3) })])
  return { pass: twin.rooms.length === 1 && twin.warnings.some((w) => w.includes('has that id')) && many.rooms.length === M.ROOMS_MAX && many.warnings.length === 2 && long.rooms[0].plan.length === M.ROOM_PLAN_MAX && long.warnings.length === 3, w: twin.warnings }
})
check('saved.forged.2 a stored move that changes what its kind cannot, or that a lead could not make, is dropped', () => {
  const rule = { roomId: 'web', part: 'rule', before: 'go', after: 'ask' }, m = (o) => ({ id: 'z', kind: 'rule', by: 'you', at: 1, seq: 1, changes: [rule], ...o })
  const kept = (x) => edit((r) => { r.moves.push(x) }).rooms[0].moves.some((y) => y.id === 'z')
  const order = (before, after) => m({ kind: 'reorder', changes: [{ roomId: 'web', part: 'order', before, after }] })
  const bad = [m({ kind: 'lend', by: 'lead' }), m({ by: 'lead' }), m({ kind: 'dance' }), m({ changes: [{ ...rule, before: 'yolo' }] }), order(['a', 'b'], ['a', 'c']), order(['a'], ['a', 'b']), order(['a', 'b'], ['a']), order(['a', 'a'], ['a', 'a']),
    m({ kind: 'hire', changes: [{ roomId: 'web', part: 'team', key: ADA, after: { at: -1, value: { agentId: ADA } } }] }), m({ kind: 'hire', changes: [{ roomId: 'web', part: 'team', key: ADA }] }), m({ at: null }), m({ seq: undefined })]
  return { pass: kept(m({})) && kept(order(['a', 'b'], ['b', 'a'])) && bad.every((x) => !kept(x)), bad: bad.map(kept) }
})
check('saved.undone.1 a mark that cannot be read still means taken back', () => {
  const x = edit((r) => { r.moves[0].undone = 'yes' }), id = x.rooms[0].moves[0].id
  return { pass: x.warnings.length === 0 && x.rooms[0].moves[0].undone !== undefined && !M.undoMove(x.rooms, id, { at: 99, by: 'you' }).ok }
})
check('saved.seat.1 a seat with a field that cannot be read is dropped, not read as something else', () => {
  const bad = [{ agentId: 't:q', panelId: 5 }, { agentId: 't:q', lentTo: '' }, { agentId: 't:q', from: null }, { agentId: 'p:q' }, { agentId: 'p:q', panelId: 'c4' }].map((s) => edit((r) => { r.team.push(s) }))
  return { pass: bad.every((x) => x.warnings.length === 1 && x.rooms[0].team.length === full()[0].team.length), w: bad.map((x) => x.warnings) }
})
check('saved.loan.2 a chain of broken loans, a shared conversation and a task in two plans all settle, and settle once', () => {
  const seat = (agentId, more) => ({ agentId, ...more })
  const cases = [
    [base({ id: 'a', team: [seat(ADA, { lentTo: 'b' })] }), base({ id: 'b', team: [seat(ADA, { from: 'a', lentTo: 'c' })] }), base({ id: 'c', team: [seat(ADA, { from: 'b' })] })],
    [base({ id: 'a', team: [seat(ADA, { from: 'a', lentTo: 'a' })] }), base({ id: 'b', team: [seat(BO, { from: 'a' })] })],
    [base({ id: 'a', team: [seat(ADA, { panelId: 'c1' }), seat(BO, { panelId: 'c1' })], plan: works(2) }), base({ id: 'b', plan: works(3) })]].map((rs) => { const one = parse(rs), two_ = parse(JSON.parse(JSON.stringify(one.rooms))); return [M.roomsProblem(one.rooms), one.warnings.length > 0, two_.warnings.length, one.rooms.map((r) => [r.team.length, r.plan.length])] })
  return { pass: cases.every(([p, warned, again]) => p === null && warned && again === 0) && eq(cases[2][3], [[1, 2], [0, 1]]), cases }
})
check('saved.text.1 text at its limit, with a key across the cut, reads back exactly as it was kept', () => {
  for (let pad = 0; pad < 60; pad += 1) {
    const r = M.makeMove(rooms(), { kind: 'remember', roomId: 'web', note: { id: 'k', text: `${'x '.repeat((M.ROOM_TEXT_MAX - pad) / 2 | 0)}ghp_${'a'.repeat(36)} end`, by: 'lead', at: 1 } }, by('lead')).value
    const x = parse(JSON.parse(JSON.stringify(r)))
    if (!eq(x.rooms, r) || r[0].memory[0].text.length > M.ROOM_TEXT_MAX) return { pass: false, pad }
  }
  return true
})
check('import.3 what came with a room is marked as somebody else\'s, never as yours or as an agent\'s here', () => {
  const f = full()[0]
  f.memory.push({ id: 'mine', text: 'I said so', by: 'you', at: 1 })
  const { room } = M.importRoom(JSON.parse(JSON.stringify(f)), { id: 'new', at: 7 })
  return { pass: room.memory.length === 4 && room.memory.every((n) => n.by === 'import') && eq(parse([JSON.parse(JSON.stringify(room))]).rooms, [room]), m: room.memory }
})
check('saved.fuzz.1 any one field of a saved room, spoilt any way: never a crash, never a silent loss, and what is kept reads back clean', () => {
  const src = full()
  src[0].plan.push({ itemId: 'late', after: ['w1'] })
  src[0].handovers.push({ itemId: 'w3', events: [{ ...E.give(ADA, 1), panelId: 'c1' }, E.built(ADA, 1, 2), E.give(BO, 3), { ...E.found(BO, 1, 4), check: run(5, 4, 1), on: change(5) }, { ...E.changed(6, 5), by: 'you' }, E.changed(7, 6, DEE), E.blocked(7), E.outside(8)] })
  const text = JSON.stringify(src), paths = []
  const walkIn = (v, p) => { if (v !== null && typeof v === 'object') for (const k of Object.keys(v)) { paths.push([...p, k]); walkIn(v[k], [...p, k]) } }
  walkIn(src, [])
  // Quiet on purpose: a count, a mark that still counts as made, words nobody has to give, blanks, and a clock that ran backwards.
  const quiet = /\.(rev|reviewed|undone(\..+)?|why|said|outputId|required\.\d+|events\.\d+\.at)$|^\.\d+$/
  const bad = [], GONE = Symbol('gone')
  for (const p of paths) for (const v of [GONE, null, '', ' ', 7, -1, 1.5, 'zzz', [], {}, [null], true]) {
    const r = JSON.parse(text)
    const at = p.slice(0, -1).reduce((x, k) => x[k], r), k = p.at(-1)
    if (v === GONE) { if (Array.isArray(at)) continue; delete at[k] } else at[k] = v
    const x = parse(JSON.parse(JSON.stringify(r))), again = parse(JSON.parse(JSON.stringify(x.rooms)))
    if (again.warnings.length > 0 || !eq(again.rooms, x.rooms) || M.roomsProblem(x.rooms) !== null) bad.push(['unsteady', p.join('.'), String(v)])
    if (v === ' ') at[k] = '' // trimmed, which loses nothing
    if (k === 'yours' && eq(v, [])) delete at[k] // an empty list is none
    if (bad.at(-1)?.[1] !== p.join('.') && x.warnings.length === 0 && !eq(x.rooms, r) && !quiet.test(`.${p.join('.')}`)) bad.push(['silent', p.join('.'), String(v)])
  }
  return { pass: parse(JSON.parse(text)).warnings.length === 0 && paths.length > 300 && bad.length === 0, n: paths.length, bad: bad.slice(0, 40), count: bad.length, w: parse(JSON.parse(text)).warnings }
})
check('saved.rename.1 panels given new ids keep the same agents in every seat, event and move', () => {
  const r = M.renamePanels(full(), (id) => (/^(c[135]|y[123])$/.test(id) ? `${id}0` : id)), x = parse(JSON.parse(JSON.stringify(r)))
  const text = JSON.stringify(r)
  return { pass: x.warnings.length === 0 && eq(x.rooms, r) && !text.includes('"p:c3"') && text.includes('"p:c30"') && !/"(c[135]|y[123])"/.test(text) && eq(r[0].yours, ['y10', 'y30']) && r[0].moves.flatMap((m) => m.changes).some((c) => c.part === 'team' && c.after?.prev === 'p:c30') && M.handoverState(r[0].handovers[0]).readers[0] === 'p:c30', w: x.warnings }
})

/* ── In the layout, and through the door ──────────────────────────────── */

const { mkdtempSync, writeFileSync, readFileSync, rmSync } = require('node:fs')
const dir = mkdtempSync(join(require('node:os').tmpdir(), 'tc-rooms-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const pane = (id) => ({ id, x: 0, y: 0, w: 720, h: 460, z: 1, cwd: '~', args: ['-l'], title: id })
const space = (over = {}) => ({ id: 'w1', name: 'Canvas', panels: ['c1', 'c3'].map(pane), groups: [], camera: { x: 0, y: 0, scale: 1 }, selectedId: null, focusedId: null, bookmarks: [], runs: [], ...over })
const file = (...workspaces) => { const { snapshot } = S.parseLayout('{}'); const { settings: _s, ...rest } = snapshot; return { ...rest, activeWorkspaceId: 'w1', workspaces } }
let files = 0
const open = (layout) => {
  const filePath = join(dir, `l${++files}.json`), warnings = []
  if (layout) writeFileSync(filePath, JSON.stringify(layout))
  const make = () => { const s = S.createLayoutStore({ filePath, schedule: () => () => {}, onWarning: (w) => warnings.push(w) }); s.load(); return s }
  return { store: make(), again: make, disk: () => JSON.parse(readFileSync(filePath, 'utf8')), warnings }
}
const fresh = (r) => ({ ...r, rev: 0 })

check('store.old.1 a layout from before rooms opens with none, says nothing, and is written back without a word about them', () => {
  const o = open(file(space()))
  o.store.save(o.store.initial()); o.store.flushSync()
  return { pass: o.warnings.length === 0 && eq(o.store.rooms('w1'), []) && !('rooms' in o.disk().workspaces[0]) && o.disk().workspaces[0].panels.length === 2 && !('rooms' in o.store.initial()), w: o.warnings }
})
check('store.bad.1 a malformed room is dropped with a warning, and the canvas and the other room stay', () => {
  const [a, b] = full(), o = open(file(space({ rooms: [{ ...b, goal: 5 }, { ...a, team: [], moves: [] }] }))), p = open(file(space({ rooms: 'x' })))
  return { pass: o.store.rooms('w1').length === 1 && o.store.initial().panels.length === 2 && o.warnings.some((w) => w.includes('dropped room pay')) && p.store.initial().panels.length === 2 && p.warnings.length === 1, w: o.warnings }
})
check('store.round.1 rooms saved through the store are there after a restart, exactly, and undo still works on them', () => {
  const f = full(), o = open(file(space())), r = o.store.saveRooms('w1', { rooms: f.map(fresh) })
  o.store.flushSync()
  const back = o.again().rooms('w1'), last = back[0].moves.filter((m) => m.undone === undefined).at(-1)
  return { pass: r.kind === 'saved' && eq(r.rooms, back) && eq(back, f.map((x) => ({ ...x, rev: 1 }))) && o.warnings.length === 0 && M.undoMove(back, last.id, { at: 99, by: 'you' }).ok, r: r.reason }
})
check('store.canvas.1 the canvas saving, switching and renaming never touches the rooms; a reset clears that canvas\'s and no other\'s', () => {
  const f = full(), o = open(file(space({ rooms: f }), space({ id: 'w2', panels: [], rooms: [base({ id: 'other' })] })))
  const canvas = o.store.initial()
  o.store.save({ ...canvas, panels: [] }); o.store.renameWorkspace('w1', 'New'); o.store.activateWorkspace('w2', canvas); o.store.activateWorkspace('w1', o.store.initial())
  const kept = eq(o.store.rooms('w1'), f)
  o.store.reset(); o.store.flushSync()
  return { pass: kept && !('rooms' in o.disk().workspaces[0]) && o.disk().workspaces[1].rooms.length === 1, kept }
})
check('store.stale.1 a save made on an older room writes nothing and answers with what is there', () => {
  const o = open(file(space({ rooms: full() }))), read = o.store.rooms('w1')
  const one = o.store.saveRooms('w1', { rooms: [{ ...read[0], goal: 'First' }] })
  const two_ = o.store.saveRooms('w1', { rooms: [{ ...read[1], goal: 'Mine' }, { ...read[0], goal: 'Second' }] })
  const now = o.store.rooms('w1')
  const t = [o.store.saveRooms('w1', { rooms: [], removed: [{ id: 'web', rev: 0 }] }), o.store.saveRooms('w1', { rooms: [{ ...base({ id: 'never' }), rev: 3 }] })]
  return { pass: one.kind === 'saved' && one.rooms[0].rev === 1 && two_.kind === 'stale' && eq(two_.rooms, now) && now[0].goal === 'First' && now[1].goal === full()[1].goal && t.every((x) => x.kind === 'stale'), one: one.kind, two_: two_.kind }
})
check('store.refuse.1 what the next launch would drop or mend is refused now, whole, and nobody holds a line into the store', () => {
  const o = open(file(space({ rooms: full() }))), was = o.store.rooms('w1')
  const half = was[0].team.map(({ lentTo: _l, ...s }) => s)
  const t = [
    { rooms: [{ ...was[0], team: half }] }, { rooms: [{ ...was[0], rule: 'yolo' }] }, { rooms: [{ ...was[1], goal: 'ok' }, { ...was[0], name: '' }] }, { rooms: [], removed: [{ id: 'pay', rev: 0 }] }, { rooms: [{ ...was[1], goal: 'ok' }, { ...was[1], goal: 'no' }] }, { rooms: [{ ...was[1], goal: 'ok' }], removed: [{ id: 'pay', rev: 0 }] }, { rooms: [base({ id: 'z' }), base({ id: 'z' })] }, { rooms: Array.from({ length: M.ROOMS_MAX - 1 }, (_, i) => base({ id: `r${i}` })) }, {}, null, { rooms: 'x' }].map((s) => o.store.saveRooms('w1', s))
  const nowhere = o.store.saveRooms('w9', { rooms: [] })
  o.store.rooms('w1')[0].goal = 'reached in'
  return { pass: t.every((x) => x.kind === 'refused' && x.reason) && nowhere.kind === 'refused' && eq(o.store.rooms('w1'), was), t: t.map((x) => x.reason ?? x.kind) }
})
check('store.close.1 a closed room is saved as one change with the rooms its loans went home to', () => {
  const lent = M.makeMove(rooms(), ACTS[5], by('you')).value, o = open(file(space({ rooms: lent }))), left = M.closeRoom(o.store.rooms('w1'), 'pay').value
  // Half of it, the room gone and the loan still open, is refused.
  const half = o.store.saveRooms('w1', { rooms: [], removed: [{ id: 'pay', rev: 0 }] }), r = o.store.saveRooms('w1', { rooms: left, removed: [{ id: 'pay', rev: 0 }] })
  return { pass: half.kind === 'refused' && r.kind === 'saved' && r.rooms.length === 1 && r.rooms[0].team.every((x) => x.lentTo === undefined), half: half.reason, r: r.kind }
})
check('store.empty.1 removing the last room leaves no key behind', () => {
  const o = open(file(space({ rooms: [base()] })))
  const r = o.store.saveRooms('w1', { rooms: [], removed: [{ id: 'web', rev: 0 }] })
  o.store.flushSync()
  return { pass: r.kind === 'saved' && !('rooms' in o.disk().workspaces[0]) }
})
check('store.restore.1 a restored workspace\'s rooms name its own panels and never a live one in the first', () => {
  const [a, b] = full(), layout = file(space({ rooms: [a, b] })), bytes = JSON.stringify(layout)
  const r = S.restoreFromSnapshot(S.parseLayout(bytes).snapshot, bytes, 5000, (n) => `n${n}`), w = r.layout.workspaces.at(-1), ids = w.panels.map((p) => p.id)
  const names = [...JSON.stringify(w.rooms).matchAll(/"(?:panelId":"|p:)([^"]+)"/g)].map((m) => m[1])
  const warnings = [], read = M.parseRooms(JSON.parse(JSON.stringify(w.rooms)), warnings)
  const seat = w.rooms[0].team.find((s) => s.agentId.startsWith('p:'))
  // Restored again and again, a closed panel keeps the name it was given, or the names would outgrow what an id may be.
  let last = r.layout
  for (let n = 0; n < 12; n += 1) { const t = JSON.stringify({ ...last, workspaces: [last.workspaces.at(-1)], activeWorkspaceId: last.workspaces.at(-1).id }); last = S.restoreFromSnapshot(S.parseLayout(t).snapshot, t, 6000 + n, (x) => `n${n}-${x}`).layout }
  const again = []; M.parseRooms(JSON.parse(JSON.stringify(last.workspaces.at(-1).rooms)), again)
  return { pass: again.length === 0 && last.workspaces.at(-1).rooms[0].team.length === w.rooms[0].team.length && r.kind === 'restored' && names.length > 5 && names.every((n) => ids.includes(n) || n.startsWith('closed-')) && warnings.length === 0 && eq(read, w.rooms) && seat.panelId === ids[1] && names.includes(`closed-${w.id}-c5`) && !names.includes('c1') && !names.includes('c3') && eq(r.layout.workspaces[0].rooms, [a, b]), names: [...new Set(names)], warnings }
})

const checkLater = async (id, test) => {
  try { const r = await test(); ok(id, r === true || r.pass === true, r === true ? '' : JSON.stringify(r)?.slice(0, 1500)) } catch (error) { ok(id, false, error.stack) }
}
const doorOf = (store) => { const calls = []; return { calls, list: async (w) => store.rooms(w), save: async (w, s) => { calls.push(s); return store.saveRooms(w, JSON.parse(JSON.stringify(s))) } } }

void (async () => {
  await checkLater('client.change.1 a change sends only the rooms it touched, tells who is listening, and holds what was stored', async () => {
    const o = open(file(space({ rooms: full() }))), door = doorOf(o.store), c = S.createRoomsClient(door, 'w1')
    let told = 0
    const before = c.get(), off = c.subscribe(() => { told += 1 })
    const r = await c.change((rs) => M.makeMove(rs, { kind: 'rename', roomId: 'pay', name: 'Money' }, by('you')))
    const held = c.get(), no = await c.change((rs) => M.makeMove(rs, { kind: 'rename', roomId: 'pay', name: 'Money' }, by('you'))), same = await c.change((rs) => ({ ok: true, value: rs }))
    off()
    await c.change((rs) => M.makeMove(rs, { kind: 'rename', roomId: 'pay', name: 'Cash' }, by('you')))
    return { pass: before === null && r.ok && door.calls.length === 2 && eq(door.calls[0].rooms.map((x) => x.id), ['pay']) && told === 2 && !no.ok && same.ok && eq(c.get(), o.store.rooms('w1')) && held[1].name === 'Money', told, calls: door.calls.length }
  })
  await checkLater('client.race.1 two windows and two changes at once: each is made on what is stored, and none is lost', async () => {
    const o = open(file(space({ rooms: [base()] }))), a = S.createRoomsClient(doorOf(o.store), 'w1'), b = S.createRoomsClient(doorOf(o.store), 'w1')
    await Promise.all([a.load(), b.load()])
    const note = (id) => (rs) => M.makeMove(rs, { kind: 'remember', roomId: 'web', note: { id, text: id, by: 'you', at: 1 } }, by('you'))
    const r = await Promise.all([a.change(note('1')), a.change(note('2')), b.change(note('3')), b.change(note('4'))])
    const kept = o.store.rooms('w1')[0]
    return { pass: r.every((x) => x.ok) && kept.memory.length === 4 && kept.moves.length === 4 && kept.rev === 4, r: r.map((x) => x.reason), n: kept.memory.length }
  })
  await checkLater('client.race.2 a change that no longer makes sense on what is stored is refused in its own words, and a refusal or a dead door stops nothing after it', async () => {
    const o = open(file(space({ rooms: [base({ team: [{ agentId: ADA }] })] }))), a = S.createRoomsClient(doorOf(o.store), 'w1'), door = doorOf(o.store), b = S.createRoomsClient(door, 'w1')
    await Promise.all([a.load(), b.load()])
    const go = (c) => c.change((rs) => M.makeMove(rs, { kind: 'release', roomId: 'web', agentId: ADA }, by('you')))
    await go(a)
    const late = await go(b), bad = await b.change((rs) => ({ ok: true, value: [{ ...rs[0], rule: 'yolo' }] }))
    const save = door.save; door.save = async () => { throw new Error('gone') }
    const dead = await b.change((rs) => ({ ok: true, value: [] }))
    door.save = save
    const after = await b.change((rs) => ({ ok: true, value: [] }))
    door.save = async () => ({ kind: 'stale', rooms: [base()] })
    const never = await b.change((rs) => ({ ok: true, value: [...rs, base({ id: `x${rs.length}` })] }))
    return { pass: !late.ok && late.reason === 'It does not work here' && !bad.ok && bad.reason.includes('rule') && !dead.ok && dead.reason.includes('gone') && after.ok && o.store.rooms('w1').length === 0 && !never.ok, late, bad, dead, never }
  })

  await checkLater('client.told.1 a listener that throws neither undoes a stored change nor keeps the others from hearing', async () => {
    const o = open(file(space({ rooms: [base()] }))), door = doorOf(o.store), c = S.roomsClient(door, 'w1')
    let told = 0
    const loud = console.error; console.error = () => {}
    c.subscribe(() => { throw new Error('mine') }); S.roomsClient(door, 'w1').subscribe(() => { told += 1 })
    const r = await c.change((rs) => M.makeMove(rs, { kind: 'goal', roomId: 'web', goal: 'New' }, by('you')))
    console.error = loud
    return { pass: r.ok && told === 2 && S.roomsClient(door, 'w1').get()[0].goal === 'New' && S.roomsClient(door, 'w2') !== c, told, r }
  })
  await checkLater('client.door.1 the browser preview, whose doors refuse everything, is a reason and not a crash; after a failed save the rooms are read again', async () => {
    const no = { kind: 'unavailable', ok: false, reason: 'Not in the preview' }, add = (rs) => ({ ok: true, value: [...rs, base({ id: 'n' })] })
    const web = S.createRoomsClient({ list: async () => no, save: async () => no }, 'w1'), half = S.createRoomsClient({ list: async () => [], save: async () => no }, 'w1')
    const a = await web.change(add), b = await half.change(add), l = await web.load().then(() => 'read', () => 'rejected')
    const o = open(file(space({}))), door = doorOf(o.store), save = door.save, c = S.createRoomsClient(door, 'w1')
    door.save = async (w, s) => { await save(w, s); throw new Error('lost the answer') }
    const first = await c.change(add); door.save = save
    const second = await c.change((rs) => (rs.some((r) => r.id === 'n') ? { ok: false, reason: 'It is there' } : add(rs)))
    return { pass: !a.ok && web.get() === null && l === 'rejected' && !b.ok && b.reason === 'Not in the preview' && eq(half.get(), []) && !first.ok && second.reason === 'It is there', a, b, first, second }
  })

  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})()
