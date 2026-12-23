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

const check = (id, test) => {
  try { const r = test(); ok(id, r === true || r.pass === true, r === true ? '' : JSON.stringify(r)?.slice(0, 1500)) } catch (error) { ok(id, false, error.stack) }
}
const eq = require('node:util').isDeepStrictEqual
const rnd = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const pick = (r, xs) => xs[Math.floor(r() * xs.length)]

const change = (n) => ({ base: 'abc123', content: n.toString(16).padStart(32, '0') })
const EMPTY = { base: 'abc123', content: require('node:crypto').createHash('sha256').update('').digest('hex').slice(0, 32) }
const run = (n, at, exitCode = 0, command = 'npm test') => ({ key: `ledger:p:${at}`, command, exitCode, at, tested: change(n) })
const merged = { into: 'main', sha: 'f00d', at: 90 }
const [ADA, BO, CY, DEE] = ['t:ada', 't:bo', 'p:c3', 't:dee']

const E = {
  give: (agent, at, by = 'lead') => ({ kind: 'assigned', agent, at, by }),
  built: (agent, n, at) => ({ kind: 'built', agent, at, change: change(n) }),
  fixed: (agent, n, at) => ({ kind: 'fixed', agent, at, change: change(n) }),
  found: (agent, n, at) => ({ kind: 'found', agent, at, change: change(n), finding: 'Two clicks run it twice' }),
  held: (agent, n, at, checks = [run(n, at)]) => ({ kind: 'held', agent, at, change: change(n), checks }),
  read: (agent, n, at, clean = true) => ({ kind: 'read', agent, at, change: change(n), clean, said: 'Reads well' }),
  changed: (n, at, agent) => ({ kind: 'changed', at, change: change(n), ...(agent ? { agent } : {}) }),
  mine: (n, at) => ({ kind: 'accepted', by: 'you', at, change: change(n), merged }),
  rule: (n, at, rule, risk) => ({ kind: 'accepted', by: 'rule', rule, risk, at, change: change(n), merged })
}
/** Every event, or the first refusal. */
const walk = (events, h = { workId: 'w', events: [] }) => {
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
    [E.fixed(ADA, 2, 5), 'breaking'], [E.give(BO, 6), 'breaking'], [E.held(BO, 2, 7), 'reading'], [E.give(CY, 8), 'reading'],
    [E.read(CY, 2, 9), 'deciding'], [E.mine(2, 10), 'accepted']]
  let h = { workId: 'w', events: [] }
  for (const [e, stage] of steps) { const r = M.applyEvent(h, e); if (!r.ok || M.handoverState(r.value).stage !== stage) return { pass: false, e, r }; h = r.value }
  const s = M.handoverState(h)
  return { pass: s.accepted.by === 'you' && s.accepted.skipped.length === 0 && s.agent === undefined, s }
})
check('handover.path.2 what a breaker found goes back to the builder, with the finding on it', () => {
  const { s } = walk([...TO_BREAK, E.give(BO, 3), E.found(BO, 1, 4)])
  return { pass: s.stage === 'fixing' && s.agent === ADA && s.finding === 'Two clicks run it twice', s }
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
  const a = refuses(back, E.give(CY, 8), 'read this'), b = refuses([...back, E.fixed(ADA, 2, 8)], E.give(CY, 9), 'read this')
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
  const b = refuses([...breaking, E.found(BO, 1, 5)], E.fixed(ADA, 1, 6), 'same change')
  return { pass: a === true && b === true, a, b }
})
check('handover.evidence.2 "it holds" needs a check that passed, on this change, since the breaker took it', () => {
  const t = [
    refuses(breaking, E.held(BO, 1, 5, []), 'Nothing was run'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 3)]), 'before the breaker'),
    refuses(breaking, E.held(BO, 1, 5, [run(2, 5)]), 'different change'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 5, 1)]), 'failed'),
    refuses(breaking, E.held(BO, 1, 6, [run(1, 5, 0), run(1, 6, 1)]), 'failed'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 5), run(1, 5, 1, 'npm run lint')]), 'failed'),
    refuses(breaking, E.held(BO, 1, 5, [run(1, 5, 0, ' ')]))
  ]
  return { pass: t.every((x) => x === true) && walk([...breaking, E.held(BO, 1, 6, [run(1, 5, 1), run(1, 6, 0)])]).s?.stage === 'reading', t }
})
check('handover.evidence.3 a finding, a read, a sent-back and a drop each need words', () => {
  const t = [
    refuses(breaking, { ...E.found(BO, 1, 5), finding: '  ' }), refuses([...TO_READ, E.give(CY, 6)], { ...E.read(CY, 1, 7), said: '' }),
    refuses(TO_DECIDE, { kind: 'sent-back', by: 'you', at: 8, words: ' ' }), refuses(TO_BREAK, { kind: 'dropped', by: 'lead', at: 8, why: '' })]
  return { pass: t.every((x) => x === true), t }
})
check('handover.evidence.4 accepted needs the merge, and of the change that was read', () => {
  const t = [refuses(TO_DECIDE, { ...E.mine(1, 8), merged: { ...merged, sha: '' } }, 'not been merged'), refuses(TO_DECIDE, E.mine(2, 8), 'changed after')]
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
  return { pass: a.agent === BO && a.since === 6 && b === true, a, b }
})
check('handover.stale.3 whoever changed it is a builder now: the breaker that edited it can no longer break or read it', () => {
  const s = [...breaking, E.changed(2, 6, BO)]
  const a = walk(s).s, b = refuses(s, E.give(BO, 7), 'built this')
  return { pass: a.agent === undefined && a.builders.includes(BO) && !a.breakers.includes(BO) && b === true, a, b }
})
check('handover.stale.4 an unchanged change is not a change, and an unhanded one cannot go stale', () =>
  refuses(TO_DECIDE, E.changed(1, 8), 'same change') === true && refuses([E.give(ADA, 1)], E.changed(1, 8), 'Nothing has been handed') === true)

