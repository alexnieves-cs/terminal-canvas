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

const check = (id, test) => {
  try { const r = test(); ok(id, r === true || r.pass === true, r === true ? '' : JSON.stringify(r)?.slice(0, 1500)) } catch (error) { ok(id, false, error.stack) }
}
const eq = require('node:util').isDeepStrictEqual
const rnd = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const pick = (r, xs) => xs[Math.floor(r() * xs.length)]

const change = (n) => ({ base: 'abc123', content: n.toString(16).padStart(32, '0') })
const EMPTY = { base: 'abc123', content: EMPTY_REVIEW_CONTENT }
const run = (n, at, exitCode = 0, command = 'npm test', more = {}) => ({ key: `ledger:p:${at}`, panelId: 'checks', command, exitCode, startedAt: at, at, tested: change(n), ...more })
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
  return { pass: t.every((x) => x === true) && walk([...breaking, E.held(BO, 1, 6, [run(1, 6, 0)], [])]).s?.stage === 'reading' &&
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
  const s = [...breaking, E.changed(2, 6)]
  const a = walk(s).s, b = refuses(s, E.held(BO, 2, 7, [run(2, 5)]), 'before the breaker')
  return { pass: a.agent === BO && a.since === 6 && b === true && !('agent' in walk([...TO_BREAK, E.changed(2, 6)]).s) && walk([...TO_READ, E.give(CY, 6), E.changed(2, 7)]).s.agent === undefined, a, b }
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
  const reader = [...TO_READ, E.give(CY, 6), E.back('lead', 7), E.changed(2, 8)]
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
check('handover.over.1 nothing follows a merge but the record of it, and only taking it back follows a drop', () => {
  const all = [E.give(DEE, 9), E.built(ADA, 2, 9), E.held(BO, 1, 9), E.read(CY, 1, 9), E.changed(2, 9), E.blocked(9), E.mine(1, 9), E.rule(1, 9, 'go', 'low'), E.outside(9), E.drop('you', 9), { kind: 'sent-back', by: 'you', at: 9, words: 'no' }]
  const bad = all.filter((e) => refuses([...TO_DECIDE, E.mine(1, 8)], e, 'already merged') !== true || refuses([...TO_DECIDE, E.drop('you', 8)], e, 'was dropped') !== true)
  const back = walk([...TO_DECIDE, E.drop('you', 8), E.back('you', 9)]).s
  return { pass: bad.length === 0 && back.stage === 'deciding', bad, back }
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
check('handover.empty.1 work that came to nothing can be found wanting or accepted by you, never held, read or accepted by a rule', () => {
  const none = (e) => ({ ...e, change: EMPTY })
  const s = [...TO_BREAK, none(E.changed(1, 3)), E.give(BO, 4)]
  const t = [refuses(s, { ...none(E.held(BO, 1, 5)), checks: [run(1, 5, 0, 'npm test', { tested: EMPTY })] }, 'nothing in it')]
  return { pass: t.every((x) => x === true) && walk([...s, none(E.found(BO, 1, 5))]).s?.stage === 'fixing' && walk([...s, none(E.mine(1, 5))]).s?.stage === 'accepted', t }
})
check('handover.undo.3 the lead takes back only what the lead did', () => {
  const t = [refuses([E.give(ADA, 1, 'you')], E.back('lead', 2), 'Only you'), refuses([...TO_BREAK, E.drop('you', 3)], E.back('lead', 4), 'Only you')]
  return { pass: t.every((x) => x === true) && walk([...TO_BREAK, E.drop('lead', 3), E.back('lead', 4)]).s?.stage === 'breaking', t }
})
check('handover.could.1 who could take it: nobody on the wrong side, no bad ids, and the ones who have not seen it first', () => {
  const s = walk([E.give(DEE, 1), E.give(ADA, 2), E.built(ADA, 1, 3), E.give(BO, 4), E.changed(2, 5)]).s
  const back = walk([...breaking, E.found(BO, 1, 5)]).s
  return { pass: eq(M.whoCouldTake(s, [ADA, BO, 'nobody', DEE, CY]), [CY, BO]) && eq(M.whoCouldTake(back, [CY, ADA, BO]), [ADA, CY]) && eq(M.whoCouldTake(walk(TO_DECIDE).s, [DEE]), []), s: M.whoCouldTake(s, [ADA, BO, DEE, CY]) }
})
check('handover.check.1 a check record becomes evidence only with an exit code, the content it ran on, and a start', () => {
  const rec = { key: 'ledger:c1:40', panelId: 'c1', command: 'npm test', exitCode: 0, at: 60, tested: change(1), source: 'ledger', observed: 'observed' }
  const a = M.handoverCheckOf(rec), { exitCode: _e, ...open } = rec, { tested: _t, ...blind } = rec
  return { pass: a?.startedAt === 40 && a.at === 60 && a.panelId === 'c1' && M.handoverCheckOf(open) === null && M.handoverCheckOf(blind) === null && M.handoverCheckOf({ ...rec, key: 'ledger' }) === null && M.handoverCheckOf({ ...rec, observed: 'running' }) === null, a }
})
check('handover.time.1 a clock set back does not freeze the piece: it is recorded at the last known time', () => {
  const r = walk([...TO_BREAK, E.give(BO, 1)])
  return { pass: r.h.events[2].at === 2 && refuses(TO_BREAK, E.give(BO, NaN), 'missing something') === true && refuses(TO_BREAK, E.give(BO, Infinity), 'missing something') === true, r }
})
check('handover.full.1 a record that is full still takes a merge and a drop', () => {
  const h = { itemId: 'w', events: [...TO_BREAK, ...Array.from({ length: M.HANDOVER_EVENTS_MAX }, (_, i) => E.give(BO, 3 + i))] }
  const at = 999
  return { pass: !M.applyEvent(h, E.give(CY, at)).ok && M.applyEvent(h, E.mine(1, at)).ok && [E.drop('you', at), E.back('you', at), E.blocked(at), E.changed(2, at), E.outside(at)].every((e) => M.applyEvent(h, e).ok) }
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

const ls = { tool: 'Bash', input: { command: 'npm test' } }, rm = { tool: 'Bash', input: { command: 'cd x && rm -rf y' } }
check('rule.request.1 Ask me asks everything; the other two answer what is not high risk; nothing ever answers high risk for you', () => {
  const who = (rule, r) => M.answerRequest(rule, r).who
  return { pass: who('ask', ls) === 'you' && who('ask-risky', ls) === 'rule' && who('go', ls) === 'rule' && M.ROOM_RULES.every((r) => who(r, rm) === 'you') && who('nonsense', ls) === 'you' }
})
check('rule.work.1 finished work: Ask me asks, Go ahead does not, Ask if risky asks for a high-risk command and for work nobody recorded', () => {
  const who = (rule, r) => M.answerWork(rule, r).who
  return { pass: who('ask', [ls]) === 'you' && who('go', null) === 'rule' && who('ask-risky', [ls]) === 'rule' && who('ask-risky', [ls, rm, ls]) === 'you' && who('ask-risky', null) === 'you' && who('nonsense', [ls]) === 'you' }
})
check('rule.risk.1 risky is approval-risk.ts and the rule file keeps no list of its own', () => {
  const src = require('node:fs').readFileSync(join(ROOT, 'src/shared/rooms/rule.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
  return { pass: /approvalRisk\(/.test(src) && !/RegExp|\/\\b|\brm\b|sudo|publish/.test(src) && M.workRisk([]) === 'low' && M.workRisk(null) === 'unknown' && M.workRisk([ls, rm]) === 'high' }
})

const base = (over = {}) => ({ ...M.newRoom({ id: 'web', name: 'Web app', goal: 'Members can take their recipes with them', at: 1 }).value, ...over })
const works = (n, p = 'w') => Array.from({ length: n }, (_, i) => ({ itemId: `${p}${i + 1}` }))
const facts = (over = {}) => ({ requests: [], requestsOf: () => [ls], ...over })
const two = [{ itemId: 'w1', events: TO_DECIDE }, { itemId: 'w2', events: TO_DECIDE }]
check('pause.1 one waiting item goes on, two pause the room, and answering one starts it again', () => {
  const one = base({ plan: works(3), handovers: two.slice(0, 1) }), both = base({ plan: works(3), handovers: two })
  const a = M.waitingFor(one, facts()), b = M.waitingFor(both, facts())
  const answered = base({ plan: works(3), handovers: [two[0], { itemId: 'w2', events: [...TO_DECIDE, E.mine(1, 9)] }] })
  return { pass: a.length === 1 && !M.roomPaused(a) && M.startProblem(one, a) === null && b.length === 2 && M.roomPaused(b) && M.startProblem(both, b) !== null && !M.roomPaused(M.waitingFor(answered, facts())) && M.startProblem({ ...one, reviewed: false }, []).includes('somewhere else'), a, b }
})
check('pause.2 work the rule will accept is not waiting for you; a request, a question and stuck work are', () => {
  const room = base({ rule: 'ask-risky', plan: works(3), handovers: two })
  const w = M.waitingFor(room, facts({ requestsOf: (id) => (id === 'w1' ? [ls] : [rm]), requests: [{ id: 'r1', agentId: ADA, ...ls }, { id: 'r2', agentId: ADA, ...rm }], questions: [{ id: 'q1', agentId: BO }] }))
  return { pass: eq(w.map((x) => x.kind), ['decide', 'request', 'question']) && w[0].itemId === 'w2' && w[1].requestId === 'r2', w }
})
check('pause.3 a paused room gives the lead no new work, still moves what is under way, and never stops you', () => {
  const room = base({ team: [{ agentId: ADA }, { agentId: BO }, { agentId: CY, panelId: 'c3' }, { agentId: DEE }], plan: works(4), handovers: [...two, { itemId: 'w3', events: TO_BREAK }] })
  const w = M.waitingFor(room, facts())
  const lead = M.recordHandover(room, 'w4', E.give(ADA, 9), w), under = M.recordHandover(room, 'w3', E.give(BO, 9), w), you = M.recordHandover(room, 'w4', E.give(ADA, 9, 'you'), w)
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
  { kind: 'remember', roomId: 'web', note: { id: 'k', text: 'Money code waits', by: ADA, at: 5 } }, { kind: 'goal', roomId: 'web', goal: 'Another goal' }, { kind: 'rename', roomId: 'web', name: 'Site' }, { kind: 'rule', roomId: 'web', rule: 'go' }]
check('move.undo.1 every kind of move, taken back, leaves the rooms exactly as they were', () => {
  const bad = []
  const all = ACTS.map((a) => [rooms(), a])
  const lent = M.makeMove(rooms(), { kind: 'lend', roomId: 'web', agentId: BO, to: 'pay' }, by('lead')).value
  all.push([lent, { kind: 'return', roomId: 'web', agentId: BO }], [lent, { kind: 'return', roomId: 'pay', agentId: BO }])
  all.push([M.makeMove(rooms(), ACTS[6], by('you')).value, { kind: 'forget', roomId: 'web', noteId: 'k' }])
  for (const [before, a] of all) {
    const s = by('you'), was = JSON.stringify(before), done = M.makeMove(before, a, s)
    const back = done.ok ? M.undoMove(done.value, s.id, { at: 99, by: 'you' }) : done
    if (!back.ok || eq(body(done.value), body(before)) || !eq(body(back.value), body(before)) || JSON.stringify(before) !== was) bad.push({ kind: a.kind, back })
    else if (back.value.flatMap((r) => r.moves).find((m) => m.id === s.id)?.undone?.by !== 'you' || M.undoMove(back.value, s.id, { at: 100, by: 'you' }).ok) bad.push({ kind: a.kind, twice: true })
  }
  return { pass: bad.length === 0 && new Set(all.map(([, a]) => a.kind)).size === 12, bad }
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
  r = [M.recordHandover(r[0], 'w1', E.give('t:eve', 60)).value, r[1]]
  const p = by('lead'), planned = M.makeMove(rooms(), ACTS[0], p).value, started = [M.recordHandover(planned[0], 'n1', E.give(ADA, 60)).value, planned[1]]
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
  for (const e of [E.give(ADA, 60), E.built(ADA, 1, 61), E.give(BO, 62), { ...E.found(BO, 1, 63), findings: [`prints ${key}`], check: run(1, 63, 1, `curl ${key}`) }]) room = M.recordHandover(room, 'w1', e).value
  const padded = M.makeMove(rooms(), { kind: 'remember', roomId: 'web', note: { id: 'k', text: `${'x'.repeat(M.ROOM_TEXT_MAX - 12)} ${key}`, by: ADA, at: 5 } }, by('lead')).value
  return { pass: !JSON.stringify([r, room, padded]).includes('ghp_') && room.handovers[0].events.length === 4, text: r[0].memory }
})
check('record.1 only an agent working in the room, with free hands, is given a piece in the plan', () => {
  const [room] = rooms(), busy = M.recordHandover(room, 'w1', E.give(ADA, 9)).value
  return { pass: !M.recordHandover(room, 'w1', E.give(DEE, 9)).ok && !M.recordHandover(room, 'nope', E.give(ADA, 9)).ok && !M.recordHandover(busy, 'w2', E.give(ADA, 10)).ok && M.recordHandover(busy, 'w2', E.give(BO, 10)).ok && room.handovers.length === 0 }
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
  const go = (r, who) => M.recordHandover(r, 'w2', E.give(ADA, 9, who))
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
  // The return is written in the other room's list, so only its time says which came first.
  const a = M.undoMove(r, s.id, { at: 99, by: 'you' }), b = M.undoMove(M.makeMove(home, ACTS[5], by('you')).value, l.id, { at: 99, by: 'you' })
  return { pass: !a.ok && a.reason.includes('changed since') && !b.ok && b.reason.includes('changed since'), a, b }
})
check('move.undo.5 an agent let go and hired elsewhere since is not put in two homes by an undo', () => {
  const s = by('you'), r = M.makeMove(M.makeMove(rooms(), ACTS[4], s).value, { kind: 'hire', roomId: 'pay', agentId: ADA }, by('you')).value
  const back = M.undoMove(r, s.id, { at: 99, by: 'you' })
  return { pass: !back.ok && back.reason.includes('already works in'), back }
})
check('record.2 the record keeps which panel each agent was in, so a teammate and its bare panel are one', () => {
  const [w] = rooms(), a = M.recordHandover(w, 'w1', E.give(ADA, 9)).value, b = M.recordHandover(a, 'w1', E.built(ADA, 1, 10)).value
  // Ada's teammate is taken off the panel, and the panel is hired bare.
  const bare = { ...b, team: [...b.team.filter((s) => s.agentId !== ADA), { agentId: 'p:c1', panelId: 'c1' }] }
  const r = M.recordHandover(bare, 'w1', E.give('p:c1', 11))
  return { pass: b.handovers[0].events[0].panelId === 'c1' && !r.ok && r.reason.includes('another name'), r }
})
check('record.3 a merge by a rule is refused when the room never had that rule, and kept when you have changed it since', () => {
  const r = M.makeMove(M.makeMove(rooms(), ACTS[9], by('you')).value, { kind: 'rule', roomId: 'web', rule: 'ask' }, by('you')).value
  const at = (room, rule) => M.recordHandover({ ...room, handovers: [{ itemId: 'w1', events: TO_DECIDE }] }, 'w1', E.rule(1, 9, rule, 'low'))
  return { pass: at(r[0], 'go').ok && !at(r[0], 'ask-risky').ok && !at(rooms()[0], 'go').ok, r: at(rooms()[0], 'go') }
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
  const a = M.recordHandover(off, 'w1', E.give(ADA, 9)).value
  const b = M.recordHandover(M.recordHandover(w, 'w1', E.give(ADA, 9)).value, 'w1', { ...E.changed(1, 10), by: 'you' })
  const c = b.ok && M.recordHandover(b.value, 'w1', E.changed(2, 11, ADA)), d = c && c.ok && M.recordHandover(c.value, 'w1', E.mine(2, 12))
  return { pass: !('panelId' in off.team[0]) && !('panelId' in a.handovers[0].events[0]) && c.ok && !('panelId' in c.value.handovers[0].events[2]) && d.ok && M.recordHandover(a, 'w1', E.give(ADA, 10)).ok, c, d }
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
  return [{ ...r[0], handovers: [{ itemId: 'w1', events: [...TO_DECIDE, E.back('you', 8), { ...E.give(CY, 8), panelId: 'c3' }, E.read(CY, 1, 9), E.rule(1, 10, 'go', 'low')] }, { itemId: 'w2', events: [...breaking, E.found(BO, 1, 5)] }] }, r[1]]
}
const parse = (raw) => { const warnings = []; return { rooms: M.parseRooms(raw, warnings), warnings } }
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
    !M.recordHandover(w, 'w1', E.give(ADA, 9, 'you')).ok && M.recordHandover(seen, 'w1', E.give(ADA, 9, 'you')).ok && !('reviewed' in seen) && 'reason' in M.importRoom({}, { id: 'n', at: 1 }), room }
})
check('import.2 any stored mark at all reads as not looked at', () => ({ pass: [true, false, null, 'yes'].every((v) => edit((r) => { r.reviewed = v }).rooms[0].reviewed === false) && !('reviewed' in full()[0]) }))
check('saved.bad.3 two rooms with one id, too many rooms, and lists that are too long keep the first and say so', () => {
  const twin = edit((r, all) => { all[1].id = 'web' }), many = parse(Array.from({ length: M.ROOMS_MAX + 2 }, (_, i) => base({ id: `r${i}` })))
  const long = parse([base({ plan: works(M.ROOM_PLAN_MAX + 3) })])
  return { pass: twin.rooms.length === 1 && twin.warnings.some((w) => w.includes('has that id')) && many.rooms.length === M.ROOMS_MAX && many.warnings.length === 2 && long.rooms[0].plan.length === M.ROOM_PLAN_MAX && long.warnings.length === 3, w: twin.warnings }
})
check('saved.forged.2 a stored move that changes what its kind cannot, or that a lead could not make, is dropped', () => {
  const rule = { roomId: 'web', part: 'rule', before: 'go', after: 'ask' }, m = (o) => ({ id: 'z', kind: 'rule', by: 'you', at: 1, changes: [rule], ...o })
  const kept = (x) => edit((r) => { r.moves.push(x) }).rooms[0].moves.some((y) => y.id === 'z')
  const order = (before, after) => m({ kind: 'reorder', changes: [{ roomId: 'web', part: 'order', before, after }] })
  const bad = [m({ kind: 'lend', by: 'lead' }), m({ by: 'lead' }), m({ kind: 'dance' }), m({ changes: [{ ...rule, before: 'yolo' }] }), order(['a', 'b'], ['a', 'c']), order(['a'], ['a', 'b']), order(['a', 'b'], ['a']), order(['a', 'a'], ['a', 'a']),
    m({ kind: 'hire', changes: [{ roomId: 'web', part: 'team', key: ADA, after: { at: -1, value: { agentId: ADA } } }] }), m({ kind: 'hire', changes: [{ roomId: 'web', part: 'team', key: ADA }] }), m({ at: null })]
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
    const r = M.makeMove(rooms(), { kind: 'remember', roomId: 'web', note: { id: 'k', text: `${'x '.repeat((M.ROOM_TEXT_MAX - pad) / 2 | 0)}ghp_${'a'.repeat(36)} end`, by: 'you', at: 1 } }, by('you')).value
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
    if (bad.at(-1)?.[1] !== p.join('.') && x.warnings.length === 0 && !eq(x.rooms, r) && !quiet.test(`.${p.join('.')}`)) bad.push(['silent', p.join('.'), String(v)])
  }
  return { pass: parse(JSON.parse(text)).warnings.length === 0 && paths.length > 300 && bad.length === 0, n: paths.length, bad: bad.slice(0, 40), count: bad.length, w: parse(JSON.parse(text)).warnings }
})
check('saved.rename.1 panels given new ids keep the same agents in every seat, event and move', () => {
  const r = M.renamePanels(full(), new Map([['c3', 'c30'], ['c1', 'c10'], ['c5', 'c50']])), x = parse(JSON.parse(JSON.stringify(r)))
  const text = JSON.stringify(r)
  return { pass: x.warnings.length === 0 && eq(x.rooms, r) && !text.includes('"p:c3"') && text.includes('"p:c30"') && !/"c[135]"/.test(text) && r[0].moves.flatMap((m) => m.changes).some((c) => c.part === 'team' && c.after?.prev === 'p:c30') && M.handoverState(r[0].handovers[0]).readers[0] === 'p:c30', w: x.warnings }
})

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length === 0 ? 0 : 1)