check('handover.rounds.1 the third time it comes back broken it waits for you, and the lead cannot restart it', () => {
  const s = [...TO_BREAK]
  let at = 3
  for (let n = 1; n <= 3; n += 1) { s.push(E.give(BO, at++), E.found(BO, n, at++)); if (n < 3) s.push(E.fixed(ADA, n + 1, at++)) }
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
  return { pass: r.s?.stage === 'reading' && r.s.agent === CY && r.h.events.length === TO_DECIDE.length + 1, r }
})
check('handover.undo.2 a merge and a change to the work cannot be taken back, and the lead cannot take back a finding', () => {
  const back = (by) => ({ kind: 'undone', by, at: 20 })
  const t = [
    refuses([...TO_DECIDE, E.mine(1, 8)], back('you'), 'merged'), refuses([...TO_DECIDE, E.changed(2, 8)], back('you'), 'did change'),
    refuses([...breaking, E.found(BO, 1, 5)], back('lead'), 'Only you'), refuses([], back('you'), 'Nothing has happened')]
  return { pass: t.every((x) => x === true) && walk([...breaking, back('lead')]).s?.agent === undefined, t }
})
check('handover.time.1 nothing is recorded as happening before the step it answers', () => refuses(TO_BREAK, E.give(BO, 1), 'before the step') === true)
check('handover.full.1 a record that is full still takes a merge and a drop', () => {
  const h = { workId: 'w', events: [...TO_BREAK, ...Array.from({ length: M.HANDOVER_EVENTS_MAX }, (_, i) => E.give(BO, 3 + i))] }
  const at = 999
  return { pass: !M.applyEvent(h, E.give(CY, at)).ok && M.applyEvent(h, E.mine(1, at)).ok && M.applyEvent(h, { kind: 'dropped', by: 'you', why: 'no', at }).ok }
})
check('handover.walk.1 4,000 random walks: nobody checks their own work, and no stage is reached without its evidence', () => {
  const agents = [ADA, BO, CY, DEE]
  let accepted = 0, steps = 0
  for (let seed = 1; seed <= 4000; seed += 1) {
    const r = rnd(seed)
    let h = { workId: 'w', events: [] }
    for (let at = 1; at < 40; at += 1) {
      const a = pick(r, agents), n = 1 + Math.floor(r() * 3), s0 = M.handoverState(h)
      const who = r() < 0.7 && s0.agent ? s0.agent : a, m = r() < 0.8 && s0.change ? parseInt(s0.change.content, 16) : n
      const e = pick(r, [
        E.give(a, at, r() < 0.5 ? 'lead' : 'you'), E.give(a, at), E.built(who, n, at), E.fixed(who, n, at), E.found(who, m, at), E.held(who, m, at, [run(m, r() < 0.8 ? at : at - 5, r() < 0.8 ? 0 : 1)]), E.held(who, m, at),
        E.read(who, m, at, r() < 0.7), E.read(who, m, at), E.changed(n, at, r() < 0.5 ? a : undefined), E.mine(m, at), E.rule(m, at, pick(r, M.ROOM_RULES), pick(r, ['low', 'medium', 'high', 'unknown'])),
        { kind: 'sent-back', by: 'you', words: 'no', at }, { kind: 'undone', by: pick(r, ['lead', 'you']), at }])
      const next = M.applyEvent(h, e)
      if (!next.ok) { if (typeof next.reason !== 'string' || next.reason === '') return { pass: false, seed, e }; continue }
      h = next.value; steps += 1
      const s = M.handoverState(h), live = M.standingEvents(h.events)
      const both = s.builders.filter((x) => s.breakers.includes(x) || s.readers.includes(x)).concat(s.breakers.filter((x) => s.readers.includes(x)))
      if (both.length > 0) return { pass: false, seed, both, events: h.events }
      // Judged from the raw events, not from the machine's own state.
      const lastWork = live.map((x) => ['built', 'fixed', 'changed'].includes(x.kind)).lastIndexOf(true)
      const after = live.slice(lastWork + 1), made = live[lastWork]
      const byRule = s.accepted?.by === 'rule'
      if (['reading', 'deciding'].includes(s.stage) || byRule) {
        const held = after.find((x) => x.kind === 'held')
        if (!held || held.agent === made.agent || !held.checks.every((c) => c.exitCode === 0 && eq(c.tested, made.change))) return { pass: false, seed, why: 'held', events: h.events }
        if (s.stage === 'deciding' || byRule) {
          const read = after.find((x) => x.kind === 'read')
          if (!read || !read.clean || read.agent === held.agent || read.agent === made.agent || !eq(read.change, made.change)) return { pass: false, seed, why: 'read', events: h.events }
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

const base = (over = {}) => ({ ...M.newRoom({ id: 'web', name: 'Web app', goal: 'Members can take their recipes with them', at: 1 }), ...over })
const works = (n, p = 'w') => Array.from({ length: n }, (_, i) => ({ id: `${p}${i + 1}`, itemId: `item-${i + 1}` }))
const facts = (over = {}) => ({ requests: [], requestsOf: () => [ls], ...over })
const two = [{ workId: 'w1', events: TO_DECIDE }, { workId: 'w2', events: TO_DECIDE }]
check('pause.1 one waiting item goes on, two pause the room, and answering one starts it again', () => {
  const one = base({ plan: works(3), handovers: two.slice(0, 1) }), both = base({ plan: works(3), handovers: two })
  const a = M.waitingFor(one, facts()), b = M.waitingFor(both, facts())
  const answered = base({ plan: works(3), handovers: [two[0], { workId: 'w2', events: [...TO_DECIDE, E.mine(1, 9)] }] })
  return { pass: a.length === 1 && !M.roomPaused(a) && M.startProblem(one, a) === null && b.length === 2 && M.roomPaused(b) && M.startProblem(both, b) !== null && !M.roomPaused(M.waitingFor(answered, facts())), a, b }
})
check('pause.2 work the rule will accept is not waiting for you; a request, a question and stuck work are', () => {
  const room = base({ rule: 'ask-risky', plan: works(3), handovers: two })
  const w = M.waitingFor(room, facts({ requestsOf: (id) => (id === 'w1' ? [ls] : [rm]), requests: [{ id: 'r1', agentId: ADA, ...ls }, { id: 'r2', agentId: ADA, ...rm }], questions: [{ id: 'q1', agentId: BO }] }))
  return { pass: eq(w.map((x) => x.kind), ['decide', 'request', 'question']) && w[0].workId === 'w2' && w[1].requestId === 'r2', w }
})
check('pause.3 a paused room gives the lead no new work, still moves what is under way, and never stops you', () => {
  const room = base({ team: [ADA, BO, CY, DEE].map((agentId) => ({ agentId })), plan: works(4), handovers: [...two, { workId: 'w3', events: TO_BREAK }] })
  const w = M.waitingFor(room, facts())
  const lead = M.recordHandover(room, 'w4', E.give(ADA, 9), w), under = M.recordHandover(room, 'w3', E.give(BO, 9), w), you = M.recordHandover(room, 'w4', E.give(ADA, 9, 'you'), w)
  return { pass: !lead.ok && lead.reason.includes('2 things') && under.ok && you.ok, lead, under: under.ok, you: you.ok }
})
check('ruleaccepts.1 asked before the merge, it answers with the change to merge and what it saw', () => {
  const at = (rule, events, req) => M.ruleAccepts(base({ rule, plan: works(1), handovers: [{ workId: 'w1', events }] }), 'w1', req)
  const yes = at('ask-risky', TO_DECIDE, [ls])
  return { pass: yes.ok && eq(yes.value.change, change(1)) && yes.value.risk === 'medium' && !at('ask', TO_DECIDE, [ls]).ok && !at('go', TO_READ, [ls]).ok && !at('ask-risky', TO_DECIDE, [rm]).ok && !M.ruleAccepts({ ...base({ rule: 'go', plan: works(1), handovers: two }), reviewed: false }, 'w1', [ls]).ok, yes }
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
  { kind: 'plan', roomId: 'web', work: works(2, 'n'), at: 1 }, { kind: 'unplan', roomId: 'web', workId: 'w2' }, { kind: 'reorder', roomId: 'web', order: ['w3', 'w1', 'w4', 'w2'] },
  { kind: 'hire', roomId: 'web', agentId: 't:eve', panelId: 'c5' }, { kind: 'release', roomId: 'web', agentId: ADA }, { kind: 'lend', roomId: 'web', agentId: BO, to: 'pay' },
  { kind: 'remember', roomId: 'web', note: { id: 'k', text: 'Money code waits', by: 'lead', at: 5 } }, { kind: 'goal', roomId: 'web', goal: 'Another goal' }, { kind: 'rename', roomId: 'web', name: 'Site' }, { kind: 'rule', roomId: 'web', rule: 'go' }]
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
  const t = [M.makeMove(r, { kind: 'lend', roomId: 'web', agentId: 't:eve', to: 'pay' }, by('lead')), M.makeMove(r, { kind: 'release', roomId: 'web', agentId: 't:eve' }, by('lead')), M.undoMove(r, s.id, { at: 99, by: 'you' }), M.makeMove(r, { kind: 'unplan', roomId: 'web', workId: 'w1' }, by('you')), M.undoMove(started, p.id, { at: 99, by: 'you' })]
  return { pass: t.every((x) => !x.ok), t: t.map((x) => x.reason) }
})
check('move.undo.2 an old move comes back out around what came later, and refuses when what it touched has changed', () => {
  const s = by('lead'), a = M.makeMove(rooms(), ACTS[2], s).value
  const later = M.makeMove(a, { kind: 'plan', roomId: 'web', work: [{ id: 'z', itemId: 'z' }], at: 2 }, by('lead')).value
  const back = M.undoMove(later, s.id, { at: 99, by: 'you' })
  const again = M.makeMove(a, { kind: 'reorder', roomId: 'web', order: ['w1', 'w3', 'w4', 'w2'] }, by('you')).value
  const no = M.undoMove(again, s.id, { at: 99, by: 'you' })
  return { pass: back.ok && eq(back.value[0].plan.map((w) => w.id), ['w1', 'w2', 'z', 'w3', 'w4']) && !no.ok && no.reason.includes('changed since'), back: back.value?.[0].plan, no }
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
  for (const e of [E.give(ADA, 60), E.built(ADA, 1, 61), E.give(BO, 62), { ...E.found(BO, 1, 63), finding: `prints ${key}`, check: run(1, 63, 1, `curl ${key}`) }]) room = M.recordHandover(room, 'w1', e).value
  const padded = M.makeMove(rooms(), { kind: 'remember', roomId: 'web', note: { id: 'k', text: `${'x'.repeat(M.ROOM_TEXT_MAX - 12)} ${key}`, by: ADA, at: 5 } }, by('lead')).value
  return { pass: !JSON.stringify([r, room, padded]).includes('ghp_') && room.handovers[0].events.length === 4, text: r[0].memory }
})
check('record.1 only an agent working in the room, with free hands, is given a piece in the plan', () => {
  const [room] = rooms(), busy = M.recordHandover(room, 'w1', E.give(ADA, 9)).value
  return { pass: !M.recordHandover(room, 'w1', E.give(DEE, 9)).ok && !M.recordHandover(room, 'nope', E.give(ADA, 9)).ok && !M.recordHandover(busy, 'w2', E.give(ADA, 10)).ok && M.recordHandover(busy, 'w2', E.give(BO, 10)).ok && room.handovers.length === 0 }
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
        { kind: 'plan', work: [{ id: `s${seed}-${i}`, itemId: 'i' }], at: Math.floor(r() * 4) }, { kind: 'unplan', workId: pick(r, room.plan)?.id ?? 'none' }, { kind: 'reorder', order: room.plan.map((w) => w.id).sort(() => r() - 0.5) },
        { kind: 'remember', note: { id: `k${i}`, text: 'a fact', by: 'lead', at: 1 } }, { kind: 'forget', noteId: pick(r, room.memory)?.id ?? 'none' }, { kind: 'rule', rule: pick(r, M.ROOM_RULES) }])
      const s = by('you'), next = M.makeMove(now, { ...a, roomId: room.id }, s)
      if (!next.ok) continue
      if (M.placementProblem(next.value) !== null) return { pass: false, seed, a }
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
  for (const i of [0, 2, 3, 5, 6, 7, 9]) r = M.makeMove(r, i === 2 ? { ...ACTS[2], order: ['n1', 'w3', 'w1', 'w4', 'w2', 'n2'] } : ACTS[i], by('you')).value
  r = M.undoMove(r, r[0].moves[2].id, { at: 99, by: 'you' }).value
  return [{ ...r[0], handovers: [{ workId: 'w1', events: [...TO_DECIDE, { kind: 'undone', by: 'you', at: 8 }, E.read(CY, 1, 9), E.rule(1, 10, 'go', 'low')] }, { workId: 'w2', events: [...breaking, E.found(BO, 1, 5)] }] }, r[1]]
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
  const x = edit((r) => { r.team.push({ agentId: 'nobody' }); r.memory.push({ id: 'q' }); r.moves[0].changes.push({ part: 'soul' }); r.plan.push({ id: 'w1', itemId: 'again' }) })
  return { pass: x.warnings.length === 4 && x.rooms.length === 2 && x.rooms[0].plan.length === full()[0].plan.length && x.rooms[0].moves.length === full()[0].moves.length - 1, x: x.warnings }
})
check('saved.forged.1 a file cannot claim a stage it has no evidence for', () => {
  const bad = [
    (h) => { h.events = [E.give(ADA, 1), E.mine(1, 2)] }, (h) => { h.events = TO_DECIDE.filter((e) => e.kind !== 'held') }, (h) => { h.events[3].checks[0].exitCode = 1 },
    (h) => { h.events[3].agent = ADA }, (h) => { delete h.events[1].change }, (h) => { h.events.reverse() }].map((f) => edit((r) => f(r.handovers[0]))).filter((x) => x.rooms[0].handovers.some((h) => h.workId === 'w1') || x.warnings.length !== 1)
  return { pass: bad.length === 0, bad: bad.map((b) => b.warnings) }
})
check('saved.rule.1 a rule that cannot be read is Ask me, and says so', () => { const x = edit((r) => { r.rule = 'Go ahead' }); return { pass: x.rooms[0].rule === 'ask' && x.warnings.length === 1, x: x.warnings } })
check('saved.loan.1 a loan whose other half is gone comes home, and nobody is lost or in two places', () => {
  const a = edit((_r, all) => { all.pop() }), b = edit((r) => { r.team = r.team.filter((s) => s.agentId !== BO) }), c = edit((_r, all) => { all[1].team.push({ agentId: ADA }) })
  const t = [a, b, c].map((x) => [M.placementProblem(x.rooms), x.warnings.length])
  return { pass: t.every(([p, n]) => p === null && n > 0) && a.rooms[0].team.some((s) => s.agentId === BO && s.lentTo === undefined) && !c.rooms[1].team.some((s) => s.agentId === ADA), t }
})
check('saved.scrub.1 a key typed into the file is scrubbed on the way in', () => { const x = edit((r) => { r.memory[0].text = `AKIA${'A'.repeat(16)}` }); return { pass: !JSON.stringify(x.rooms).includes('AKIA') } })
check('import.1 a room from somebody else brings its goal and memory, asks, and starts nothing until you look', () => {
  const f = { ...full()[0], reviewed: true }, { room } = M.importRoom(JSON.parse(JSON.stringify(f)), { id: 'new', at: 7 })
  const w = { ...room, team: [{ agentId: ADA }], plan: works(1) }
  const seen = M.reviewRoom(w)
  return { pass: room.reviewed === false && room.rule === 'ask' && room.goal === f.goal && room.memory.length === 1 && [room.team, room.plan, room.handovers, room.moves].every((x) => x.length === 0) &&
    !M.recordHandover(w, 'w1', E.give(ADA, 9, 'you')).ok && M.recordHandover(seen, 'w1', E.give(ADA, 9, 'you')).ok && !('reviewed' in seen) && 'reason' in M.importRoom({}, { id: 'n', at: 1 }), room }
})
check('import.2 any stored mark at all reads as not looked at', () => ({ pass: [true, false, null, 'yes'].every((v) => edit((r) => { r.reviewed = v }).rooms[0].reviewed === false) && !('reviewed' in full()[0]) }))
check('saved.rename.1 panels given new ids keep the same agents in every seat, event and move', () => {
  const r = M.renamePanels(full(), new Map([['c3', 'c30'], ['c1', 'c10'], ['c5', 'c50']])), x = parse(JSON.parse(JSON.stringify(r)))
  const text = JSON.stringify(r)
  return { pass: x.warnings.length === 0 && eq(x.rooms, r) && !text.includes('"p:c3"') && text.includes('"p:c30"') && !/"c[135]"/.test(text) && M.handoverState(r[0].handovers[0]).readers[0] === 'p:c30', w: x.warnings }
})

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length === 0 ? 0 : 1)
