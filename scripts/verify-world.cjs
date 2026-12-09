/* The world-event contract (shared/world-events.ts), the renderer store that
   folds it (renderer/world/agent-world-store.ts) and the SIMULATE_AGENTS
   script (main/world-sim.ts).
   Run with: npm run verify:world

   Plain node. The simulator runs on a fake clock, so a whole loop of every
   agent's script costs no wall time. The store is driven through
   ingestAgentEvents and connectAgentWorld exactly as main.tsx drives it; its
   React hooks are useSyncExternalStore over the same reads, so they are not
   rendered here.

   M413 adds the canvas<->world move (world-transition.ts, pure: one clock, the
   easing, the stagger, the dolly, the card tilt), the toggle store, who gets a
   robot (live statuses only), and the pins for the stage's mount discipline.

   M412 adds the 3D scene's decisions (renderer/world/world-scene.ts, pure) and
   pins its doors: three/fiber/drei stay in the lazily-loaded file set, and the
   pins for the traps that fail with no error (the glTF decoders the CSP
   refuses, drei Html's re-targeting, an additive bone pose that compounds).

   M430 adds the room's ONE quality tier (renderer/world/world-quality.ts,
   pure: the plan per tier, the down-only step rule, bloom = person AND tier)
   and the WebGL probe that gates the lazy load (`world.quality.*`). What
   none of it can see is a frame rate: the tiers' costs are argued in
   docs/build-log/m430-world-quality.md and owed to a live run.

   What this cannot see: the IPC hop itself (main's readyContents send and the
   preload's subscribe) — `SIMULATE_AGENTS=true npm run dev` is where that was
   watched by hand. */
'use strict'
const { orchViewSource } = require('./lib/orch-view-src.cjs')
const { buildSync } = require('esbuild')
const { mkdirSync, readFileSync, readdirSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const THREE_DOOR_RE = /from '(?:three|@react-three\/fiber|@react-three\/drei)(?:\/[^']*)?'/

const root = join(__dirname, '..')
mkdirSync(join(root, 'out/verify'), { recursive: true })
buildSync({
  stdin: {
    contents: [
      "module.exports = {",
      "  contract: require('./src/shared/world-events.ts'),",
      "  sim: require('./src/main/world-sim.ts'),",
      "  store: require('./src/renderer/world/agent-world-store.ts'),",
      "  scene: require('./src/renderer/world/world-scene.ts'),",
      "  set: require('./src/renderer/world/world-set.ts'),",
      "  palette: require('./src/renderer/world/world-palette.ts'),",
      "  trans: require('./src/renderer/world/world-transition.ts'),",
      "  toggle: require('./src/renderer/world/world-toggle.ts'),",
      "  presence: require('./src/shared/presence.ts'),",
      "  feed: require('./src/shared/world-feed.ts'),",
      "  perf: require('./src/renderer/world/world-perf.ts'),",
      "  bloom: require('./src/renderer/world/world-bloom.ts'),",
      "  wiring: require('./src/main/world-feed-link.ts'),",
      "  ipc: require('./src/shared/ipc-contract.ts'),",
      "  panelState: require('./src/renderer/panels/panel-state.ts'),",
      "  activity: require('./src/renderer/world/world-activity.ts'),",
      "  ctx: require('./src/renderer/world/world-context-store.ts'),",
      "  sel: require('./src/renderer/world/world-select.ts'),",
      "  struct: require('./src/renderer/world/world-structure.ts'),",
      "  replay: require('./src/renderer/world/world-replay.ts'),",
      "  away: require('./src/renderer/world/world-away.ts'),",
      "  facts: require('./src/renderer/world/world-facts.ts'),",
      "  session: require('./src/shared/agent-session.ts'),",
      "  quality: require('./src/renderer/world/world-quality.ts'),",
      "  probe: require('./src/renderer/webgl-probe.ts'),",
      "  statePalette: require('./src/shared/state-palette.ts'),",
      "  declutter: require('./src/renderer/world/world-declutter.ts')",
      "}"
    ].join('\n'),
    resolveDir: root, loader: 'js'
  },
  outfile: join(root, 'out/verify/world.cjs'),
  bundle: true, platform: 'node', format: 'cjs', logLevel: 'error', external: ['react', 'electron'],
  alias: { '@shared': join(root, 'src/shared'), '@renderer': join(root, 'src/renderer') }
})
const { contract: C, sim: S, store: W, scene: Z, set: SET, palette: PAL, trans: T, toggle: G, presence: P, feed: F, perf: PF, bloom: BL, wiring: WW, ipc: IPCC, panelState: PS, activity: AC, ctx: CTX, sel: SEL, struct: ST, replay: RP, away: AW, facts: FX, session: AS, quality: Q, probe: PROBE, statePalette: SP, declutter: DC } = require('../out/verify/world.cjs')

const ev = (agentId, seq, type, payload, extra = {}) => ({ agentId, seq, ts: 1000 + seq, type, payload, ...extra })

// ── the reducer ─────────────────────────────────────────────────────────────
{
  let a = C.emptyAgent('a')
  for (let i = 0; i < C.AGENT_EVENT_RING + 7; i++) a = C.applyAgentEvent(a, ev('a', i, 'thought', { text: `t${i}` }))
  ok('world.ring.1 an agent keeps exactly its last AGENT_EVENT_RING events, oldest first',
    a.events.length === C.AGENT_EVENT_RING && a.events[0].seq === 7 && a.events.at(-1).seq === C.AGENT_EVENT_RING + 6,
    `len=${a.events.length} first=${a.events[0].seq} last=${a.events.at(-1).seq}`)

  const same = C.applyAgentEvent(a, ev('a', 3, 'status', 'error'))
  ok('world.seq.1 an event at or below the last seq is refused by IDENTITY — no status moves backwards',
    same === a && a.status === 'idle')

  let b = C.applyAgentEvent(C.emptyAgent('b'), ev('b', 0, 'status', 'waiting_approval', { name: 'Coder' }))
  b = C.applyAgentEvent(b, ev('b', 1, 'tool_result', { tool: 'Edit', summary: 'x', status: 'done' }))
  b = C.applyAgentEvent(b, ev('b', 2, 'thought', { text: 'y' }))
  ok('world.status.1 only status and error move the status — a late tool_result leaves waiting_approval alone',
    b.status === 'waiting_approval' && b.name === 'Coder', `status=${b.status} name=${b.name}`)
  b = C.applyAgentEvent(b, ev('b', 3, 'error', { message: 'boom' }))
  ok('world.status.2 an error event puts the agent in error', b.status === 'error')

  const valid = [ev('a', 0, 'status', 'working'), ev('a', 1, 'message', { text: 'hi' })]
  const invalid = [null, 'x', ev('', 0, 'status', 'working'), ev('a', NaN, 'thought', {}),
    ev('a', 0, 'status', 'sleeping'), ev('a', 0, 'status', { status: 'working' }), ev('a', 0, 'nope', {}), ev('a', 0, 'thought', null)]
  ok('world.guard.1 isAgentEvent takes the contract and refuses each malformed envelope',
    valid.every(C.isAgentEvent) && invalid.every((e) => !C.isAgentEvent(e)),
    `refused-valid=${valid.filter((e) => !C.isAgentEvent(e)).length} accepted-invalid=${invalid.filter(C.isAgentEvent).length}`)
}

// ── the store ───────────────────────────────────────────────────────────────
{
  let pushed = null
  let subscribes = 0
  let connectionPush = null
  let statusAnswer = { state: 'live' }
  const bridge = {
    world: {
      onEvents: (l) => { subscribes++; pushed = l; return () => { pushed = null } },
      onConnection: (l) => { connectionPush = l; return () => { connectionPush = null } },
      status: async () => statusAnswer,
      retry: async () => ({ state: 'live' })
    }
  }
  W.connectAgentWorld(bridge)
  W.connectAgentWorld(bridge)
  ok('world.store.1 connectAgentWorld subscribes once however often it is called', subscribes === 1)

  let world = 0
  W.subscribeAgentWorld(() => world++)
  pushed([ev('x', 0, 'status', 'thinking', { name: 'X' }), ev('x', 1, 'thought', { text: 'a' }), { junk: true }, ev('y', 0, 'status', 'idle')])
  const ids1 = W.getAgentIds()
  ok('world.store.2 one batch is one world notify; both agents land and the junk row is dropped',
    world === 1 && ids1.join() === 'x,y' && W.getAgent('x').events.length === 2 && W.getAgent('x').status === 'thinking',
    `notifies=${world} ids=${ids1.join()}`)

  const before = W.getAgent('x')
  pushed([ev('x', 1, 'status', 'error')])
  ok('world.store.3 a replayed batch changes nothing and notifies nobody', world === 1 && W.getAgent('x') === before)

  pushed([ev('x', 2, 'status', 'working')])
  ok('world.store.4 the roster array is the same object until a NEW agent appears (a stable hook snapshot)',
    W.getAgentIds() === ids1 && W.getAgent('x') !== before && W.getAgent('x').status === 'working')
}

// ── the simulator ───────────────────────────────────────────────────────────
{
  // A fake clock: a sorted queue of timers, advanced by hand.
  let now = 0
  let timers = []
  let nextId = 1
  const out = []
  const sim = S.startWorldSimulation({
    emit: (events) => out.push(...events),
    now: () => now,
    setTimeout: (fn, ms) => { const id = nextId++; timers.push({ id, at: now + ms, fn }); return id },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id) },
    random: () => 0.5
  })
  const advance = (ms) => {
    const until = now + ms
    for (;;) {
      timers.sort((p, q) => p.at - q.at || p.id - q.id)
      if (!timers.length || timers[0].at > until) break
      const t = timers.shift()
      now = t.at
      t.fn()
    }
    now = until
  }
  // Two full loops of the longest script.
  const longest = Math.max(...S.SIM_AGENTS.map((a) => a.script.reduce((sum, s) => sum + s.after, 0)))
  advance(longest * 2 + 1)

  const ids = [...new Set(out.map((e) => e.agentId))]
  ok('world.sim.1 every scripted agent emits, and the cast is 3–4 agents',
    ids.length === S.SIM_AGENTS.length && ids.length >= 3 && ids.length <= 4, ids.join())

  ok('world.sim.2 everything emitted passes the store\'s own guard', out.every(C.isAgentEvent),
    `${out.filter((e) => !C.isAgentEvent(e)).length} of ${out.length} refused`)

  const monotonic = ids.every((id) => out.filter((e) => e.agentId === id).every((e, i, all) => i === 0 || e.seq > all[i - 1].seq))
  ok('world.sim.3 seq is strictly increasing per agent, across the loop boundary', monotonic)

  const calls = out.filter((e) => e.type === 'tool_call')
  const results2 = out.filter((e) => e.type === 'tool_result')
  const paired = results2.every((r) => calls.some((c) => c.payload.callId === r.payload.callId && c.ts + r.payload.durationMs === r.ts))
  const unique = new Set(calls.map((c) => c.payload.callId)).size === calls.length
  ok('world.sim.4 every tool_result answers an open tool_call by callId, durationMs is the time that really elapsed, and ids never repeat across loops',
    results2.length > 0 && paired && unique, `calls=${calls.length} results=${results2.length} unique=${unique}`)

  const types = new Set(out.map((e) => e.type))
  const statuses = new Set(out.filter((e) => e.type === 'status').map((e) => e.payload))
  ok('world.sim.5 the session exercises every event type and every status',
    ['status', 'thought', 'tool_call', 'tool_result', 'message', 'error'].every((t) => types.has(t)) &&
    ['working', 'thinking', 'idle', 'waiting_approval'].every((s) => statuses.has(s)) && out.some((e) => e.type === 'error'),
    `types=${[...types].join()} statuses=${[...statuses].join()}`)

  // Fold the whole stream: the idle agent must still be idle, the others must have moved.
  let world = new Map()
  for (const e of out) world.set(e.agentId, C.applyAgentEvent(world.get(e.agentId) ?? C.emptyAgent(e.agentId), e))
  const idle = world.get('sim-idle')
  ok('world.sim.6 the idle agent never leaves idle; every other agent visits a non-idle status',
    out.filter((e) => e.agentId === 'sim-idle' && e.type === 'status').every((e) => e.payload === 'idle') && idle.status === 'idle' &&
    ids.filter((id) => id !== 'sim-idle').every((id) => out.some((e) => e.agentId === id && e.type === 'status' && e.payload !== 'idle')))

  // ── the scene against the stream it was built for ────────────────────────
  // Fold the stream event by event and ask the scene's own rules what each
  // moment means. A behaviour no event in the script can set off is a behaviour
  // nobody has watched, so every one of them must be reachable from it.
  {
    const seen = { effects: new Set(), typing: new Set(), goals: new Set(), titled: false, hops: false, tool: new Set(), badges: new Set() }
    const fold = new Map()
    for (const e of out) {
      const rec = C.applyAgentEvent(fold.get(e.agentId) ?? C.emptyAgent(e.agentId), e)
      fold.set(e.agentId, rec)
      const fx = Z.effectOf(e)
      if (fx) seen.effects.add(fx)
      if (e.agentId === 'sim-coder') seen.typing.add(Z.isTyping(rec, e.ts))
      seen.goals.add(Z.goalOf(rec.status, false))
      if (Z.hopsOn(e)) seen.hops = true
      if (Z.cardTitle(rec) !== rec.name) seen.titled = true
      for (const l of Z.recentTools(rec)) seen.tool.add(l.state)
      seen.badges.add(Z.cardBadge(rec, e.ts).kind)
    }
    ok('world.scene.sim-fit.1 the scripted session sets off every behaviour the scene has: a tilt, a wave, a hit and a hop; typing and not typing; a walk to the table and back; a card titled by the agent\'s own words; a tool line running, done and failed; and the working, needs-you and stopped badges',
      ['tilt', 'wave', 'hit'].every((x) => seen.effects.has(x)) && seen.hops && seen.typing.has(true) && seen.typing.has(false) &&
        seen.goals.has('table') && seen.goals.has('home') && seen.titled &&
        ['running', 'done', 'failed'].every((k) => seen.tool.has(k)) && ['busy', 'wants-you', 'stopped'].every((k) => seen.badges.has(k)),
      JSON.stringify({ effects: [...seen.effects], typing: [...seen.typing], goals: [...seen.goals], hops: seen.hops, titled: seen.titled, tool: [...seen.tool], badges: [...seen.badges] }))
  }

  sim.stop()
  const count = out.length
  advance(longest * 2)
  ok('world.sim.7 stop() clears every timer — nothing is emitted after it', out.length === count && timers.length === 0,
    `after=${out.length - count} pending=${timers.length}`)
}

// ── the scene's decisions (world-scene.ts) ───────────────────────────────────
{
  const people = (...ids) => ids.map((id) => ({ agentId: id, name: id }))
  const angleOf = (p) => Math.atan2(p.x, -p.z)
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

  // Desks: in roster order round the arc, never overlapping, at any head count.
  let desksOk = true
  let detail = ''
  for (let n = 1; n <= 12; n++) {
    const plan = Z.stationPlan(people(...Array.from({ length: n }, (_, i) => `w${i}`)))
    const desks = [...plan.stations.values()].map((st) => st.desk)
    const angles = desks.map(angleOf)
    const ordered = angles.every((a, i) => i === 0 || a > angles[i - 1])
    // 2.0: a desk is 1.7 wide, so closer than that is one desk through another.
    const apart = desks.every((d, i) => desks.every((o, j) => i === j || dist(d, o) >= 2.0))
    if (!ordered || !apart || desks.length !== n) { desksOk = false; detail = `n=${n} ordered=${ordered} apart=${apart}` }
  }
  ok('world.scene.desks.1 for 1–12 agents the desks run round the arc in roster order and never overlap — the arc widens past its cap rather than the desks crowd', desksOk, detail)

  const a = Z.stationPlan(people('a', 'b', 'c', 'd'))
  const b = Z.stationPlan(people('a', 'b', 'c', 'd'))
  ok('world.scene.desks.2 the same roster is always the same room (the loose arc is a function of the index, not of chance)',
    JSON.stringify([...a.stations]) === JSON.stringify([...b.stations]))

  // Seats: in front of the worker's own desk, on the standing ring, clear of the head.
  const seats = [...Z.stationPlan(people(...Array.from({ length: 9 }, (_, i) => `w${i}`))).stations.values()].map((st) => st.seat)
  ok('world.scene.seats.1 every worker\'s table spot is on the standing ring, in desk order, and never on the conductor\'s head spot',
    seats.every((p) => Math.abs(Math.hypot(p.x, p.z) - Z.TABLE.seatRadius) < 1e-9) &&
      seats.every((p, i) => i === 0 || angleOf(p) >= angleOf(seats[i - 1]) - 1e-9) &&
      seats.every((p) => Math.abs(angleOf(p)) >= Z.HEAD_CLEARANCE - 1e-9),
    JSON.stringify(seats.map((p) => +angleOf(p).toFixed(2))))

  // The conductor: found by name or id, owns no desk, stands at the head, takes no worker's slot.
  const withC = Z.stationPlan(people('a', 'sim-conductor', 'b'))
  const cs = withC.stations.get('sim-conductor')
  const without = Z.stationPlan(people('a', 'b'))
  ok('world.scene.conductor.1 a conductor is found by id or name, has no desk, stands at the head of the table facing the room, and leaves the workers\' desks exactly where they were',
    withC.conductorId === 'sim-conductor' && cs.conductor && cs.desk === undefined && cs.home === undefined &&
      Math.abs(cs.seat.x) < 1e-9 && Math.abs(cs.seat.z + Z.TABLE.seatRadius) < 1e-9 && cs.seat.facing === 0 &&
      JSON.stringify(withC.stations.get('a').desk) === JSON.stringify(without.stations.get('a').desk) &&
      JSON.stringify(withC.stations.get('b').desk) === JSON.stringify(without.stations.get('b').desk) &&
      withC.stations.get('b').index === 2)
  ok('world.scene.conductor.2 the word must stand alone — "Orchestrator", "conductor-1" and a display name count; "semiconductor", "Coder" and "reconductor" do not; only the first one leads',
    Z.isConductor({ agentId: 'x', name: 'Orchestrator' }) && Z.isConductor({ agentId: 'conductor-1', name: 'x' }) &&
      Z.isConductor({ agentId: 'x', name: 'The Conductor' }) &&
      !Z.isConductor({ agentId: 'semiconductor', name: 'semiconductor' }) && !Z.isConductor({ agentId: 'sim-coder', name: 'Coder' }) &&
      !Z.isConductor({ agentId: 'reconductor', name: 'reconductor' }) &&
      Z.stationPlan(people('conductor-a', 'conductor-b')).conductorId === 'conductor-a' &&
      Z.stationPlan(people('conductor-a', 'conductor-b')).stations.get('conductor-b').desk !== undefined)

  // Where an agent is, and what an event sets off.
  ok('world.scene.goal.1 a worker goes to the table only while it is waiting on a person, and the conductor lives there',
    Z.goalOf('waiting_approval', false) === 'table' && Z.goalOf('working', false) === 'home' && Z.goalOf('idle', false) === 'home' &&
      Z.goalOf('error', false) === 'home' && Z.goalOf('idle', true) === 'table' && Z.goalOf('working', true) === 'table')
  const E = (type, payload, extra = {}) => ({ agentId: 'z', seq: 1, ts: 1000, type, payload, ...extra })
  const tool = (status, extra = {}) => ({ tool: 'Bash', summary: 'npm test', status, ...extra })
  ok('world.scene.effect.1 a thought tilts, a message waves, an error or a FAILED tool flinches; a started or finished tool and a status change are states, not blips',
    Z.effectOf(E('thought', { text: 't' })) === 'tilt' && Z.effectOf(E('message', { text: 'm' })) === 'wave' &&
      Z.effectOf(E('error', { message: 'x' })) === 'hit' && Z.effectOf(E('tool_result', tool('failed'))) === 'hit' &&
      Z.effectOf(E('tool_result', tool('done'))) === null && Z.effectOf(E('tool_call', tool('started'))) === null &&
      Z.effectOf(E('status', 'working')) === null)

  const rec = (status, events) => ({ status, events })
  const open = E('tool_call', tool('started', { callId: 'c1' }), { seq: 1, ts: 1000 })
  const closed = E('tool_result', tool('done', { callId: 'c1' }), { seq: 2, ts: 1500 })
  const anonOpen = E('tool_call', tool('started'), { seq: 3, ts: 2000 })
  const anonClosed = E('tool_result', tool('done'), { seq: 4, ts: 2200 })
  ok('world.scene.typing.1 an agent types while a tool call is open and it is working — and stops when the call is answered (by id, or the latest open one without ids), when it is not working, or when the call has gone stale',
    Z.isTyping(rec('working', [open]), 2000) === true && Z.isTyping(rec('working', [open, closed]), 2000) === false &&
      Z.isTyping(rec('working', [anonOpen]), 2500) === true && Z.isTyping(rec('working', [anonOpen, anonClosed]), 2500) === false &&
      Z.isTyping(rec('waiting_approval', [open]), 2000) === false && Z.isTyping(rec('thinking', [open]), 2000) === false &&
      Z.isTyping(rec('working', [open]), 1000 + Z.TYPING_STALE_MS + 1) === false && Z.isTyping(rec('working', []), 2000) === false)

  // M415. The hologram card: a title in the agent's own words, a badge, its last few calls.
  const named = (events) => ({ name: 'Coder', events })
  ok('world.card.title.1 the card\'s title is the agent\'s latest thought or message (there is no task field), skipping tools, statuses and blank text, and its name before it has said anything',
    Z.cardTitle(named([])) === 'Coder' && Z.cardTitle(named([E('status', 'working'), E('tool_call', tool('started'))])) === 'Coder' &&
      Z.cardTitle(named([E('thought', { text: 'Reading the config' }), E('tool_call', tool('started'))])) === 'Reading the config' &&
      Z.cardTitle(named([E('thought', { text: 'a' }), E('message', { text: 'Shipped the fix' })])) === 'Shipped the fix' &&
      Z.cardTitle(named([E('message', { text: 'kept' }), E('thought', { text: '   ' })])) === 'kept')
  const calls = [
    E('tool_call', { tool: 'Read', summary: 'Read src/a.ts', status: 'started', callId: 'a' }, { seq: 1 }),
    E('tool_result', { tool: 'Read', summary: 'Read src/a.ts', status: 'done', callId: 'a' }, { seq: 2 }),
    E('tool_call', { tool: 'Bash', summary: 'npm test', status: 'started', callId: 'b' }, { seq: 3 }),
    E('tool_result', { tool: 'Bash', summary: 'npm test', status: 'failed', callId: 'b' }, { seq: 4 }),
    E('tool_call', { tool: 'Grep', summary: 'Grep TODO', status: 'started', callId: 'c' }, { seq: 5 }),
    E('thought', { text: 'hm' }, { seq: 6 }),
    E('tool_call', { tool: 'Glob', summary: 'Glob', status: 'started' }, { seq: 7 }),
    E('tool_result', { tool: 'Glob', summary: 'Glob', status: 'done' }, { seq: 8 }),
    E('tool_call', { tool: 'Edit', summary: 'Edit src/b.ts', status: 'started', callId: 'e' }, { seq: 9 })
  ]
  const tl = Z.recentTools({ events: calls })
  ok('world.card.tools.1 the card lists the LAST four calls oldest first, one line per call — a result folds into its call (by id, or the latest open call without one), and the tool\'s own name is not repeated in its text',
    tl.length === 4 && tl.map((l) => l.tool).join() === 'Bash,Grep,Glob,Edit' && tl.map((l) => l.state).join() === 'failed,running,done,running' &&
      tl[0].text === 'npm test' && tl[3].text === 'src/b.ts' && tl[2].text === '' && new Set(tl.map((l) => l.key)).size === 4 &&
      Z.recentTools({ events: calls.slice(0, 2) }).map((l) => `${l.tool}:${l.state}:${l.text}`).join() === 'Read:done:src/a.ts' &&
      Z.recentTools({ events: [] }).length === 0, JSON.stringify(tl))
  const badgeOf = (status, events, lastTs, now) => Z.cardBadge({ status, events, lastTs }, now)
  const openCall = E('tool_call', tool('started', { callId: 'q' }), { ts: 1000 })
  const AW = PS.agentWord
  ok('world.card.badge.1 the badge says WORKING (the app\'s word) for a working or thinking agent heard from inside QUIET_MS, QUIET once it has been silent longer with no call open — a long tool run is not silence — and the app\'s own idle and needs-you words',
    badgeOf('working', [], 1000, 1000 + Z.QUIET_MS).kind === 'busy' && badgeOf('working', [], 1000, 1000 + Z.QUIET_MS).word === AW('busy').word &&
      badgeOf('thinking', [], 1000, 2000).kind === 'busy' &&
      badgeOf('working', [], 1000, 1001 + Z.QUIET_MS).kind === 'quiet' && badgeOf('thinking', [], 1000, 1001 + Z.QUIET_MS).word === 'quiet' &&
      badgeOf('working', [openCall], 1000, 1001 + Z.QUIET_MS).kind === 'busy' &&
      badgeOf('working', [openCall], 1000, 1001 + Z.TYPING_STALE_MS).kind === 'quiet' &&
      badgeOf('idle', [], 0, 1e9).kind === 'idle' && badgeOf('idle', [], 0, 1e9).word === AW('idle').word &&
      badgeOf('waiting_approval', [], 0, 1e9).kind === 'wants-you' && badgeOf('waiting_approval', [], 0, 1e9).word === AW('wants-you').word &&
      badgeOf('error', [], 0, 0).kind === 'stopped' && badgeOf('error', [], 0, 0).word === Z.statusWord('error'))
  ok('world.robot.hop.1 a robot hops when a tool call STARTS — not on its result, a thought or a status',
    Z.hopsOn(E('tool_call', tool('started'))) && !Z.hopsOn(E('tool_result', tool('done'))) && !Z.hopsOn(E('tool_result', tool('failed'))) &&
      !Z.hopsOn(E('thought', { text: 't' })) && !Z.hopsOn(E('status', 'working')))
  ok('world.robot.lean.1 a robot leans toward what it is busy with: into the desk while typing (the most), into the step while walking, toward the table while it waits there, back while it thinks, upright otherwise',
    Z.leanOf('working', true, false) > Z.leanOf('working', false, true) && Z.leanOf('working', false, true) > Z.leanOf('waiting_approval', false, false) &&
      Z.leanOf('waiting_approval', false, false) > 0 && Z.leanOf('thinking', false, false) < 0 && Z.leanOf('working', false, false) === 0 &&
      Z.leanOf('idle', false, false) === 0 && Math.abs(Z.leanOf('working', true, false)) < 0.3)

  ok('world.scene.word.1 the card says the app\'s own word where the app has one — working, idle, needs you — read from panel-state, and its own thinking and error for the two it has not',
    Z.statusWord('working') === 'working' && Z.statusWord('idle') === 'idle' && Z.statusWord('waiting_approval') === 'needs you' &&
      Z.statusWord('thinking') === 'thinking' && Z.statusWord('error') === 'error',
    ['working', 'idle', 'waiting_approval', 'thinking', 'error'].map(Z.statusWord).join())

  // world.scene.tint.1 (M412–M416: a robot is colorOf(id), the presence hash) is RETIRED by M417's
  // critic pass: ids that differ by a trailing digit hash to two or three hues (FNV-1a's last multiply
  // keeps the last character's pattern in the low bits that `% 360` reads), and colorOf paints owners
  // on the 2D canvas, never agents, so there was no second view to keep matching. world.critic.hue.* below.
  const demoIds = Array.from({ length: 9 }, (_, i) => `demo-${i}`)
  const hueOf = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 0.2) return null; const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return h * 60 }
  const presenceHues = new Set(demoIds.map((id) => Math.round((hueOf(P.colorOf(id)) ?? 0) / 40)))
  const tints = demoIds.map((id) => Z.agentTint(id, demoIds))
  ok('world.critic.hue.1 the demo roster (demo-0…8, ids one digit apart) is nine DIFFERENT chest lights — where the presence hash it replaced gives it no more than three hue families — and each is a hex the model can take',
    new Set(tints).size === 9 && tints.every((t) => /^#[0-9a-f]{6}$/.test(t)) && presenceHues.size <= 3, `tints=${tints.join()} presenceFamilies=${presenceHues.size}`)
  // M448. The candy spacing (18° / 60°) cannot be kept once a chest light must sit ΔE 20 clear of the five state colours: the safe hues are blue, violet and magenta only. Identity is the contract now; rd-world.identity.1 is the same rule in verify:rd-w0.
  const srgbToLinear = (channel) => { const c = channel / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  const labOf = (hex) => {
    const n = parseInt(hex.slice(1), 16)
    const r = srgbToLinear((n >> 16) & 255), g = srgbToLinear((n >> 8) & 255), b = srgbToLinear(n & 255)
    const x = r * 0.4124564 + g * 0.3575761 + b * 0.1804375
    const y = r * 0.2126729 + g * 0.7151522 + b * 0.0721750
    const z = r * 0.0193339 + g * 0.1191920 + b * 0.9503041
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    const fx = f(x / 0.95047), fy = f(y / 1), fz = f(z / 1.08883)
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
  }
  const deltaE = (a, b) => { const A = labOf(a), B = labOf(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) }
  const stateFive = ['--state-working', '--state-needs', '--state-done', '--state-failed', '--state-idle'].map((token) => SP.STATE_PALETTE.dark[token])
  const nearState = PAL.ROBOT_TINTS.map((hex) => ({ hex, min: Math.min(...stateFive.map((s) => deltaE(hex, s))) })).filter((row) => row.min < 20)
  ok('world.critic.hue.2 ten chest lights, none within Delta-E 20 of a state colour, and the neutral shell clear of idle — identity is not a state',
    PAL.ROBOT_TINTS.length === 10 && nearState.length === 0 && deltaE(PAL.SHELL, SP.STATE_PALETTE.dark['--state-idle']) >= 20,
    nearState.map((row) => `${row.hex}:${row.min.toFixed(1)}`).join(', ') || 'clear')
  const grown = [...demoIds, 'late-1', 'late-2']
  const withAsk = ['demo-0', 'world:you', 'demo-1']
  ok('world.critic.hue.3 a tint is the agent\'s place in the FIRST-SEEN order, so newcomers never recolour anyone already in the room; the board\'s pseudo-agent takes no place; the eleventh arrival starts the palette again; and an id the order does not know still gets a palette colour, the same one every time',
    demoIds.every((id) => Z.agentTint(id, grown) === Z.agentTint(id, demoIds)) && Z.agentTint('demo-1', withAsk) === Z.agentTint('demo-1', ['demo-0', 'demo-1']) &&
      PAL.ROBOT_TINTS.includes(Z.agentTint('stranger', [])) && Z.agentTint('stranger', []) === Z.agentTint('stranger', ['x']) && Z.agentTint('late-2', grown) === Z.agentTint('demo-0', grown))
}

// ── who gets a robot, and the move between canvas and world (M413) ───────────
{
  const statuses = ['working', 'thinking', 'idle', 'waiting_approval', 'error']
  ok('world.live.1 isLiveStatus is the at-work set — working, thinking and waiting_approval — idle and error are not at work',
    statuses.filter(Z.isLiveStatus).join() === 'working,thinking,waiting_approval', statuses.filter(Z.isLiveStatus).join())
  const roster = readFileSync(join(root, 'src/renderer/world/world-roster.ts'), 'utf8')
  // M428: through `inRoom`, which is isLiveStatus plus a cap's hold (a held agent is waiting on a person, but its feed status is idle).
  ok('world.live.2 the scene roster still calls inRoom, and also keeps an agent isLiveStatus would leave — idle and error stay at the desk (M448) — while the board pseudo-agent does not, and world-facts still answers isLiveStatus or a hold',
    /inRoom\(record\.status, facts\[id\]\?\.held !== undefined, past\)/.test(roster) && /!isLiveStatus\(record\.status\)/.test(roster) && /id\.startsWith\('world:'\)/.test(roster) && /\.filter\(/.test(roster) && /return isLiveStatus\(status\) \|\| \(held && !past\)/.test(readFileSync(join(root, 'src/renderer/world/world-facts.ts'), 'utf8')))

  const near = (a, b) => Math.abs(a - b) < 1e-9
  ok('world.trans.1 easeInOutCubic is 0 at 0, 1 at 1, 1/2 at 1/2, never leaves 0…1, and only rises',
    T.easeInOutCubic(0) === 0 && T.easeInOutCubic(1) === 1 && near(T.easeInOutCubic(0.5), 0.5) && T.easeInOutCubic(-3) === 0 && T.easeInOutCubic(9) === 1 &&
      Array.from({ length: 100 }, (_, i) => T.easeInOutCubic((i + 1) / 100) >= T.easeInOutCubic(i / 100)).every(Boolean))

  const t = T.createWorldTransition(0)
  ok('world.trans.2 the move takes WORLD_TRANSITION_MS, is linear in raw time, settles exactly on its target, and a repeat setTarget changes nothing',
    T.WORLD_TRANSITION_MS === 1000 && (t.setTarget(1, 100), t.setTarget(1, 700), true) &&
      near(t.sample(600).raw, 0.5) && !t.sample(600).settled && t.sample(1100).settled && t.sample(1100).raw === 1 && t.sample(5000).eased === 1,
    JSON.stringify([t.sample(600), t.sample(1100)]))
  const r = T.createWorldTransition(0)
  r.setTarget(1, 0)
  r.setTarget(0, 400)
  ok('world.trans.3 a toggle mid-move reverses from where it is, at the same speed — no jump, and it takes only as long as the way back (0.4 of the move)',
    near(r.sample(400).raw, 0.4) && near(r.sample(600).raw, 0.2) && r.sample(800).settled && r.sample(800).raw === 0 && r.sample(800).target === 0,
    JSON.stringify([r.sample(400), r.sample(600), r.sample(800)]))
  const snap = T.createWorldTransition(0, 0)
  snap.setTarget(1, 5)
  ok('world.trans.4 a zero duration snaps (prefers-reduced-motion) and starting on the world is settled on it',
    snap.sample(5).settled && snap.sample(5).raw === 1 && T.createWorldTransition(1).sample(0).settled && T.createWorldTransition(1).sample(0).raw === 1)

  const delays = T.popDelays([6.2, 5.6, 5.9, 5.6])
  ok('world.trans.5 the nearest robot pops first (delay 0), the farthest last (the full stagger), in order of distance — even on a ring where every desk is within 10% of the same radius',
    delays[1] === 0 && delays[3] === 0 && near(delays[0], T.POP_STAGGER) && delays[2] > 0 && delays[2] < delays[0] &&
      T.popDelays([4]).join() === '0' && T.popDelays([3, 3, 3]).join() === '0,0,0' && T.popDelays([]).length === 0, delays.join())
  ok('world.trans.6 a robot is gone at raw 0 and whole at raw 1 whatever its delay, and played backwards the farthest leaves first',
    [0, T.POP_STAGGER / 2, T.POP_STAGGER].every((d) => T.popOf(0, d) === 0 && T.popOf(1, d) === 1) &&
      T.popOf(0.7, 0) > T.popOf(0.7, T.POP_STAGGER) && T.popOf(0.4, T.POP_STAGGER) === 0)

  const rest = { x: 0, y: 8.5, z: 13 }
  const target = { x: 0, y: 0.9, z: 0.4 }
  const far = T.dollyAt(rest, target, 0)
  const end = T.dollyAt(rest, target, 1)
  ok('world.trans.7 the camera opens HIGH and WIDE of its resting pose on the same bearing, and ends exactly on it',
    far.y > rest.y && far.z > rest.z && near(far.x, rest.x) && end.x === 0 && end.y === rest.y && end.z === rest.z &&
      near(far.z - target.z, (rest.z - target.z) * T.DOLLY.out) && near(far.y - target.y, (rest.y - target.y) * T.DOLLY.up))
  ok('world.trans.8 the 2D canvas fades to nothing and settles back SLIGHTLY (never below 0.9), and the card lies back at the start of its robot\'s pop and faces the camera at the end',
    T.hostLook(0).opacity === 1 && T.hostLook(0).scale === 1 && T.hostLook(1).opacity === 0 && T.hostLook(1).scale === T.HOST_SCALE_MIN && T.HOST_SCALE_MIN > 0.9 &&
      T.cardStand(0) === 0 && T.cardStand(0.45) === 0 && T.cardStand(1) === 1 && T.cardTiltDeg(0) === T.CARD_TILT_DEG && T.cardTiltDeg(1) === 0)

  // The toggle store, with no window: the bit, its idempotence, and that the setter is a pure flip.
  let notified = 0
  const unsub = (() => { const l = () => { notified++ }; return typeof G.subscribeForTest === 'function' ? G.subscribeForTest(l) : () => {} })()
  G.setWorldOn(false)
  G.toggleWorld()
  const afterOn = G.isWorldOn()
  G.setWorldOn(true)
  G.toggleWorld()
  ok('world.toggle.1 the toggle bit flips, setting it to what it already is changes nothing, and it starts off outside a #/world window',
    afterOn === true && G.isWorldOn() === false && G.WORLD_HASH === '#/world')
  unsub()
  void notified
}

// ── the flat room (M431) ─────────────────────────────────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const read = (f) => readFileSync(join(dir, f), 'utf8')
  const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  // The flat room's whole local import closure: no file in it may be a scene file, or import three itself.
  const THREE_DOOR = /from '(?:three|@react-three\/fiber|@react-three\/drei|postprocessing)(?:\/[^']*)?'|import\('(?:three|@react-three|postprocessing)/
  const SCENE = ['WorldBloom.tsx', 'WorldCard.tsx', 'WorldLenses.tsx', 'WorldMoments.tsx', 'WorldOffice.tsx', 'WorldPlatform.tsx', 'WorldProps.tsx', 'WorldRobot.tsx', 'WorldSets.tsx', 'WorldStructure.tsx', 'WorldView.tsx', 'world-gloss.ts']
  const seen = new Set()
  const walk = (f) => {
    if (seen.has(f)) return
    seen.add(f)
    // Multi-line imports and dynamic import()s too: either one fetches the file.
    for (const m of code(f).matchAll(/^import (?!type )[^;]*?from '\.\/([^']+)'|\bimport\('\.\/([^']+)'\)/gm)) {
      const next = ['.tsx', '.ts'].map((x) => (m[1] ?? m[2]) + x).find((x) => existsSync(join(dir, x)))
      if (next) walk(next)
    }
  }
  walk('WorldFlat.tsx')
  const closure = [...seen].sort()
  ok('world.flat.1 the flat room reaches NO scene file and no three, fiber or drei through anything it imports (its request block and lead come from WorldCardBody, the card\'s plain-DOM half) — a machine with no WebGL never fetches the scene',
    closure.includes('WorldCardBody.tsx') && closure.includes('WorldChrome.tsx') && closure.every((f) => !SCENE.includes(f) && !THREE_DOOR.test(read(f))),
    closure.join())
  const stage = code('WorldStage.tsx')
  const gate = stage.indexOf('webgl && !lost ? ('), note = stage.indexOf('data-world-no-webgl'), flatAt = stage.indexOf('<WorldFlat />'), narrow = stage.indexOf('data-world-narrow')
  const statics = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && /from '\.\/WorldFlat'/.test(read(f)))
  ok('world.flat.2 the flat room is reached only through its own pure-annotated lazy() in the stage, mounted ONLY in the no-WebGL branch, after the note that says why (the note keeps its Back to canvas), and never imported statically — the stage is in the first chunk',
    /const WorldFlat = \/\* @__PURE__ \*\/ lazy\(async \(\) => \(\{ default: \(await import\('\.\/WorldFlat'\)\)\.WorldFlat \}\)\)/.test(read('WorldStage.tsx')) &&
      statics.length === 0 && gate > 0 && note > gate && flatAt > note && narrow > flatAt && (stage.match(/<WorldFlat /g) ?? []).length === 1,
    statics.join())
  const flat = code('WorldFlat.tsx'), chrome = code('WorldChrome.tsx')
  ok('world.flat.3 every tile acts through the room\'s own doors — the shared request block (Approve / Deny / Open), the same open gate, the same pick store with the double-click\'s repeat rule, the same two pick rules as the 3D room — and its chrome is the room\'s, without the camera buttons it has no camera for',
    /\{waiting \? <RequestBlock agentId=\{agentId\} \/> : null\}/.test(flat) && /const openable = openableFrom\(agentId, past, actions\)/.test(flat) &&
      /if \(isRepeatClick\(event\.detail\)\) return/.test(flat) && /if \(event\.detail === 0 && picked && openable\) \{ actions!\.open\(agentId\); return \}/.test(flat) && /\{picked && !waiting && openable \? \(/.test(flat) && /<WorldChrome camera=\{camera\} flat \/>/.test(flat) &&
      /if \(id !== null && !roster\.some\(\(a\) => a\.agentId === id\)\) selectAgent\(null\)/.test(flat) && /useEffect\(\(\) => \(\) => selectAgent\(null\), \[\]\)/.test(flat) &&
      /const facts = past \? undefined : ctx\.facts\[agentId\]/.test(flat) && !/window\.canvas/.test(flat) &&
      /\{flat \? null : \(\s*<div className="world-tools"/.test(chrome))
  ok('world.flat.4 a tour or a follow reaches the flat room through the same CameraApi: focus scrolls a tile into view and says false for an agent with no tile, fit goes to the top, and the api is cleared with the room',
    /focus: \(agentId\) => \{\s*const tile = tiles\.current\.get\(agentId\)\s*if \(tile === undefined\) return false/.test(flat) && /fit: \(\) => grid\.current\?\.scrollTo\(\{ top: 0 \}\)/.test(flat) &&
      /return \(\) => \{ camera\.current = null \}/.test(flat))
}

// ── the doors and the silent traps ───────────────────────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const read = (f) => readFileSync(join(dir, f), 'utf8')
  const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f))
  const THREE_DOOR = /from '(?:three|@react-three\/fiber|@react-three\/drei)(?:\/[^']*)?'/
  const importers = files.filter((f) => THREE_DOOR.test(read(f))).sort()
  const SCENE = ['WorldBloom.tsx', 'WorldCard.tsx', 'WorldLenses.tsx', 'WorldMoments.tsx', 'WorldOffice.tsx', 'WorldPlatform.tsx', 'WorldProps.tsx', 'WorldRobot.tsx', 'WorldSets.tsx', 'WorldStructure.tsx', 'WorldView.tsx', 'world-gloss.ts']
  ok('world.door.1 three, fiber and drei are imported by exactly the scene files (M416 added the platform, the props and the shared gloss; M420 the bloom composer; M423 the structure — terraces, file tiles, handoff arcs; M706–M712 the moments, the lenses and the set pieces) — never by the pure modules, the chrome, the roster hook, the palette, the store or the route (a ninth importer is how three.js reaches the first chunk)',
    importers.join() === SCENE.join(), importers.join())

  const { execFileSync } = require('node:child_process')
  const grep = (args) => { try { return execFileSync('grep', args, { encoding: 'utf8' }).trim().split('\n').filter(Boolean) } catch { return [] } }
  const outside = grep(['-rnE', "from '(\\./|(@renderer/)?world/)?(\\./)?World(View|Office|Robot|Card)'", join(root, 'src')])
    .filter((l) => !/import type \{/.test(l))
  const stage = read('WorldStage.tsx')
  const canvasSrc = readFileSync(join(root, 'src/renderer/canvas/Canvas.tsx'), 'utf8')
  ok('world.door.2 WorldView is reached only through a pure-annotated lazy() in WorldStage, and Canvas mounts the stage (M427: in production too — the packaged renderer was measured loading the room and its model under file://) — a static import, or a missing annotation, puts three.js in the first chunk with no error (orch-zoom.3 reads the built entry)',
    /\/\* @__PURE__ \*\/ lazy\(async \(\) => \(\{ default: \(await loadWorldView\(\)\)\.WorldView \}\)\)/.test(stage) &&
      /import\('\.\/WorldView'\)/.test(stage) && !/from '\.\/WorldView'/.test(stage) &&
      outside.every((l) => /\/world\/World(Office|Robot|Card|View)\.tsx:\d+:/.test(l) && /from '\.\/World(Office|Robot|Card)'/.test(l)) &&
      /\n\s*<WorldStage on=\{worldOn\} hostRef=\{hostRef\} \/>\n/.test(canvasSrc) && !/import\.meta\.env\.DEV \? <WorldStage/.test(canvasSrc))

  const scenery = SCENE.concat('WorldStage.tsx', 'world-toggle.ts', 'world-transition.ts', 'world-scene.ts', 'world-roster.ts', 'world-palette.ts', 'world-perf.ts', 'world-activity.ts', 'world-context-store.ts')
  const leaks = scenery.filter((f) => /window\.canvas|WebSocket|ipcRenderer|\.onEvents\(/.test(read(f)))
  ok('world.door.3 the scene reads ONLY the event store — no bridge, no socket, no subscription of its own in any file under world/ but the store itself', leaks.length === 0, leaks.join())

  const robot = read('WorldRobot.tsx')
  const uses = [...robot.matchAll(/useGLTF(?:\.preload)?\(([^)]*)\)/g)].map((m) => m[1])
  ok('world.door.4 every useGLTF and preload turns BOTH decoders off — Draco\'s default path is a CDN the CSP refuses, Meshopt\'s default instantiates WebAssembly that script-src \'self\' refuses as an unhandled rejection at load',
    uses.length >= 1 && uses.every((u) => /\.\.\.PLAIN/.test(u)) && /const PLAIN = \[false, false\] as const/.test(robot) &&
      // drei's <Environment> fetches an HDR from a CDN by default, which the same CSP refuses.
      ![...files.flatMap((f) => [...read(f).matchAll(/import \{([^}]*)\} from '@react-three\/drei'/g)].map((m) => m[1]))].some((names) => /\bEnvironment\b/.test(names)),
    uses.join(' | '))

  ok('world.door.5 every Html card mounts in a card layer of our own (portal=) — without it drei re-targets the card when R3F connects events and React 19 empties the first card\'s root',
    /<Html [^>]*portal=\{/.test(read('WorldCard.tsx')) && /className="world-view__cards" ref=\{cards\}/.test(read('WorldView.tsx')))

  // M415. The robot is primitives now; its silent traps are the gloss and the shared kit.
  const robotCode = robot.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const glossCode = read('world-gloss.ts').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const bodyFn = robotCode.slice(robotCode.indexOf('function RobotBody('), robotCode.indexOf('function ErrorBug('))
  ok('world.door.6 the robots\' gloss is a RoomEnvironment built in code and prefiltered once per renderer, set on the robot materials and never as scene.environment (it would relight the office); the geometry is ONE shared kit, built outside the robot and never disposed by one, while each robot\'s own shell material is',
    /new RoomEnvironment\(\)/.test(glossCode) && /pmrem\.fromScene\(room/.test(glossCode) && /envs = new WeakMap<THREE\.WebGLRenderer/.test(glossCode) && /studioEnv\(gl\)/.test(robotCode) &&
      !files.some((f) => /\.environment\s*=/.test(read(f))) && /let kit: Kit \| null = null/.test(robotCode) &&
      !/new THREE\.\w*Geometry\(/.test(bodyFn) && /conform\(visor, /.test(robotCode) && !/\b(?:kit|k)\.\w+\.dispose\(\)/.test(robotCode) &&
      /useEffect\(\(\) => \(\) => shell\.dispose\(\), \[shell\]\)/.test(bodyFn) && /clearcoat: 1, clearcoatRoughness: 0\.15/.test(robotCode) &&
      /hopsOn\(event\)/.test(bodyFn) && /leanOf\(/.test(bodyFn) && !/AnimationMixer/.test(bodyFn))

  ok('world.door.7 the hash #/world turns the view on, and main\'s TC_WORLD=1 opens that same hash, under the dev server only',
    /export const WORLD_HASH = '#\/world'/.test(read('world-toggle.ts')) &&
      /process\.env\['TC_WORLD'\] === '1' \? `\$\{devServerUrl\}#\/world` : devServerUrl/.test(readFileSync(join(root, 'src/main/bootstrap/window.ts'), 'utf8')))

  const styles = readFileSync(join(root, 'src/renderer/styles.css'), 'utf8')
  ok('world.door.8 the classes the scene paints with exist in the stylesheet',
    ['shell__world', 'canvas--behind-world', 'world-view', 'world-view__cards', 'world-tag', 'world-pill', 'world-dot', 'world-card', 'world-card__title', 'world-card__badge', 'world-card__tools', 'world-route__note', 'shell__world-toggle', 'world-chrome', 'world-tools', 'world-ask', 'world-ask__field', 'world-legend', 'world-legend__dot'].every((c) => new RegExp(`\\.${c}\\b`).test(styles)))

  const topBar = readFileSync(join(root, 'src/renderer/shell/TopBar.tsx'), 'utf8')
  ok('world.door.9 the scene mounts ONLY while the view is on or leaving — the layer is rendered under `on || present` and nowhere else, present drops when the move back settles, and the 2D | World lens is the control (the top bar no longer paints a second World view button) — a hidden scene keeps a WebGL context drawing for nobody',
    /if \(!on && !present\) return null/.test(stage) && /if \(s\.target === 0\) setPresent\(false\)/.test(stage) &&
      /const worldOn = useWorldOn\(\)\n/.test(canvasSrc) &&
      /<WorldLens on=\{worldOn\}/.test(canvasSrc) && /shell__world-toggle/.test(read('WorldLens.tsx')) &&
      !/>World view</.test(topBar))

  ok('world.door.10 the 2D canvas is hidden, never unmounted or collapsed — the host stays rendered, takes a class + inert + aria-hidden from the same bit, and the move writes only opacity/transform/will-change on it and removes each at rest (a layout change refits every xterm and SIGWINCHes each agent; a stray inline style outlives the class)',
    /canvas--behind-world/.test(canvasSrc) && /inert=\{canvasCovered\}/.test(canvasSrc) && /canvasCoveredRef\.current = canvasCovered/.test(canvasSrc) &&
      ['opacity', 'transform', 'will-change'].every((prop) => new RegExp(`host\\.style\\.removeProperty\\('${prop}'\\)`).test(stage)) &&
      !/host\.style\.(width|height|display|visibility|top|left|position)\b/.test(stage) &&
      /\.canvas--behind-world \{ opacity: 0; pointer-events: none; \}/.test(readFileSync(join(root, 'src/renderer/styles.css'), 'utf8')))

  const view = read('WorldView.tsx')
  // Comments explain these very traps by name, so the negative checks read CODE only.
  const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  ok('world.door.11 the orbit controls are off while the camera travels and the rig runs ahead of them (priority -2), and nothing in the scene disposes the renderer itself — R3F frees the context on unmount, and a second dispose kills the live context of a StrictMode remount',
    /c\.enabled = false/.test(view) && /c\.enabled = true/.test(view) && /\}, -2\)/.test(view) &&
      !files.some((f) => /\bgl\.(dispose|forceContextLoss)\(|\.forceContextLoss\(/.test(code(f))))

  ok('world.door.12 the stage, the scene and the 2D host share ONE transition object — the scene takes it as a prop, robots sample it in their frame loop, and no file keeps a progress of its own',
    /<WorldView transition=\{transition\} reduced=\{reduced\} onLost=\{onLost\} \/>/.test(stage) && /transition\.sample\(/.test(robot) && /transition\.sample\(/.test(view) &&
      !files.some((f) => /\b(?:let|const)\s+progress\b|progress\s*\+=/.test(code(f))))

  // The model names are string literals in the scene; a re-download that renamed
  // a clip would leave a robot in its bind pose with nothing logged.
  // Each model is named by its exact path, as a literal: `npm run affected`
  // reads a literal as "this suite depends on that file", and a bare directory
  // would not count a changed .glb (a binary is not a text read).
  // Since M415 the robots are primitives; Character.glb / Character_Gun.glb are
  // still vendored but nothing loads them.
  const NEED = {
    'src/renderer/public/models/quaternius-platformer/Bee.glb': { clips: ['Flying'], nodes: [], materials: [] }
  }
  const glb = (path) => {
    const buf = readFileSync(join(root, path))
    const jsonLen = buf.readUInt32LE(12)
    return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  }
  const missing = []
  for (const [file, want] of Object.entries(NEED)) {
    if (!existsSync(join(root, file))) { missing.push(`${file} (absent)`); continue }
    const j = glb(file)
    const have = { clips: j.animations.map((x) => x.name), nodes: j.nodes.map((x) => x.name), materials: j.materials.map((x) => x.name) }
    for (const kind of ['clips', 'nodes', 'materials']) for (const n of want[kind]) if (!have[kind].includes(n)) missing.push(`${file} ${kind} ${n}`)
  }
  const literals = ['Flying']
  const unnamed = literals.filter((n) => !robot.includes(`'${n}'`))
  ok('world.assets.1 every clip the robot code names by string (the error bee\'s) exists in the vendored model, and the code still names it', missing.length === 0 && unnamed.length === 0, JSON.stringify({ missing, unnamed }))
}

// ── the REAL feed (M414): the agent runtime's own events, folded into the contract ──
{
  const mk = () => {
    const out = []
    let now = 5000
    const feed = F.createWorldFeed({
      emit: (events) => out.push(...events),
      now: () => { now += 10; return now },
      label: (id, hint) => hint === undefined ? `chat-${id}` : `${hint}!`
    })
    return { out, feed }
  }
  const sess = (id, body) => ({ id, ...body })
  const words = (out, agent) => out.filter((e) => e.agentId === agent).map((e) => e.type === 'status' ? `status:${e.payload}` : e.type)

  {
    const { out, feed } = mk()
    feed.session(sess('a', { type: 'status', status: 'starting' }))
    feed.session(sess('a', { type: 'status', status: 'streaming' }))
    feed.session(sess('a', { type: 'block-start', index: 0, block: { type: 'thinking', text: '' } }))
    feed.session(sess('a', { type: 'turn', turn: { id: 'm1', role: 'assistant', at: 1, blocks: [{ type: 'thinking', text: 'Read the session file first.' }] } }))
    feed.session(sess('a', { type: 'block-start', index: 1, block: { type: 'tool_use', id: 't1', name: 'Edit', input: {} } }))
    feed.session(sess('a', { type: 'turn', turn: { id: 'm1', role: 'assistant', at: 1, blocks: [
      { type: 'thinking', text: 'Read the session file first.' },
      { type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/Users/me/code/app/src/auth/session.ts' } }] } }))
    feed.session(sess('a', { type: 'turn', turn: { id: 'u1', role: 'user', at: 2, blocks: [{ type: 'tool_result', toolUseId: 't1', content: 'ok', isError: false }] } }))
    feed.session(sess('a', { type: 'turn', turn: { id: 'm2', role: 'assistant', at: 3, blocks: [{ type: 'text', text: 'Normalised expiry to ms.' }] } }))
    feed.session(sess('a', { type: 'status', status: 'ready' }))
    ok('world.feed.1 a chat\'s session is told as the contract tells it: working, thinking, a thought, a tool call and its result, a message, then idle — and a turn re-sent with more blocks speaks only the NEW block (the thought is not said twice)',
      words(out, 'a').join() === 'status:working,status:thinking,thought,status:working,tool_call,tool_result,message,status:idle',
      words(out, 'a').join())
    const call = out.find((e) => e.type === 'tool_call'), res = out.find((e) => e.type === 'tool_result')
    ok('world.feed.2 a tool call is one readable line (…/auth/session.ts, not the arguments) and its result is paired by the call\'s own id, with the time that really elapsed',
      call.payload.summary === 'Edit …/auth/session.ts' && call.payload.callId === 't1' && res.payload.callId === 't1' && res.payload.status === 'done' && res.payload.durationMs > 0 && res.payload.summary === call.payload.summary,
      JSON.stringify([call.payload, res.payload]))
    ok('world.feed.3 everything the feed emits passes the store\'s own guard, and seq strictly increases per agent', out.every(C.isAgentEvent) && out.every((e, i) => i === 0 || e.seq === out[i - 1].seq + 1),
      out.map((e) => e.seq).join())
    ok('world.feed.4 a name is carried on every event (the label for the chat), so the card never reads as a bare id', out.every((e) => e.name === 'chat-a'))
  }

  {
    const { out, feed } = mk()
    feed.session(sess('p', { type: 'status', status: 'streaming' }))
    feed.session(sess('p', { type: 'permission-request', requestId: 'r1', toolName: 'Bash', input: { command: 'rm -rf x' } }))
    feed.session(sess('p', { type: 'status', status: 'streaming' }))
    feed.session(sess('p', { type: 'block-start', index: 0, block: { type: 'text', text: '' } }))
    const mid = words(out, 'p').join()
    feed.session(sess('p', { type: 'permission-answered', requestId: 'r1', allow: true }))
    ok('world.feed.5 a pending permission outranks everything: waiting_approval with a card line, and neither a streaming status nor a new block flips it back to working until it is ANSWERED',
      mid === 'status:working,status:waiting_approval,message' && words(out, 'p').join() === `${mid},status:working`,
      words(out, 'p').join())
    ok('world.feed.6 the approval says WHAT it waits for (the tool) and nothing of the command, which could carry anything',
      out.find((e) => e.type === 'message').payload.text === 'Needs your approval: Bash')
  }

  {
    const { out, feed } = mk()
    feed.session(sess('e', { type: 'status', status: 'streaming' }))
    feed.session(sess('e', { type: 'result', ok: false, subtype: 'error_during_execution', error: 'API Error: 529 overloaded', interrupted: false }))
    const failed = out.at(-1)
    feed.session(sess('e', { type: 'result', ok: false, subtype: 'interrupted', interrupted: true }))
    feed.session(sess('e', { type: 'status', status: 'exited', exitCode: 3 }))
    feed.session(sess('e', { type: 'status', status: 'disposed' }))
    feed.session(sess('e', { type: 'status', status: 'starting' }))
    ok('world.feed.7 a failed turn is an error (with its reason), an interrupt is not, a non-zero exit is an error, a clean one is idle, and a disposed agent goes idle — and seq keeps climbing past the dispose, or the store would drop its next life',
      failed.type === 'error' && failed.payload.message === 'API Error: 529 overloaded' &&
        words(out, 'e').join() === 'status:working,error,error,status:idle,status:working' &&
        out.every((x, i) => i === 0 || x.seq === out[i - 1].seq + 1),
      words(out, 'e').join())
  }

  {
    const { out, feed } = mk()
    const token = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'
    feed.session(sess('s', { type: 'turn', turn: { id: 'm', role: 'assistant', at: 1, blocks: [
      { type: 'tool_use', id: 'c1', name: 'Bash', input: { command: `curl -H "Authorization: token ${token}" https://api.github.com/user` } },
      { type: 'thinking', text: 'x'.repeat(262) + ' ' + token + ' tail' },
      { type: 'text', text: `The key is ${token}` }] } }))
    feed.session(sess('s', { type: 'turn', turn: { id: 'u', role: 'user', at: 2, blocks: [{ type: 'tool_result', toolUseId: 'c1', content: `401 bad credentials for ${token}\nsecond line`, isError: true }] } }))
    const all = JSON.stringify(out)
    ok('world.feed.8 a token never reaches a card: scrubbed in a summary, a thought, a message and a failure\'s detail — and BEFORE the clip, so one cut in half by the clip cannot slip the pattern',
      !/ghp_/.test(all) && /redacted github token/.test(all), all.slice(0, 400))
    const res = out.find((e) => e.type === 'tool_result')
    ok('world.feed.9 a failure says why (its first line, clipped); a success says nothing of its content',
      res.payload.status === 'failed' && res.payload.detail.startsWith('401 bad credentials') && !/second line/.test(res.payload.detail))
    const { out: o2, feed: f2 } = mk()
    f2.session(sess('q', { type: 'turn', turn: { id: 'm', role: 'assistant', at: 1, blocks: [{ type: 'tool_use', id: 'c', name: 'Read', input: { file_path: '/a/b' } }] } }))
    f2.session(sess('q', { type: 'turn', turn: { id: 'u', role: 'user', at: 2, blocks: [{ type: 'tool_result', toolUseId: 'c', content: 'SECRET FILE BODY', isError: false }, { type: 'text', text: 'a person typed this' }] } }))
    ok('world.feed.10 a user\'s own words and a successful result\'s body never ride the feed', !/SECRET|person typed/.test(JSON.stringify(o2)) && o2.at(-1).payload.detail === undefined)
    const summaries = [
      ['Bash', { command: 'npm test -- auth\nmore' }, 'npm test -- auth more'],
      ['Grep', { pattern: 'refreshToken\\(' }, 'Search "refreshToken\\("'],
      ['WebFetch', { url: 'https://datatracker.ietf.org/doc/rfc9700/?x=1' }, 'Fetch datatracker.ietf.org'],
      ['Glob', { pattern: 'src/**/*.ts' }, 'Find src/**/*.ts'],
      ['mcp__x__y', { anything: 1 }, 'mcp__x__y'],
      ['Edit', {}, 'Edit']
    ]
    ok('world.feed.11 each tool is one line a person reads; a tool this does not know is its bare name, never a guess at its input',
      summaries.every(([name, input, want]) => F.toolSummary(name, input) === want), summaries.map(([n, i]) => F.toolSummary(n, i)).join(' | '))
  }

  {
    const { out, feed } = mk()
    feed.terminal({ panelId: 'T', state: 'busy' }, undefined)
    feed.terminal({ panelId: 'T', state: 'busy' }, 'claude-code')
    feed.terminal({ panelId: 'T', state: 'busy' }, 'claude-code')
    feed.terminal({ panelId: 'T', state: 'wants-you' }, 'claude-code')
    feed.terminal({ panelId: 'T', state: 'starting' }, 'claude-code')
    ok('world.feed.12 a terminal agent speaks status only — a plain shell (no agent kind) is not an agent and says nothing, a repeat changes nothing, needs-you is waiting_approval, and a CLI still booting is not live yet',
      words(out, 'T').join() === 'status:working,status:waiting_approval,status:idle' && out.every((e) => e.name === 'claude-code!'), words(out, 'T').join())
    const before = out.length
    feed.resend()
    ok('world.feed.13 resend() says every known agent\'s status again with a NEW seq (a view that just loaded is not an empty room)',
      out.length === before + 1 && out.at(-1).payload === 'idle' && out.at(-1).seq === out[before - 1].seq + 1)
    const store = [] ; const f3 = F.createWorldFeed({ emit: (e) => store.push(...e), now: () => 1, label: (id) => id, seqStart: 1_000_000 })
    f3.terminal({ panelId: 'T', state: 'busy' }, 'codex')
    ok('world.feed.14 a rebuilt feed can start its counters above the one it replaces (seqStart), the thing that lets the store hear a retry', store[0].seq === 1_000_000)
  }

  // End to end through the REAL store and the REAL liveness rule: what the room shows.
  {
    const { out, feed } = mk()
    feed.session(sess('live1', { type: 'status', status: 'streaming' }))
    feed.session(sess('live2', { type: 'status', status: 'streaming' }))
    feed.session(sess('live2', { type: 'status', status: 'ready' }))
    W.ingestAgentEvents(out)
    const live = ['live1', 'live2'].filter((id) => Z.isLiveStatus(W.getAgent(id).status))
    ok('world.feed.15 through the real store, one agent working and one idle is one robot in the room', live.join() === 'live1')
  }
}

// ── the link: main's send, its failure, and the retry ─────────────────────────
{
  const sent = []
  let loaded = true
  let throwOnEvents = false
  const reloadListeners = []
  const wc = {
    send: (channel, payload) => { if (channel === IPCC.IPC_EVENTS.WORLD_EVENTS && throwOnEvents) throw new Error('webContents destroyed'); sent.push({ channel, payload }) },
    on: (event, l) => { reloadListeners.push(l) }
  }
  let sessions = [{ id: 'k', status: 'streaming' }]
  let terminals = 0
  const link = WW.createWorldFeedLink({
    ready: () => loaded ? wc : null,
    live: () => wc,
    cwdOf: (id) => id === 'k' ? '/Users/me/work/api/' : undefined,
    sessions: () => sessions
  }, () => { terminals++ })
  const events = () => sent.filter((s) => s.channel === IPCC.IPC_EVENTS.WORLD_EVENTS).flatMap((s) => s.payload)
  link.session({ id: 'k', type: 'status', status: 'streaming' })
  ok('world.link.1 an event reaches the renderer on WORLD_EVENTS under the chat\'s folder name', events().length === 1 && events()[0].name === 'api' && link.status().state === 'live', JSON.stringify(events()))
  loaded = false
  link.session({ id: 'k', type: 'status', status: 'ready' })
  loaded = true
  ok('world.link.2 a send while the page is still loading is dropped without failing the link (it is not an error; the resend on load is how a reload catches up)', events().length === 1 && link.status().state === 'live')
  reloadListeners[0]()
  ok('world.link.3 the page finishing a load re-announces every agent\'s status', events().length === 2 && events().at(-1).payload === 'idle')

  const last = Math.max(...events().map((e) => e.seq))
  W.ingestAgentEvents(events())
  throwOnEvents = true
  link.session({ id: 'k', type: 'status', status: 'streaming' })
  const lost = link.status()
  const pushed = sent.filter((s) => s.channel === IPCC.IPC_EVENTS.WORLD_CONNECTION)
  ok('world.link.4 a feed that throws becomes a LOST connection with its reason, pushed once to the renderer — and never throws back at the agent runtime that called it',
    lost.state === 'lost' && lost.reason === 'webContents destroyed' && pushed.length === 1 && pushed[0].payload.state === 'lost')
  throwOnEvents = false
  const n = events().length
  link.session({ id: 'k', type: 'status', status: 'ready' })
  ok('world.link.5 while lost, nothing more is translated (a half-updated tracker must not keep speaking)', events().length === n)

  sessions = [{ id: 'k', status: 'streaming' }]
  const answer = link.retry()
  const after = events().slice(n)
  W.ingestAgentEvents(after)
  ok('world.link.6 retry rebuilds the feed, answers live, pushes live, asks the runtime and the PTY manager to say their agents again — and the new seqs start ABOVE the old, so the store hears them (the room is not frozen under a live banner)',
    answer.state === 'live' && link.status().state === 'live' && sent.at(-1).channel !== undefined && terminals === 1 &&
      after.length >= 1 && after.every((e) => e.seq > last) && W.getAgent('k').status === 'working',
    JSON.stringify({ last, after: after.map((e) => e.seq), status: W.getAgent('k').status }))
}

// ── polish and performance (M414) ────────────────────────────────────────────
{
  ok('world.perf.1 the world opens only on a desktop-width window', PF.WORLD_MIN_WIDTH === 900 && PF.worldFits(900) && PF.worldFits(1440) && !PF.worldFits(899) && !PF.worldFits(390))
  ok('world.perf.2 the pixel ratio is clamped into [1, 1.75] whatever the display reports, and a garbage ratio is 1',
    PF.clampDpr(3) === 1.75 && PF.clampDpr(2) === 1.75 && PF.clampDpr(1.25) === 1.25 && PF.clampDpr(0.5) === 1 && PF.clampDpr(NaN) === 1 && PF.clampDpr(-2) === 1)
  {
    // M430: the ratio governor is the quality governor's inner step (world-quality.ts); the same four rules hold of it.
    const g = Q.createQualityGovernor(2)
    const steps = []
    const feed = (fps, n = 1) => { for (let i = 0; i < n; i++) { const r = g.observe(fps); if (r !== null) steps.push(r.dpr) } }
    feed(120, 10); feed(30, 2); feed(120)           // two low windows, then a good one: a hitch, not a trend
    ok('world.perf.3 the pixel ratio does not move for a hitch — only for a SUSTAINED low frame rate', steps.length === 0 && g.dpr === 1.75)
    feed(30, 3)
    ok('world.perf.4 three low windows in a row step it down one notch', steps.join() === '1.5' && g.dpr === 1.5)
    feed(30, 60)
    ok('world.perf.5 it only ever steps DOWN (a rule that also stepped up would oscillate) and stops at 1 — through the tiers since M430',
      steps.at(-1) === 1 && g.dpr === 1 && steps.every((x, i) => i === 0 || x <= steps[i - 1]) && (feed(120, 50), g.dpr === 1), steps.join())
    const g2 = Q.createQualityGovernor(1.75); g2.observe(10); g2.observe(10); g2.gap(); const r = g2.observe(10)
    ok('world.perf.6 a stalled window (a hidden app) forgets the streak instead of counting as low', r === null && g2.dpr === 1.75)
  }
  {
    const near = (id, d) => ({ agentId: id, distance: d })
    const ids = Array.from({ length: 10 }, (_, i) => near(`a${i}`, 5 + i))
    // M417: the budget is three (the critic pass — at six the wide shot was more card than room); the
    // hysteresis checks below still run at an explicit six, the shape they were written for.
    const three = PF.cardTiers(ids, new Set())
    ok('world.perf.7 only the nearest CARD_BUDGET (three since M417) agents get a full card; the rest get a dot', PF.CARD_BUDGET === 3 && [...three].sort().join() === 'a0,a1,a2', [...three].join())
    const first = PF.cardTiers(ids, new Set(), 6)
    const again = PF.cardTiers(ids, first, 6)
    const nudged = PF.cardTiers([...ids.slice(0, 5), near('a5', 10.5), near('a6', 10)], first, 6)
    ok('world.perf.8 an unchanged ranking returns the SAME set (no re-render), and a challenger barely nearer than an incumbent does not displace it',
      again === first && nudged === first || [...nudged].sort().join() === [...first].sort().join())
    const clearly = PF.cardTiers([...ids.slice(0, 5), near('a5', 12), near('a6', 4)], first, 6)
    ok('world.perf.9 a challenger CLEARLY nearer does take a card, and the displaced agent becomes a dot', clearly.has('a6') && !clearly.has('a5') && clearly.size === 6)
    ok('world.perf.10 fewer agents than the budget all get a card', PF.cardTiers(ids.slice(0, 2), new Set()).size === 2 && PF.cardTiers([], new Set()).size === 0)
  }

  // M415. The card's badge speaks the reference's colours — WORKING green,
  // QUIET red, IDLE grey — not the 2D canvas's tones (where green is IDLE):
  // asked for by name, and a departure from world.tone.1/.2 as M414 had them.
  const styles = readFileSync(join(root, 'src/renderer/styles.css'), 'utf8')
  const card = readFileSync(join(root, 'src/renderer/world/WorldCard.tsx'), 'utf8')
  ok('world.tone.2 the tag, its pill dot and its card badge take ONE hue from data-badge (cardBadge): busy is the world\'s green, quiet and stopped its red, needs-you amber, idle grey — and nothing in the world paints from data-tone any more',
    /data-badge=\{badge\.kind\}/.test(card) && !/data-tone/.test(card) &&
      /\.world-tag\[data-badge="busy"\] \{ --world-badge: var\(--world-go\); \}/.test(styles) &&
      /\.world-tag\[data-badge="quiet"\],\s*\.world-tag\[data-badge="stopped"\] \{ --world-badge: var\(--world-stop\); \}/.test(styles) &&
      /\.world-tag\[data-badge="wants-you"\] \{ --world-badge: var\(--world-wait\); \}/.test(styles) && /\.world-tag \{ --world-badge: var\(--world-rest\); \}/.test(styles) &&
      /\.world-dot \{[^}]*background: var\(--world-badge\)/.test(styles) && /\.world-card__badge \{[^}]*color: var\(--world-badge\)/.test(styles))
  ok('world.card.glass.1 the card is frosted glass: translucent white, a backdrop blur, rounded corners and a hairline; the pill is solid white with a drop shadow; both are DOM in the card layer, the card billboarded (no Html transform mode)',
    /\.world-card \{[^}]*background: var\(--world-holo\)[^}]*\}/.test(styles) && /\.world-card \{[^}]*backdrop-filter: blur\(/.test(styles) &&
      /\.world-card \{[^}]*border-radius: var\(--r-lg\)/.test(styles) && /\.world-card \{[^}]*border: 1px solid/.test(styles) &&
      /\.world-pill \{[^}]*box-shadow: var\(--world-holo-shade\)/.test(styles) && /--world-holo:\s+rgba\(255, 255, 255, \.\d+\)/.test(styles) &&
      !/<Html [^>]*\btransform\b/.test(card) && /className="world-card__title"/.test(card) && /className="world-card__badge"/.test(card) && /recentTools\(record\)/.test(card))

  const dir = join(root, 'src/renderer/world')
  const read = (f) => readFileSync(join(dir, f), 'utf8')
  const stage = read('WorldStage.tsx'), view = read('WorldView.tsx'), robot = read('WorldRobot.tsx'), store = read('agent-world-store.ts')
  ok('world.stage.1 the empty room says one thing: "No live agents. Start one from the canvas." (not a dev flag), whether nothing has ever run or everything is idle',
    /No live agents\. Start one from the canvas\./.test(stage) && /agents === 0 \|\| live === 0/.test(stage) && !/SIMULATE_AGENTS/.test(stage))
  ok('world.stage.2 a lost feed shows its reason and a Retry that goes through the store (no view holds the bridge), disabled while it runs',
    /connection\.state === 'lost'/.test(stage) && /retryAgentWorld\(\)/.test(stage) && /disabled=\{retrying\}/.test(stage) && /role="alert"/.test(stage) &&
      /export async function retryAgentWorld\(\)/.test(store) && /world\.retry\(\)/.test(store) && !/window\.canvas/.test(stage))
  ok('world.stage.3 below the desktop width the stage mounts NO scene (no lazy load, no WebGL context), says why, and offers the way back — live through a resize',
    /fits \? \(/.test(stage) && /worldFits\(window\.innerWidth\)/.test(stage) && /addEventListener\('resize'/.test(stage) && /The world view needs a wider window/.test(stage) &&
      /onClick=\{\(\) => setWorldOn\(false\)\}>Back to canvas/.test(stage) && /<WorldView /.test(stage.slice(stage.indexOf('fits ? ('), stage.indexOf(') : (', stage.indexOf('fits ? (')))))
  ok('world.stage.4 prefers-reduced-motion is a 120ms cross-fade, live: the stagger is dropped and a robot that turns live appears at once',
    /createWorldTransition\(on \? 1 : 0, reduced \? REDUCED_TRANSITION_MS : WORLD_TRANSITION_MS, \{ reduced \}\)/.test(stage) && /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/.test(stage) && /addEventListener\('change'/.test(stage) &&
      /reduced \? 0 : pops\[i\]!/.test(view) && /reducedRef\.current \? 1 : easeInOutCubic/.test(robot))
  ok('world.perf.11 the scene draws at the ratio the quality governor reports (the Canvas\'s dpr PROP — M430), and ranks cards by the camera four times a second, as many as the tier allows — a far agent wears the pill alone (its dot carries the state) in the same Html element, except one waiting on a person or picked by one (M422), whose card is never a dot',
    /dpr=\{dpr\}/.test(view) && /<QualityGovernor onDpr=\{setDpr\} bloom=\{bloom\} \/>/.test(view) && /<CardBudget stations=\{live\} max=\{tierPlan\.cards\} /.test(view) && /t - last\.current < 0\.25/.test(view) &&
      /compact=\{leftAt\.has\(station\.agentId\) \|\| \(full !== null && !full\.has\(station\.agentId\)\)\}/.test(view) && /className="world-dot"/.test(card) && /!full \? null : \(/.test(card) && /const full = !compact \|\| waiting \|\| picked/.test(card) && /const tools = full && !waiting \? recentTools\(record\) : \[\]/.test(card))
}

// ── wiring: every hook is a second reader, placed AFTER what it observes ─────
{
  const text = (f) => readFileSync(join(root, f), 'utf8')
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const rt = strip(text('src/main/bootstrap/agent-runtime.ts'))
  const sendAt = rt.indexOf('webContents.send(IPC_EVENTS.AGENT_EVENT, event)'), hookAt = rt.indexOf('state.worldFeed?.session(event)')
  const pty = strip(text('src/main/pty-manager.ts'))
  const ptySend = pty.indexOf('target.send(channel, payload)'), ptyHook = pty.indexOf('this.onAgentState(update, this.sessions.get(update.panelId)?.agent)')
  const idx = strip(text('src/main/index.ts'))
  ok('world.wire.1 the agent runtime hands each event to the feed AFTER the sends it already made — the runtime\'s order and timing are not changed, and the feed is a second reader',
    sendAt > 0 && hookAt > sendAt && /state\.presence\?\.agentEvent\(event\)/.test(rt.slice(0, sendAt)))
  ok('world.wire.2 the PTY manager hands each agent:state to its observer AFTER the send, inside a try/catch that swallows a throw — an agent state is never delayed or lost to the feed',
    ptySend > 0 && ptyHook > ptySend && /try \{ this\.onAgentState/.test(pty) && /catch \{/.test(pty.slice(ptyHook, ptyHook + 200)) &&
      /if \(target && !target\.isDestroyed\(\)\) target\.send\(channel, payload\)/.test(pty))
  ok('world.wire.3 main builds the feed through MainState (read at use), points the PTY observer at it, and registers the status and retry doors',
    /state\.worldFeed = createWorldFeedWiring\(state, \(\) => stores\.ptyManager\.resendStates\(\)\)/.test(idx) &&
      // M701 re-pin: the observer is one slot and now serves the local event
      // log too, so it is a block; the feed is still its FIRST reader, read at use.
      /stores\.ptyManager\.onAgentState = \(update, agent\) => \{\s*state\.worldFeed\?\.terminal\(update, agent\)/.test(idx) &&
      /status: \(\) => state\.worldFeed\?\.status\(\)/.test(idx) && /ipcMain\.handle\(IPC\.WORLD_RETRY/.test(text('src/main/ipc.ts')) && /ipcMain\.handle\(IPC\.WORLD_STATUS/.test(text('src/main/ipc.ts')))
  ok('world.wire.4 SIMULATE_AGENTS still works beside the real feed — the simulator is untouched and still gated on its own flag in main\'s env',
    /SIMULATE_AGENTS !== 'true'/.test(text('src/main/bootstrap/world-sim-wiring.ts')) && /worldSim = startWorldSimWiring\(state\)/.test(idx))
  ok('world.wire.5 the channels are declared once and carried by the bridge: WORLD_CONNECTION as an event, WORLD_STATUS and WORLD_RETRY as invokes, and the project index lists them',
    IPCC.IPC_EVENTS.WORLD_CONNECTION === 'world:connection' && IPCC.IPC.WORLD_STATUS === 'world:status' && IPCC.IPC.WORLD_RETRY === 'world:retry' &&
      ['world:events', 'world:connection', 'world:status', 'world:retry'].every((ch) => new RegExp(`(^|\\s)${ch}(\\s|$)`).test(text('CLAUDE.md'))) && /IPC_EVENTS\.WORLD_CONNECTION/.test(text('src/preload/index.ts')) && /IPC\.WORLD_RETRY/.test(text('src/preload/index.ts')))
}

// ── the studio (M416): the platform, the set dressing, the camera, the ask pill, the chrome ──
{
  const text = (f) => readFileSync(join(root, 'src/renderer/world', f), 'utf8')
  const code = (f) => text(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const rosterOf = (n) => Array.from({ length: n }, (_, i) => ({ agentId: `s${i}`, name: `Agent ${i}` }))

  // The platform is big enough for ANY roster: a desk, the robot standing behind it and a table seat all sit inside it with the margin to spare.
  const sizes = [0, 1, 2, 3, 4, 9, 14, 25]
  const fits = sizes.map((n) => {
    const plan = Z.stationPlan(rosterOf(n))
    const half = SET.slabHalf(plan.arcRadius)
    let worst = Infinity
    for (const st of plan.stations.values()) {
      for (const slot of [st.desk, st.home, st.seat]) if (slot) worst = Math.min(worst, half - Math.max(Math.abs(slot.x), Math.abs(slot.z)))
    }
    return { n, half, worst }
  })
  ok('world.set.slab.1 the platform holds every desk, the robot behind it and every table seat, with the margin to spare, for any roster — and it only grows with the ring (a ring wider than its slab walks robots off the edge)',
    fits.every((f) => f.worst >= SET.SLAB.margin - 1e-6) && fits.every((f, i) => i === 0 || f.half >= fits[i - 1].half), JSON.stringify(fits.map((f) => [f.n, +f.half.toFixed(2), +f.worst.toFixed(2)])))

  // The props live in the corners the ring never reaches, at every size.
  const propsClear = sizes.every((n) => {
    const plan = Z.stationPlan(rosterOf(n))
    const half = SET.slabHalf(plan.arcRadius)
    const spots = [SET.boardSpot(half), ...SET.stoolSpots(half)]
    const taken = [...plan.stations.values()].flatMap((st) => [st.desk, st.home].filter(Boolean))
    return spots.every((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) <= half - 0.8 && taken.every((t) => Math.hypot(p.x - t.x, p.z - t.z) > 1.5))
  })
  ok('world.set.props.1 the whiteboard and the four stools stand on the platform and clear of every desk and robot for rosters of 0 to 25 — including the rosters that wrap most of the way round the table — and there are exactly four stools',
    propsClear && SET.stoolSpots(9).length === 4)

  // The trim: a closed rounded-rectangle outline, laid only on the slab's FLAT top, and bands built from it that index real vertices.
  const path = SET.roundedRectPath(5, 4, 1.1)
  const pathOk = path.length > 20 && path.every(([x, z]) => Math.abs(x) <= 5 + 1e-9 && Math.abs(z) <= 4 + 1e-9) &&
    path.every((p, i) => { const q = path[(i + 1) % path.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6 })
  const prof = SET.glowProfile(0.8, 0.2)
  const band = SET.bandBuffers(path, prof.offsets, prof.alphas, 0.01)
  const m = prof.offsets.length
  ok('world.set.trim.1 the trim outline is a closed rounded rectangle (no repeated point — a repeat has no tangent), and its glow band is a strip whose every index names a vertex, one alpha per vertex, alphas in [0,1]',
    pathOk && band.positions.length === path.length * m * 3 && band.alphas.length === path.length * m && band.index.length === path.length * (m - 1) * 6 &&
      Math.max(...band.index) === path.length * m - 1 && band.alphas.every((a) => a >= 0 && a <= 1) && SET.roundedRectPath(1, 1, 5).every(([x, z]) => Math.abs(x) <= 1 && Math.abs(z) <= 1) &&
      // a square whose radius is its half-extent still produces points that are all distinct
      SET.roundedRectPath(1, 1, 1).every((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-6),
    `path ${path.length} band ${band.positions.length / 3}v`)
  ok('world.set.trim.2 the glow reaches further INWARD (the flat top) than outward (the lip), peaks at the line and fades to nothing at both ends — and the whole band stays on the flat part of a RoundedBox top, inset past its corner radius (a band over the curve hangs in the air)',
    prof.offsets[0] === -0.8 && prof.offsets.at(-1) === 0.2 && prof.alphas[0] === 0 && prof.alphas.at(-1) === 0 && prof.offsets.every((o, i) => i === 0 || o > prof.offsets[i - 1]) &&
      Math.max(...prof.alphas) === 1 && prof.alphas[prof.offsets.indexOf(0)] === 1 &&
      SET.TRIM.inset - SET.TRIM.glowOut >= SET.SLAB.radius - 1e-9 && SET.TRIM.inset - SET.TRIM.half >= SET.SLAB.radius && SET.SLAB.radius <= SET.SLAB.thickness / 2 &&
      SET.trimPath(5.8).every(([x, z]) => Math.abs(x) <= SET.slabHalf(5.8) - SET.TRIM.inset + 1e-9 && Math.abs(z) <= SET.slabHalf(5.8) - SET.TRIM.inset + 1e-9))

  // M423: the cubes are retired — the file tiles (world-structure.ts, world.tiles.*) took their place
  // in the sky with a file behind each one. world.set.cubes.1 is retired with them, not renumbered.
  ok('world.set.cubes.retired the decorative cube clusters are gone from the room and the palette — every object in the sky is now a file',
    SET.CUBE_CLUSTERS === undefined && SET.cubeField === undefined && PAL.STUDIO.cubes === undefined)

  // The camera: a corner view looking down, never under the floor, never straight down, and the buttons only move it along its own line.
  const pose = SET.isoPose(5.8)
  const dist = Math.hypot(pose.x - SET.ORBIT_TARGET.x, pose.y - SET.ORBIT_TARGET.y, pose.z - SET.ORBIT_TARGET.z)
  const polar = Math.acos((pose.y - SET.ORBIT_TARGET.y) / dist)
  const lowestEye = sizes.map((n) => SET.ORBIT_TARGET.y + SET.viewDistance(Z.stationPlan(rosterOf(n)).arcRadius) * Math.cos(SET.VIEW.maxPolar))
  const near = SET.dollyBy(pose, SET.ORBIT_TARGET, 0.5, 4, 100)
  const clamped = [SET.dollyBy(pose, SET.ORBIT_TARGET, 0.0001, 4, 100), SET.dollyBy(pose, SET.ORBIT_TARGET, 1000, 4, 100)]
  const cross = (v) => Math.hypot(v.x - SET.ORBIT_TARGET.x, v.y - SET.ORBIT_TARGET.y, v.z - SET.ORBIT_TARGET.z)
  ok('world.set.cam.1 the opening camera is a corner view at the declared polar angle (inside the limits, well short of the horizon), its lowest orbit stays above the floor for every roster, a dolly step stays on the line to the target and inside [min, max], and a glide eases 0 to 1 monotonically',
    Math.abs(polar - SET.VIEW.polar) < 1e-9 && SET.VIEW.minPolar < SET.VIEW.polar && SET.VIEW.polar < SET.VIEW.maxPolar && SET.VIEW.maxPolar <= Math.PI / 2 - 0.15 &&
      Math.abs(Math.atan2(pose.x, pose.z) - SET.VIEW.azimuth) < 1e-9 && lowestEye.every((y) => y > 0.3) &&
      Math.abs(cross(near) - dist / 2) < 1e-9 && Math.abs(near.y / dist - 0.5 * pose.y / dist) < 1e9 && Math.abs(cross(clamped[0]) - 4) < 1e-9 && Math.abs(cross(clamped[1]) - 100) < 1e-9 &&
      SET.glide(0, 700) === 0 && SET.glide(700, 700) === 1 && SET.glide(900, 700) === 1 && SET.glide(5, 0) === 1 &&
      [0.1, 0.3, 0.5, 0.7, 0.9].every((u, i, a) => i === 0 || SET.glide(u * 700, 700) > SET.glide(a[i - 1] * 700, 700)) && SET.ZOOM_STEP > 0 && SET.ZOOM_STEP < 1,
    `polar=${polar.toFixed(3)} dist=${dist.toFixed(1)}`)

  // "Ask your team": a message from a pseudo-agent in the SAME store, never live, so it has no robot and never moves the roster.
  ok('world.ask.1 a request is trimmed, its whitespace runs one space, cut at ASK_MAX; nothing at all is no request',
    SET.askText('  fix   the\n\tbuild  ') === 'fix the build' && SET.askText('   \n ') === null && SET.askText('') === null && SET.askText('x'.repeat(SET.ASK_MAX + 50)).length === SET.ASK_MAX)
  const before = W.getAgentIds().length
  const okA = W.postTeamAsk('  Audit   the auth paths ', 5000)
  const okB = W.postTeamAsk('second request', 6000)
  const empty = W.postTeamAsk('   ', 7000)
  const rec = W.getAgent(SET.ASK_AGENT_ID)
  const ev0 = SET.askEvent('x', 3, 9)
  ok('world.ask.2 posting writes message events into the event store under ONE pseudo-agent with its own strictly rising seq — the contract accepts them, an empty request writes nothing and spends no seq, and the pseudo-agent is never live so it never gets a robot or a legend entry',
    okA === true && okB === true && empty === false && W.getAgentIds().length === before + 1 && rec !== undefined && rec.events.length === 2 &&
      rec.events[0].seq + 1 === rec.events[1].seq && rec.events.every((e) => e.type === 'message' && e.agentId === SET.ASK_AGENT_ID) && rec.name === SET.ASK_NAME &&
      rec.events[0].payload.text === 'Audit the auth paths' && C.isAgentEvent(ev0) && SET.askEvent('  ', 1, 1) === null &&
      Z.isLiveStatus(rec.status) === false && rec.status === 'idle')
  ok('world.ask.3 the whiteboard says the LATEST request with when it was posted, and before any it says what the board is for',
    SET.boardCard(rec).body === 'second request' && SET.boardCard(rec).stamp === 6000 && SET.boardCard(rec).title === 'Request' &&
      SET.boardCard(undefined).stamp === null && SET.boardCard(undefined).title === 'Board' && SET.boardCard({ events: [] }).stamp === null &&
      SET.boardCard({ events: [{ agentId: 'a', seq: 1, ts: 1, type: 'thought', payload: { text: 'hm' } }] }).stamp === null)

  // The legend: the live agents, in roster order, in the colour their robot wears.
  // M417: the dot is the robot's shell exactly (the palette is candy already; candyHex is gone with
  // the presence hash it corrected), read over the same first-seen order the robots read.
  const legendRoster = rosterOf(11)
  const legendOrder = ['early', ...legendRoster.map((a) => a.agentId)]
  const legend = SET.legendEntries(legendRoster, legendOrder)
  ok('world.legend.1 the legend names the first LEGEND_MAX live agents in roster order, each dot the colour its robot wears (agentTint over the store\'s first-seen order, not the live roster\'s), and says how many more there were',
    legend.shown.length === SET.LEGEND_MAX && legend.more === 3 && legend.shown[0].agentId === 's0' && legend.shown.every((e) => e.color === Z.agentTint(e.agentId, legendOrder)) &&
      legend.shown[0].color === PAL.ROBOT_TINTS[1] && SET.legendEntries([], []).shown.length === 0 && SET.legendEntries(rosterOf(3), legendOrder).more === 0 && SET.candyHex === undefined)

  // The chrome: DOM only, wired to the camera and the store, and honest about what the pill does.
  const chrome = code('WorldChrome.tsx'), chromeRaw = text('WorldChrome.tsx'), view = code('WorldView.tsx')
  ok('world.chrome.1 the overlay is plain DOM (no three, fiber or drei — it is not in the scene\'s importer set), reads the LIVE roster for its legend, SENDS through Canvas\'s door to a named addressee (M422: the picked robot, the only one that can take it, or the picker\'s), writes the board only after a send went, says what came back, and every control has a name',
    !/from '(?:three|@react-three\/[^']*)/.test(chrome) && /useRoster\(\)/.test(chrome) && /legendEntries\(roster, order\)/.test(chrome) && /useAgentIds\(\)/.test(chrome) &&
      /actions\.send\(target, text\)\.then\(\(refusal\) =>/.test(chrome) && /if \(refusal !== null\) \{ say\(\{ ok: false/.test(chrome) && /postTeamAsk\(`\$\{name\}: \$\{text\}`\)/.test(chrome) &&
      chrome.indexOf('postTeamAsk(`') > chrome.indexOf('if (refusal !== null)') && /askTarget\(picked, /.test(chrome) && /aria-label="Send to"/.test(chrome) && /aria-label="Ask your team"/.test(chrome) && /aria-label="Zoom in"/.test(chrome) && /aria-label="Zoom out"/.test(chrome) &&
      /camera\.current\?\.fit\(\)/.test(chrome) && /camera\.current\?\.zoom\(1\)/.test(chrome) && /camera\.current\?\.zoom\(-1\)/.test(chrome) && />Fit room</.test(chrome) &&
      /role="status"/.test(chrome) && /event\.key !== 'Escape'/.test(chrome) && /event\.stopPropagation\(\)/.test(chrome) && !/window\.canvas/.test(chromeRaw))
  ok('world.chrome.2 the chrome sits over the card layer (later in the DOM), and the camera buttons reach the rig through ONE CameraApi ref the rig fills and clears',
    view.indexOf('className="world-view__cards"') > 0 && view.indexOf('<WorldChrome camera={camera} />') > view.indexOf('className="world-view__cards"') &&
      /api\.current = \{/.test(view) && /return \(\) => \{ api\.current = null \}/.test(view) && /api=\{camera\}/.test(view))
  const stageLook = code('WorldPlatform.tsx')
  ok('world.studio.1 the canvas is a lit studio: ACES tone mapping and NOT `flat`, percentage-closer shadows (three r186 removed PCFSoft — `true` and "soft" log a warning and fall back), a key light that casts into a shadow camera sized to the room, the studio ground as the background, the capped pixel ratio and no contact-shadow pass',
    /toneMapping: THREE\.ACESFilmicToneMapping/.test(view) && !/<Canvas[^>]*\bflat\b/.test(view) && /shadows="percentage"/.test(view) && !/shadows=\{true\}|shadows="soft"|<Canvas[^>]*\bshadows\s/.test(view) &&
      /<directionalLight\s[^>]*castShadow/.test(view.replace(/\s+/g, ' ')) && /cam\.updateProjectionMatrix\(\)/.test(view) &&       /<color attach="background" args=\{\[ground\]\} \/>/.test(view) && /new THREE\.Color\(NIGHT\.ground\)/.test(view) &&
      PAL.NIGHT.ground === '#0b0d12' && PAL.STUDIO === PAL.NIGHT && /dpr=\{dpr\}/.test(view) && Q.worldDpr(Infinity, 3, Q.qualityPlan('full')) === PF.DPR_MAX && !/ContactShadows/.test(view) && /info\.autoReset = false/.test(view) &&
      /maxPolarAngle=\{VIEW\.maxPolar\}/.test(view) && /minPolarAngle=\{VIEW\.minPolar\}/.test(view))
  ok('world.studio.2 the platform is a drei RoundedBox, and its trim is two unlit bands on its top: a bright core and a NORMALLY-blended halo (additive over a pale slab clips to white and the glow vanishes), neither tone-mapped, laid above the slab\'s top (y = 0, the floor)',
    /<RoundedBox args=\{\[half \* 2, SLAB\.thickness, half \* 2\]\}/.test(stageLook) && /castShadow receiveShadow/.test(stageLook) && !/AdditiveBlending/.test(stageLook) &&
      (stageLook.match(/toneMapped=\{false\}/g) ?? []).length >= 2 && /vertexColors transparent/.test(stageLook) && /depthWrite=\{false\}/.test(stageLook) && /position=\{\[0, -SLAB\.thickness \/ 2, 0\]\}/.test(stageLook) &&
      /y=\{0\.012\}/.test(stageLook))
  const robotSrc = code('WorldRobot.tsx'), officeSrc = code('WorldOffice.tsx'), propsSrc = code('WorldProps.tsx')
  // M433: the desks' bodies and the stools are instanced — each instanced mesh casts as one; a robot's six casters keep their marks (the LOD only lifts them far off).
  ok('world.studio.3 everything that stands in the room casts a shadow — each robot body part, the desk bodies (one instanced mesh, M433), the table, the stools (instanced) and the board — and the floating file tiles do NOT (M423, as the cubes they replaced: they float high and bob, and a moving shadow would cost a pass for nothing) — the terraces cast and take one',
    (robotSrc.match(/ castShadow[ />]/g) ?? []).length === 6 && /m\.castShadow = true\s*m\.receiveShadow = true/.test(officeSrc) && (officeSrc.match(/ castShadow[ />]/g) ?? []).length >= 2 &&
      /<instancedMesh ref=\{seats\}[^>]*castShadow receiveShadow \/>/.test(propsSrc) && /<instancedMesh ref=\{legs\}[^>]*castShadow \/>/.test(propsSrc) && (propsSrc.match(/ castShadow[ />]/g) ?? []).length >= 5 && /<mesh geometry=\{geometry\} receiveShadow castShadow>/.test(code('WorldStructure.tsx')) && !/<Tile[\s\S]{0,400}castShadow/.test(code('WorldStructure.tsx').slice(code('WorldStructure.tsx').indexOf('function Tile('), code('WorldStructure.tsx').indexOf('function headOf('))))
  ok('world.studio.4 the table is a black clearcoat plate with the robots\' RoomEnvironment on THIS material (never scene.environment), a cyan edge line in the same TrimLine as the platform, and no \'DESK 01\' (M423: a desk number named nothing; the terraces name the tasks)',
    /<meshPhysicalMaterial color=\{STUDIO\.tableTop\}[^>]*clearcoat=\{1\}[^>]*envMap=\{env\}/.test(officeSrc) && /studioEnv\(gl\)/.test(officeSrc) && /<TrimLine path=\{line\}/.test(officeSrc) &&
      !/DESK 01/.test(officeSrc) && !/ZoneLabel/.test(officeSrc) && !/\.environment\s*=/.test(officeSrc) && PAL.STUDIO.tableTop === '#07080b')
  const rigAt = view.indexOf('if (atRest && g && c)'), handBackAt = view.indexOf('if (c && !c.enabled)')
  ok('world.rig.1 a Fit-room or zoom glide runs BEFORE the rig\'s hand-back at rest and disables the controls while it writes the camera — the hand-back snaps the camera to the rest pose whenever the controls are off, so a glide that ran after it would be undone on its first frame — and a move to or from the canvas ends the glide',
    rigAt > 0 && handBackAt > rigAt && /if \(!atRest\) gliding\.current = null/.test(view) && /c\.enabled = false\n\s*const at = mix/.test(view) && /gliding\.current = null\n\s*c\.enabled = true\n\s*c\.update\(\)/.test(view) &&
      // M705: Fit frames the robots standing now (framedPose), aimed at their middle, through the same glide.
      /begin\(framedPose\(points, arc\.current, [^)]*\), centre\), centre, FIT_MS\)/.test(view))
}

// ── the critic pass against the cortxos references (M417) ────────────────────
// What a fresh look at the wide shot (vs docs/reference/cortxos-1.png) and the
// close-up (vs cortxos-5.png) found, each as the rule that fixes it. The scored
// table is docs/build-log/m417-critic-pass.md.
{
  const text = (f) => readFileSync(join(root, f), 'utf8')
  const code = (f) => text(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const { execFileSync } = require('node:child_process')
  let tracked = null
  try { tracked = execFileSync('git', ['ls-files', 'docs/reference/'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean) } catch { tracked = null }
  const frames = [1, 2, 3, 4, 5].map((n) => `docs/reference/cortxos-${n}.png`)
  const logPath = 'docs/build-log/m417-critic-pass.md'
  const log = existsSync(join(root, logPath)) ? text(logPath) : ''
  ok('world.critic.reference.1 the five cortxos look references exist AND are tracked (a reference only on the author\'s disk is one a fresh-context critic cannot have), and the M417 log scores the wide shot against cortxos-1 and the close-up against cortxos-5',
    tracked !== null && frames.every((f) => existsSync(join(root, f)) && tracked.includes(f)) &&
      /cortxos-1\.png/.test(log) && /cortxos-5\.png/.test(log) && /^\| *Gap *\|/m.test(log) && (log.match(/^\| [^|\n]+\| *[0-5] *→ *[0-5] *\|/gm) ?? []).length >= 10,
    JSON.stringify({ tracked: tracked && tracked.length, log: log.length > 0 }))

  // Cards dominated the wide shot: fewer of them (world.perf.7), and drawn at their robot's scale.
  const scales = [0, 20, 60, 68.2, 90, 110, 400].map(PF.cardScale)
  ok('world.critic.card.1 a card is full size while its robot is near (≥ CARD_FULL_PX_PER_UNIT on screen), shrinks with it as the camera pulls back, never below CARD_MIN_SCALE, and a garbage reading is the smallest card, not a NaN',
    PF.CARD_FULL_PX_PER_UNIT === 110 && PF.CARD_MIN_SCALE === 0.72 && PF.cardScale(110) === 1 && PF.cardScale(400) === 1 && PF.cardScale(20) === 0.72 &&
      Math.abs(PF.cardScale(88) - 0.8) < 1e-9 && scales.every((k, i) => i === 0 || k >= scales[i - 1]) && PF.cardScale(NaN) === 0.72 && PF.cardScale(-1) === 0.72,
    scales.map((k) => k.toFixed(2)).join())
  const card = code('src/renderer/world/WorldCard.tsx'), styles = text('src/renderer/styles.css')
  ok('world.critic.card.2 WorldCard writes --world-scale from cardScale over the SAME pixels-per-unit as the reach, only when it moves by a hundredth, onto a frame that scales from the card\'s top-left — the card itself keeps its bottom hinge for the stand-up',
    /cardScale\(perUnit\)/.test(card) && /const px = Math\.round\(REACH_UNITS \* perUnit \+ REACH_GAP_PX\)/.test(card) && /setProperty\('--world-scale'/.test(card) && /k !== scaled\.current/.test(card) &&
      /className="world-card-frame">\s*<div ref=\{card\} className="world-card">/.test(card) &&
      /\.world-card-frame \{[^}]*left: var\(--world-reach\)[^}]*transform: scale\(var\(--world-scale\)\); transform-origin: 0 0;/.test(styles) &&
      /\.world-card \{[^}]*position: relative;[^}]*transform-origin: 50% 100%;/.test(styles) && !/\.world-card \{[^}]*left: var\(--world-reach\)/.test(styles))

  // A robot leaving the desks vanished between two frames.
  const T0 = T.leavePose(0), Tend = T.leavePose(T.LEAVE_MS), hop = T.leavePose(T.LEAVE_MS * 0.1)
  const curve = Array.from({ length: 41 }, (_, i) => T.leavePose((T.LEAVE_MS * i) / 40))
  ok('world.critic.leave.1 a leave is a small farewell hop (above the floor, full size) and then an accelerating sink through it as the figure shrinks — standing at 0, gone and past its own height below the floor at LEAVE_MS, never growing back on the way, and over at once under reduced motion; the card fades on a straighter, earlier line than the body so it never drops in the last frames',
    T0.scale === 1 && T0.sink === 0 && !T0.done && hop.scale === 1 && hop.sink < 0 && Tend.done && Tend.scale === 0 && T.LEAVE_SINK > 1.55 &&
      curve.every((p, i) => i === 0 || p.scale <= curve[i - 1].scale) && curve.slice(10).every((p, i, a) => i === 0 || p.sink >= a[i - 1].sink) &&
      T.leavePose(10, 0).done && T.leavePose(10, 0).scale === 0 && T.LEAVE_MS >= 600 && T.LEAVE_MS <= 1200 &&
      // The card fades on its own, earlier line — gone (pop 0.45 is cardStand's zero) by two thirds in, while the body still stands half-sunk.
      T0.card === 1 && curve.every((p, i) => i === 0 || p.card <= curve[i - 1].card) && T.leavePose(T.LEAVE_MS * 0.65).card <= 0.45 + 1e-9 &&
      T.leavePose(T.LEAVE_MS * 0.65).scale > 0.75 && T.leavePose(T.LEAVE_MS * 0.4).card < 0.9 && Tend.card === 0)
  const st = (id) => ({ agentId: id })
  const A = st('a'), B = st('b'), C2 = st('c')
  const none = new Map()
  const one = T.settleLeavers(none, [A, B, C2], [A, C2], 1000)
  const same = T.settleLeavers(one, [A, C2], [A, C2], 1200)
  const back = T.settleLeavers(one, [A, C2], [A, B, C2], 1300)
  const over = T.settleLeavers(one, [A, C2], [A, C2], 1000 + T.LEAVE_MS)
  ok('world.critic.leave.2 settleLeavers starts a leave for each agent that dropped out of the roster, keeps its last station and when it left, returns the SAME map when nothing moved (a render-time derive must settle), ends a leave when the agent is back or the leave is over, and holds nobody at a span of 0',
    one.size === 1 && one.get('b').station === B && one.get('b').at === 1000 && T.settleLeavers(none, [A], [A], 5) === none && same === one &&
      back.size === 0 && over.size === 0 && T.settleLeavers(none, [A, B], [A], 7, 0).size === 0 && T.settleLeavers(one, [A, C2], [C2], 1100).get('b').at === 1000 && T.settleLeavers(one, [A, C2], [C2], 1100).get('a').at === 1100)
  const view = code('src/renderer/world/WorldView.tsx'), robot = code('src/renderer/world/WorldRobot.tsx'), office = code('src/renderer/world/WorldOffice.tsx')
  ok('world.critic.leave.3 the leave is wired so it cannot remount and the room holds still: WorldView derives the leavers DURING render from the live roster (an effect would commit the unmount first), plans the room over the roster WITH the leavers so nothing re-flows until a leave is over, renders every robot and desk from ONE keyed array, ranks cards over the live alone, and the robot fades the card on the leave\'s card line while it shrinks and sinks `bob` (not `placer`, which carries the card), keeping the card it had',
    /if \(track\.roster !== roster\) \{\s*current = \{ roster, leaving: settleLeavers\(/.test(view) && /setTrack\(current\)/.test(view) && /stationPlan\(held, \(id\) => groups\.get\(id\) \?\? null\)/.test(view) && /heldRoster\(roster, leavers\)/.test(view) &&
      (view.match(/<WorldRobot /g) ?? []).length === 1 && /stations\.map\(\(station\) => \(\s*<WorldRobot /.test(view) && /<CardBudget stations=\{live\}/.test(view) && /leftAt=\{leftAt\.get\(station\.agentId\) \?\? null\}/.test(view) &&
      /pop\.current = shown \* \(leave\?\.card \?\? 1\)/.test(robot) && /const body = shown \* \(leave\?\.scale \?\? 1\)/.test(robot) && /bob\.current\.position\.y = -\(leave\?\.sink \?\? 0\)/.test(robot) && /if \(leftAt === null\) cardless\.current = compact/.test(robot) &&
      /compact=\{cardless\.current\}/.test(robot) && (office.match(/<Desk /g) ?? []).length === 1 && /leftAt=\{leftAt\.get\(station\.agentId\) \?\? null\}/.test(office) && /leavePose\(performance\.now\(\) - leaving\.current/.test(office))

  // The zone sign was the loudest thing in the wide shot.
  const props = code('src/renderer/world/WorldProps.tsx')
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).reduce((a, b) => a + b, 0) / 3
  const structSrc = code('src/renderer/world/WorldStructure.tsx')
  // M705 changed this rule on purpose: grey letters with a pale halo read at about 2:1 on the night
  // room's dark terraces (the M448 room the M417 rule predates). The sign is still small and letter-spaced.
  ok('world.critic.label.1 the room\'s signs are small letter-spaced labels that read on the night floor (M705): ink on a near-white plate sized to the words, the progress line in a mid grey, and a sprite that grows only to hold a readable height (SIGN_MIN_PX), never past SIGN_MAX_GROW',
    /ctx\.letterSpacing = '6px'/.test(structSrc) && /ctx\.fillStyle = 'rgba\(244, 246, 249, 0\.94\)'/.test(structSrc) && /ctx\.roundRect\(\(W - plateW\) \/ 2/.test(structSrc) && /ctx\.fillStyle = STUDIO\.ink/.test(structSrc) &&
      !/strokeText/.test(structSrc) && /const SIGN_MIN_PX = \d+/.test(structSrc) && /const SIGN_MAX_GROW = [\d.]+/.test(structSrc) && (structSrc.match(/<Sign texture=/g) ?? []).length === 2 && !/<sprite position=/.test(structSrc) &&
      lum(PAL.STUDIO.ink) < 60)

  // The shell takes the palette's colour as it is: a saturation push turns the white and graphite robots into colours.
  ok('world.critic.shell.1 the shell is the one neutral, taken as is — no HSL push — and the chest light is the identity tint; the robot, its desk screen and its legend dot all read the store\'s first-seen order',
    /color: new THREE\.Color\(SHELL\), roughness: 0\.34/.test(robot) && /emissive: new THREE\.Color\(tint\)/.test(robot) && !/setHSL/.test(robot) && /agentTint\(agentId, getAgentIds\(\)\)/.test(robot) && /agentTint\(station\.agentId, getAgentIds\(\)\)/.test(office))
}

// ── M420: the bloom ──────────────────────────────────────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const text = (f) => readFileSync(join(dir, f), 'utf8')
  const code = (f) => text(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const { execFileSync } = require('node:child_process')
  const grep = (args) => { try { return execFileSync('grep', args, { encoding: 'utf8' }).trim().split('\n').filter(Boolean) } catch { return [] } }
  const bloom = code('WorldBloom.tsx'), view = code('WorldView.tsx'), platform = code('WorldPlatform.tsx'), robot = code('WorldRobot.tsx'), props = code('WorldProps.tsx')

  const importers = grep(['-rl', "from 'postprocessing'", join(root, 'src')]).map((x) => x.replace(join(root, 'src/'), '')).sort()
  ok('world.bloom.door.1 `postprocessing` has exactly two importers — the diorama\'s door and the world\'s composer — both reached only through a lazy() chain, and the wrapper `@react-three/postprocessing` is imported by nobody (its peer range already cost a fiber bump once)',
    importers.join() === ['renderer/orchestration/orchestration-bloom.tsx', 'renderer/world/WorldBloom.tsx'].join() &&
      grep(['-rn', "@react-three/postprocessing", join(root, 'src')]).filter((l) => /from '@react-three\/postprocessing'/.test(l)).length === 0,
    importers.join())
  const bloomImports = grep(['-rnE', "from '(\\./|(@renderer/)?world/)?(\\./)?WorldBloom'", join(root, 'src')])
  ok('world.bloom.door.2 WorldBloom is imported by WorldView alone — and WorldView is itself behind the stage\'s lazy() (world.door.2) — so the composer rides three.js\'s deferred chunk; the pure settings module imports neither three nor the library',
    bloomImports.length === 1 && /world\/WorldView\.tsx/.test(bloomImports[0]) &&
      !/from '(three|postprocessing|@react-three\/[^']+)/.test(code('world-bloom.ts')) &&
      // Outside the agent store's import graph: an HMR edit of anything in that graph re-instantiates the STORE (M416), so tuning the bloom would empty the roster.
      !/world-bloom/.test(text('agent-world-store.ts')) && !/world-bloom/.test(text('world-set.ts')) && !/world-bloom/.test(text('world-scene.ts')))

  ok('world.bloom.frame.1 the composer takes the frame at priority 1 and gives it back on unmount (that handover IS the bloom-off fallback), never from a requestAnimationFrame of its own; HalfFloat, or an 8-bit buffer clamps at 1.0 and a threshold selects nothing',
    /useFrame\(\(_, delta\) => composer\.render\(delta\), 1\)/.test(bloom) && !/requestAnimationFrame/.test(bloom) && /frameBufferType: THREE\.HalfFloatType/.test(bloom))
  const tm = bloom.indexOf('new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })'), bl = bloom.indexOf('new BloomEffect(')
  ok('world.bloom.order.1 ACES comes BEFORE the bloom in the one pass (bloom reads the pass\'s HDR input whatever the order, and adds its glow over a picture that already has the studio\'s look — bloom first re-maps the glow to a white line), the edge filter is its own later pass, and the renderer\'s own tone mapping is untouched',
    tm > 0 && bl > tm && /new EffectPass\(camera, new FXAAEffect\(\)\)/.test(bloom) && !/toneMapping\s*=/.test(bloom) && !/NoToneMapping/.test(bloom))
  ok('world.bloom.resize.1 the composer resizes on a pixel-ratio change as well as a size change (the governor\'s setDpr moves the drawing buffer and NOT fiber\'s size, so a size-only effect leaves it stale and blurry), without touching the canvas style, and disposes itself and never the renderer',
    /composer\.setSize\(size\.width, size\.height, false\)/.test(bloom) && /\[composer, size\.width, size\.height, dpr\]/.test(bloom) &&
      /composer\.dispose\(\)/.test(bloom) && !/\bgl\.(dispose|forceContextLoss)\(/.test(bloom))
  ok('world.bloom.mount.1 the view mounts the composer only while bloom RENDERS (the person\'s choice and the tier\'s — M430), paints the unlit ground as its ACES pre-image while it does, and the canvas still tone-maps with ACES (the fallback render is the M417 picture)',
    /const bloom = useBloomRendered\(\)/.test(view) && /\{bloom && <WorldBloom \/>\}/.test(view) && /acesPreimage\(\[c\.r, c\.g, c\.b\]\)/.test(view) && /toneMapping: THREE\.ACESFilmicToneMapping/.test(view))
  ok('world.bloom.glow.1 every unlit thing the composer would otherwise grey takes its bloom treatment from the same pure module — the trim\'s core and halo (the halo\'s extra opacity only over the pale slab, never on the black table), the eyes, the whiteboard — and each one is the identity with bloom off',
    /glowScale\(hex, bloom\)/.test(platform) && /haloShare\(bloom\)/.test(platform) && /peak=\{TRIM\.glowPeak\} overPale(?: [^/]*)? \/>/.test(platform) && !/overPale/.test(code('WorldOffice.tsx')) && /glowScale\(EYE_COLOR, bloom\)/.test(robot) && /unlitScale\(bloom\)/.test(props) && /unlitInk\(hex, bloom\)/.test(props) &&
      BL.glowScale('#36e6ff', false) === 1 && BL.haloShare(false) === 1 && BL.unlitScale(false) === 1 && BL.unlitInk('#7b8494', false) === '#7b8494')

  // The pure half.
  const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol)
  const ground = BL.hexLinear(PAL.STUDIO.ground)
  const roundTrip = BL.acesToneMap(BL.acesPreimage(ground))
  ok('world.bloom.preimage.1 the unlit ground painted as its ACES pre-image comes OUT as the ground (within a quarter of an 8-bit level) — ACES must not lift it. The pale studio measured 239 -> ~226; the night ground compresses by less, so the old 0.02 floor no longer holds, and the round-trip is the pin',
    near(roundTrip, ground, 0.25 / 255) && BL.acesToneMap(ground)[0] < ground[0], roundTrip.join())
  // The whiteboard's colours: what the scaled material and ACES make of the ink is the colour asked for.
  const boardColours = ['#f2f4f7', '#ffffff', '#7b8494', '#8a93a3', PAL.STUDIO.ink, '#e3e7ed']
  const boardErr = boardColours.map((hex) => {
    const out = BL.acesToneMap(BL.hexLinear(BL.unlitInk(hex, true)).map((v) => v * BL.unlitScale(true)))
    const want = BL.hexLinear(hex).map((v) => Math.min(v, BL.unlitCeil()))
    return Math.max(...out.map((v, i) => Math.abs(BL.linearToSrgbByte(v) - BL.linearToSrgbByte(want[i]))))
  })
  ok('world.bloom.ink.1 every colour the whiteboard paints comes out of the scaled material and the composer\'s ACES as the colour asked for, within 3 levels (a flat lift crushed the words into the white: the critic read them as gone) — the sheet\'s white stays under the bloom threshold (it bloomed out at its first scale) and still reads 236 or more of 255 — and every colour is its own value with bloom off',
    boardErr.every((e) => e <= 3) && boardColours.every((hex) => BL.unlitInk(hex, false) === hex) && BL.unlitScale(true) < BL.bloomThreshold() && BL.unlitScale(true) * 1 > BL.bloomThreshold() - 0.25 && BL.linearToSrgbByte(BL.unlitCeil()) >= 236, boardErr.join() + ' ceil=' + BL.linearToSrgbByte(BL.unlitCeil()))
  const th = BL.bloomThreshold()
  const [gr, gg, gb] = BL.acesPreimage(ground)
  ok('world.bloom.threshold.1 the threshold sits above the ground\'s HDR luminance (a threshold under it blooms the whole frame to white: ground 239 -> 255) and every glow colour is scaled past it by the smoothing and the headroom — the cyan trim, the eyes',
    th > BL.linearLuma(gr, gg, gb) && ['#36e6ff', '#7ff4ff'].every((hex) => BL.hexLuma(hex, BL.glowScale(hex, true)) >= th + BL.BLOOM.smoothing + BL.BLOOM.glowOver - 1e-9) &&
      BL.hexLuma(PAL.STUDIO.slab) < th && BL.hexLuma(PAL.STUDIO.desk) < th, `threshold=${th.toFixed(3)}`)
  ok('world.bloom.state.1 bloom is on by default, flips live with no storage to hand (a private window, or node), and persists only a person\'s own choice — the governor\'s call is never stored',
    BL.isBloomOn() === true && (BL.setBloomOn(false, false), BL.isBloomOn() === false) && (BL.setBloomOn(true, false), BL.isBloomOn() === true) &&
      /try \{[\s\S]*?localStorage\.getItem[\s\S]*?\} catch/.test(text('world-bloom.ts')))
  const big = BL.bloomDprCap(3200, 2000, 2), mid = BL.bloomDprCap(1800, 1100, 2)
  // M430: the budget is one term of the ONE ratio the view's governor reports, applied while the bloom
  // renders, and gone when it goes — back to the governed ratio, never above it. The composer sets no
  // ratio of its own any more: its unmount put the display's ratio back over the governor's step.
  const fullPlan = Q.qualityPlan('full')
  ok('world.bloom.budget.1 the composer\'s pixel budget lowers the pixel ratio and does not drop the bloom: a typical retina window keeps the capped ratio it had, the 18 MP wide-retina one is brought under the budget, and the ratio is never below DPR_MIN or above what the display asks for — the governor applies it on resize and only while the bloom renders, the ratio returns to the governed one (never above it) when the bloom goes, and the composer itself sets no ratio',
    mid === PF.clampDpr(2) && big < mid && big >= PF.DPR_MIN && Math.round(3200 * 2000 * big * big) <= BL.BLOOM.maxPixels + 1 &&
      BL.bloomDprCap(1000, 700, 1) === 1 && BL.bloomDprCap(4000, 2500, 1) === PF.DPR_MIN &&
      Q.worldDpr(1.75, 2, fullPlan, big) === big && Q.worldDpr(1.5, 2, fullPlan) === 1.5 && Q.worldDpr(1.5, 2, fullPlan, Infinity) <= 1.5 &&
      /const ceiling = bloomRenders\(isBloomOn\(\), tier\) \? bloomDprCap\(w, h, display\) : Infinity/.test(view) && /useEffect\(\(\) => \{ apply\(\) \}, \[apply, width, height, bloom\]\)/.test(view) &&
      !/setDpr/.test(bloom),
    `mid=${mid} big=${big.toFixed(3)}`)
}

// ── M421: what the work is, not only who is working ──────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const text2 = (f) => readFileSync(join(dir, f), 'utf8')
  // The feed's path: relative to the agent's folder, scrubbed, absent for a tool that names no file.
  const sent = []
  const feed = F.createWorldFeed({ emit: (e) => sent.push(...e), now: () => 5000, label: () => 'A', cwdOf: () => '/repo/app/' })
  feed.session({ id: 'p', type: 'turn', turn: { id: 't1', role: 'assistant', blocks: [
    { type: 'tool_use', id: 'u1', name: 'Edit', input: { file_path: '/repo/app/src/auth/session.ts' } },
    { type: 'tool_use', id: 'u2', name: 'Read', input: { file_path: '/elsewhere/ghp_' + 'a'.repeat(36) + '.txt' } },
    { type: 'tool_use', id: 'u3', name: 'Bash', input: { command: 'npm test' } }
  ] } })
  feed.session({ id: 'p', type: 'turn', turn: { id: 't2', role: 'user', blocks: [{ type: 'tool_result', toolUseId: 'u1', content: 'ok' }] } })
  const calls = sent.filter((e) => e.type === 'tool_call')
  const res = sent.find((e) => e.type === 'tool_result')
  ok('world.path.1 a file tool carries its path RELATIVE to the agent\'s folder, a path outside it stays whole, a token in a path is scrubbed before any tile sees it, a tool that names no file has no path — and the result carries its call\'s path',
    calls[0]?.payload.path === 'src/auth/session.ts' && typeof calls[1]?.payload.path === 'string' && calls[1].payload.path.startsWith('/elsewhere/') && !calls[1].payload.path.includes('a'.repeat(36)) &&
      calls[2] && !('path' in calls[2].payload) && res?.payload.path === 'src/auth/session.ts',
    JSON.stringify(calls.map((c) => c.payload.path)))
  ok('world.path.2 the link hands the feed the agent\'s folder at use', /cwdOf: \(id\) => host\.cwdOf\(id\)/.test(readFileSync(join(root, 'src/main/world-feed-link.ts'), 'utf8')))

  // The simulator: a conflict and a delegation exist to be seen.
  const simSent = []
  let clock = 0
  const timers = []
  S.startWorldSimulation({ emit: (e) => simSent.push(...e), now: () => clock, setTimeout: (fn, ms) => { timers.push({ at: clock + ms, fn }); return timers.length }, clearTimeout: () => {}, random: () => 0.5 })
  for (let i = 0; i < 400 && timers.length; i++) { timers.sort((a, b) => a.at - b.at); const t = timers.shift(); clock = t.at; t.fn() }
  const editors = new Set(simSent.filter((e) => e.type === 'tool_call' && e.payload.tool === 'Edit' && e.payload.path === 'src/auth/session.ts').map((e) => e.agentId))
  ok('world.sim.path.1 the simulator gives its file tools paths, has two agents edit the same file (the room\'s conflict line) and one delegate a sub-task',
    editors.size >= 2 && simSent.some((e) => e.type === 'tool_call' && e.payload.tool === 'Task'), [...editors].join())

  // The activity: what the hands are on.
  const A = AC.toolActivity
  ok('world.activity.1 a tool is a kind of work: Read reads, Grep/Glob search, Edit/Write edit, a test command tests (npm test, verify:world, vitest, pytest, go test), any other shell line runs, the web browses, Task delegates — and an unknown tool is work, never a guess at its input',
    A('Read', 'x') === 'read' && A('Grep', 'x') === 'search' && A('Glob', 'x') === 'search' && A('Edit', 'x') === 'edit' && A('Write', 'x') === 'edit' &&
      ['npm test -- auth', 'npm run verify:world', 'npx vitest run', 'pytest -q', 'go test ./...', 'npm run test:e2e -- login.spec.ts'].every((c) => A('Bash', c) === 'test') &&
      ['npm run db:migrate', 'ls -la', 'git status', './contest.sh'].every((c) => A('Bash', c) === 'shell') &&
      A('WebFetch', 'x') === 'web' && A('Task', 'x') === 'delegate' && A('mcp__linear__create', 'x') === 'shell')
  const at = (seq, type, payload, ts = 1000 + seq) => ({ agentId: 'a', seq, ts, type, payload })
  const rec = (status, events) => ({ status, events, lastTs: events.length ? events[events.length - 1].ts : 0 })
  const editing = [at(1, 'tool_call', { tool: 'Task', summary: 'Survey', status: 'started', callId: 'd' }), at(2, 'tool_call', { tool: 'Edit', summary: 'Edit x', status: 'started', callId: 'e' })]
  ok('world.activity.2 the activity\'s order: a waiting request and an error outrank any open call, thinking is thinking, the NEWEST non-delegation call says what the hands are on, then a delegation, then a message just sent, then quiet',
    AC.activityOf(rec('waiting_approval', editing), 1010) === 'wait' && AC.activityOf(rec('error', editing), 1010) === 'stuck' && AC.activityOf(rec('thinking', editing), 1010) === 'think' &&
      AC.activityOf(rec('working', editing), 1010) === 'edit' &&
      AC.activityOf(rec('working', [editing[0]]), 1010) === 'delegate' &&
      AC.activityOf(rec('working', [at(3, 'message', { text: 'done' })]), 1003 + 100) === 'talk' &&
      AC.activityOf(rec('working', [at(3, 'message', { text: 'done' })]), 1003 + Z.QUIET_MS + 1) === 'quiet' &&
      AC.activityOf(rec('idle', []), 0) === 'rest')
  const longTask = [at(1, 'tool_call', { tool: 'Task', summary: 'Survey', status: 'started', callId: 'd' }), at(2, 'tool_call', { tool: 'Read', summary: 'Read y', status: 'started', callId: 'r' })]
  const later = 1002 + Z.TYPING_STALE_MS + 5
  ok('world.activity.3 a delegation stays open until its result (a sub-agent\'s run outlives the typing cap), an ordinary call goes stale at the cap, and a result closes its own call by id',
    AC.openDelegations(rec('working', longTask), later).length === 1 && AC.openCalls(longTask, later).length === 1 &&
      AC.openCalls([...longTask, at(3, 'tool_result', { tool: 'Task', summary: 'Survey', status: 'done', callId: 'd' })], 1004).map((c) => c.key).join() === 'r')
  const verbs = Object.values(AC.ACTIVITY_VERB).filter(Boolean)
  ok('world.activity.4 the room\'s verbs are its own — none is a panel state word, so the rail\'s vocabulary has one home',
    verbs.every((w) => !['working', 'idle', 'needs you', 'starting', 'asleep', 'exited'].includes(w.toLowerCase())) && AC.ACTIVITY_VERB.wait === null)

  // The context store: by value, and the actions door.
  let n = 0
  const off = CTX.subscribeWorldContext(() => n++)
  const snap = { tasks: [{ id: 't', title: 'Auth', state: 'working', members: ['a'], steps: [] }], approvals: [], handoffs: [], peers: [] }
  CTX.publishWorldContext(snap)
  CTX.publishWorldContext(JSON.parse(JSON.stringify(snap)))
  const first = CTX.getWorldContext()
  CTX.publishWorldContext({ ...snap, approvals: [{ agentId: 'a', requestId: 'r', toolName: 'Bash', argument: 'rm -rf build' }] })
  off()
  ok('world.ctx.1 the context is replaced only when it says something different — Canvas publishes on its own renders, and a drag must not re-render the room',
    n === 2 && first === snap && CTX.getWorldContext().approvals.length === 1, `notified=${n}`)
  let said = null
  CTX.setWorldActions({ answer: () => {}, send: async (_a, t) => { said = t; return null }, open: () => {}, canSend: () => true })
  const door = CTX.worldActions()
  CTX.setWorldActions(null)
  ok('world.ctx.2 the room\'s buttons reach a door Canvas registered, and none when Canvas is gone', door !== null && CTX.worldActions() === null && (door.send('a', 'hi'), said === 'hi'))

  const worldFiles = readdirSync(dir).filter((f) => /\.tsx?$/.test(f))
  const canvasReach = worldFiles.filter((f) => f !== 'useWorldContextPublisher.ts' && /from '@renderer\/(?:(?:chat|canvas|shell|presence)\/|panels\/(?!panel-state'))/.test(text2(f)))
  const pubImporters = worldFiles.filter((f) => /useWorldContextPublisher'/.test(text2(f)))
  const canvasSrc = readFileSync(join(root, 'src/renderer/canvas/Canvas.tsx'), 'utf8')
  ok('world.ctx.door.1 only the publisher reaches into the canvas\'s own modules (chat, canvas, panels but the shared panel-state vocabulary, shell, presence) — the scene knows the two stores and nothing else — and only Canvas calls it',
    canvasReach.length === 0 && pubImporters.length === 0 && /useWorldContextPublisher\(\{/.test(canvasSrc) && !THREE_DOOR_RE.test(text2('useWorldContextPublisher.ts')) && !THREE_DOOR_RE.test(text2('world-context-store.ts')),
    canvasReach.concat(pubImporters).join())
  const pub = text2('useWorldContextPublisher.ts')
  ok('world.ctx.door.2 every verb the room has is an EXISTING door: answer is answerRequest, send is agentSession.send read through sendRefusalSentence, open is Canvas\'s attention jump after the room closes',
    /answerRequest\(agentId, getChat\(agentId\)\.snapshot/.test(pub) && /sendRefusalSentence\(await window\.canvas\.agentSession\.send\(agentId, text, \[\]\)\)/.test(pub) &&
      /closeWorld\(\)[\s\S]{0,120}jump\(agentId\)/.test(pub) && /jump: jumpAnywhere/.test(canvasSrc))
}

// ── M422: acting from the room ───────────────────────────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const src = (f) => readFileSync(join(dir, f), 'utf8')
  // The poses: told apart by silhouette.
  const P = AC.POSES
  const big = (p) => [p.type > 0.5, p.nod > 0.2, p.scan > 0.3, p.fold > 0.5, p.handUp > 0.5, p.point > 0.5, p.nod < -0.2, p.ring > 0.5, p.tap > 0.5, p.reach < -0.4, p.lean < -0.03].map(Number).join('')
  const kinds = ['read', 'search', 'edit', 'test', 'web', 'delegate', 'wait', 'quiet']
  const sigs = kinds.map((k) => big(P[k]))
  ok('world.pose.1 every activity a person must tell apart from across the room has its own silhouette — reading bows the head, searching sweeps it, editing types, a test run folds the arms under a turning ring, the web looks up, a delegation points, waiting holds a hand up, quiet slumps — no two share their big numbers',
    new Set(sigs).size === kinds.length && P.edit.type === 1 && P.test.fold === 1 && P.test.ring === 1 && P.wait.handUp === 1 && P.delegate.point === 1 && P.read.nod > 0.2 && P.web.nod < -0.2 && P.quiet.nod > P.read.nod,
    kinds.map((k, i) => `${k}=${sigs[i]}`).join(' '))
  const robot = src('WorldRobot.tsx')
  ok('world.pose.2 the robot damps toward its activity\'s pose every frame and walking overrides it — the body is a function of the store, re-read twice a second because an open call goes stale with the clock',
    /st\.activity = activityOf\(rec, worldNow\(\)\)/.test(robot) && /const want = poseOf\(st\.moving \? 'rest' : st\.activity\)/.test(robot) && /for \(const key of POSE_KEYS\) p\[key\] = damp\(/.test(robot) && /t - st\.activityCheckedAt > 0\.5/.test(robot) && /ring: new THREE\.TorusGeometry/.test(robot))

  // The addressee.
  const able = (id) => id !== 'term'
  ok('world.ask.target.1 a message from the room goes to the picked robot when it can take one, else to the only live agent that can, else to nobody (the field asks for a pick) — a picked agent that has left the room, or a terminal, is never addressed',
    SEL.askTarget('b', ['a', 'b'], able) === 'b' && SEL.askTarget(null, ['a', 'term'], able) === 'a' && SEL.askTarget(null, ['a', 'b'], able) === null &&
      SEL.askTarget('gone', ['a'], able) === 'a' && SEL.askTarget('term', ['term', 'a', 'b'], able) === null && SEL.askTarget(null, [], able) === null)
  SEL.selectAgent(null)
  SEL.selectAgent('a')
  ok('world.select.1 picking is a module store the scene, the chrome and the board share, never persisted, and letting go is null', SEL.selectedAgent() === 'a' && (SEL.selectAgent(null), SEL.selectedAgent() === null) && !/localStorage/.test(src('world-select.ts')))

  // The request card and the decision table.
  // M431: the request block moved to the card's plain-DOM half (WorldCardBody), which the flat room shares.
  const card = src('WorldCard.tsx') + src('WorldCardBody.tsx'), office = src('WorldOffice.tsx'), view = src('WorldView.tsx'), roster = src('world-roster.ts')
  const styles = readFileSync(join(root, 'src/renderer/styles.css'), 'utf8')
  ok('world.request.1 a waiting agent\'s card is its REQUEST — the tool and its argument from the context store, Approve and Deny through Canvas\'s answer door, Open for anything the room cannot answer — and those buttons are the only things in the card layer that take the pointer',
    /\{waiting \? <RequestBlock agentId=\{agentId\} \/> : null\}/.test(card) && /actions\.answer\(agentId, asked\.requestId, true\)/.test(card) && /actions\.answer\(agentId, asked\.requestId, false\)/.test(card) && /actions\?\.open\(agentId\)/.test(card) &&
      /ctx\.approvals\.find\(\(a\) => a\.agentId === agentId\)/.test(card) && /\.world-card__actions \{[^}]*pointer-events: auto/.test(styles) && /\.world-view__cards \{[^}]*pointer-events: none/.test(styles) && /pointerEvents="none" portal=\{layer/.test(card))
  ok('world.request.2 the meeting table is the decision table: its line turns the app\'s amber while anyone waits at it, and a count over the room says how many and who has waited longest — a press picks that agent so its request stands full (M424: a sign in the scene sat on the waiting robots\' cards) — and says nothing when nobody waits',
    /<MeetingTable waiting=\{waiting > 0\} \/>/.test(office) && /hue: STUDIO\.amber/.test(office) && /waiting=\{waiting\.length\}/.test(view) && /\{waiting\.length > 0 \? \(\s*<button type="button" className="world-requests" onClick=\{\(\) => selectAgent\(waiting\[0\]!\)\}/.test(src('WorldChrome.tsx')) &&
      /\.sort\(\(a, b\) => waitSince\(a\) - waitSince\(b\)\)/.test(roster) && !/TableSign/.test(view) && PAL.STUDIO.amber === SP.STATE_PALETTE.dark['--state-needs'])
  ok('world.request.3 a click picks a robot and an orbit\'s release does not (fiber\'s drag delta against CLICK_SLOP_PX), a click on empty floor lets it go, and the picked robot wears a floor ring and a ringed pill',
    /if \(event\.delta > CLICK_SLOP_PX \|\| leftAtRef\.current !== null\) return/.test(robot) && /selectAgent\(picked \? null : agentId\)/.test(robot) && /onPointerMissed=\{\(event\) => \{ if \(event\.type === 'click'\) selectAgent\(null\) \}\}/.test(view) &&
      /\{picked \? <mesh geometry=\{k\.pick\}/.test(robot) && /\.world-tag\[data-picked\] \.world-pill/.test(styles))
  ok('world.pill.act.1 the pill says what the hands are on — a room verb and its glyph beside the name — and the card re-reads it once a second with the badge, because a call goes stale with the clock',
    /verb !== null \? <span className="world-pill__act">/.test(card) && /activityOf\(rec, n\) !== doing\.current/.test(card) && /data-activity=\{activity\}/.test(card))
}

// ── M423: the room's structure ───────────────────────────────────────────────
{
  const people = (...ids) => ids.map((agentId) => ({ agentId, name: agentId }))
  const roster = people('a', 'b', 'c', 'd', 'e')
  const g = { a: 't1', c: 't1', b: 't2', d: 't2' }
  const plan = Z.stationPlan(roster, (id) => g[id] ?? null)
  const plain = Z.stationPlan(roster)
  const one = Z.stationPlan(roster, () => 't1')
  const ang = (p, id) => Math.atan2(p.stations.get(id).desk.x, -p.stations.get(id).desk.z)
  const order = ['a', 'b', 'c', 'd', 'e'].sort((x, y) => ang(plan, x) - ang(plan, y))
  ok('world.zone.1 agents on the same task sit together — tasks in the order their first member arrived, first-seen within each, the ungrouped after them — with one desk of empty floor between tasks; one task (or none) is the M412 ring exactly, nothing moves',
    order.join('') === 'acbde' && plan.zones.length === 2 && plan.zones[0].groupId === 't1' && plan.zones[0].members.join() === 'a,c' && plan.zones[1].members.join() === 'b,d' &&
      plan.zones.every((z) => z.from < z.to) && plan.zones[0].to <= plan.zones[1].from + 1e-9 &&
      JSON.stringify([...one.stations.values()]) === JSON.stringify([...plain.stations.values()]) && one.zones.length === 0 && plain.zones.length === 0,
    order.join(''))
  const gap = Math.abs(ang(plan, 'b') - ang(plan, 'c'))
  const within = Math.abs(ang(plan, 'c') - ang(plan, 'a'))
  ok('world.zone.2 the gap between two tasks is a whole desk wider than the step within one (two steps, less the ring\'s ±0.05 rad wander), and every desk of a task lies inside its terrace\'s span',
    gap > within * 1.5 && plan.zones.every((z) => z.members.every((m) => { const a = ang(plan, m); return a > z.from && a < z.to })), `gap=${gap.toFixed(3)} within=${within.toFixed(3)}`)
  const outline = ST.terraceOutline(plan.zones[0], plan.arcRadius, 8)
  const radii = outline.map(([x, z]) => Math.hypot(x, z))
  ok('world.zone.3 a terrace is the annular sector under its desks — inside the desks to past the robots behind them — and its sign stands just outside it',
    outline.length === 18 && Math.max(...radii) <= plan.arcRadius + ST.TERRACE.outer + 1e-9 && Math.min(...radii) >= plan.arcRadius - ST.TERRACE.inner - 1e-9 &&
      ST.TERRACE.outer > Z.DESK_ARC.standBehind + 0.3 && Math.hypot(ST.terraceSignSpot(plan.zones[0], plan.arcRadius).x, ST.terraceSignSpot(plan.zones[0], plan.arcRadius).z) > plan.arcRadius + ST.TERRACE.outer)
  ok('world.zone.4 a terrace says its task and how far the plan has got — never a zero (a task with no plan is its title alone) — and an agent sits with the first task that lists it',
    JSON.stringify(ST.terraceLine({ title: 'Auth', steps: [{ tone: 'done', word: 'Verified' }, { tone: 'working', word: 'Working' }] }, 'x')) === JSON.stringify({ title: 'Auth', progress: '1/2 steps' }) &&
      ST.terraceLine({ title: 'Auth', steps: [] }, 'x').progress === null && ST.terraceLine(undefined, 'Task 1').title === 'Task 1' &&
      ST.taskOfAgent([{ id: 'x', members: ['a'] }, { id: 'y', members: ['a', 'b'] }]).get('a') === 'x')

  // The file tiles.
  const call = (agentId, seq, tool, path, callId, ts = 1000 + seq) => ({ agentId, seq, ts, type: 'tool_call', payload: { tool, summary: `${tool} ${path}`, status: 'started', path, callId } })
  const done = (agentId, seq, callId) => ({ agentId, seq, ts: 1000 + seq, type: 'tool_result', payload: { tool: 'Edit', summary: '', status: 'done', callId } })
  const recs = [
    { agentId: 'a', events: [call('a', 1, 'Edit', 'src/auth/session.ts', 'a1'), done('a', 2, 'a1'), call('a', 3, 'Read', 'src/x.ts', 'a3')] },
    { agentId: 'b', events: [call('b', 4, 'Read', 'src/auth/session.ts', 'b1'), done('b', 5, 'b1'), call('b', 6, 'Edit', 'src/auth/session.ts', 'b2')] },
    { agentId: 'c', events: [{ agentId: 'c', seq: 7, ts: 1007, type: 'tool_call', payload: { tool: 'Bash', summary: 'npm test', status: 'started', callId: 'c1' } }] }
  ]
  const tiles = ST.fileTiles(recs, 1010)
  const session = tiles.find((t) => t.path === 'src/auth/session.ts')
  ok('world.tiles.1 a tile per file the live agents have in play, named by its file and folder; two agents WRITING one file is a conflict (a reader is not), the conflict comes first, and a tool with no path makes no tile',
    tiles.length === 2 && tiles[0] === session && session.conflict && session.writers.join() === 'a,b' && session.name === 'session.ts' && session.dir === 'src/auth' &&
      session.lastAgent === 'b' && session.open.join() === 'b' && tiles[1].path === 'src/x.ts' && !tiles[1].conflict && tiles[1].open.join() === 'a',
    JSON.stringify(tiles.map((t) => [t.path, t.conflict, t.open])))
  const many = [{ agentId: 'a', events: Array.from({ length: 30 }, (_, i) => call('a', i, 'Read', `f${i}.ts`, `r${i}`)) }]
  ok('world.tiles.2 the sky holds at most TILE_MAX tiles, newest first, and a conflict is never the one dropped',
    ST.fileTiles(many, 2000).length === ST.TILE_MAX && ST.fileTiles(many, 2000)[0].path === 'f29.ts' &&
      ST.fileTiles([...recs, ...many], 2000).some((t) => t.conflict))
  const st = Z.stationPlan(people('a', 'b', 'c')).stations
  const spots = ST.tileSpots(tiles, st)
  const colTiles = ST.fileTiles([{ agentId: 'a', events: Array.from({ length: 9 }, (_, i) => call('a', i, 'Read', `g${i}.ts`, `q${i}`)) }], 3000)
  const col = ST.tileSpots(colTiles, st)
  const aHome = st.get('a').home
  ok('world.tiles.3 a file floats over the desk of whoever touched it last, outward from the table and clear above the robot\'s pill and card; a column is TILE_COLUMN tall at most; a conflict floats over the table; a tile whose agent left the room is not placed',
    spots.get('src/auth/session.ts').y === ST.CONFLICT_Y && Math.hypot(spots.get('src/auth/session.ts').x, spots.get('src/auth/session.ts').z) < 2 &&
      Math.hypot(spots.get('src/x.ts').x, spots.get('src/x.ts').z) > Math.hypot(aHome.x, aHome.z) && spots.get('src/x.ts').y >= ST.TILE_BASE_Y && ST.TILE_BASE_Y >= 2.6 &&
      col.size === ST.TILE_COLUMN && ST.tileSpots(tiles, new Map()).size === 1)

  // The handoff arcs.
  const arcs = ST.handoffArcs([{ from: 'a', to: 'b', firedAt: 9000 }, { from: 'a', to: 'gone', firedAt: null }, { from: 'c', to: 'c', firedAt: null }], st, 10000)
  const mid = arcs[0].points[Math.floor(arcs[0].points.length / 2)]
  const ends = [arcs[0].points[0], arcs[0].points.at(-1)]
  ok('world.handoff.1 a handoff between two agents in the room is a floor curve from one desk to the other, bowed toward the table, fresh for HANDOFF_FRESH_MS after it fired — and one to an agent not in the room, or to itself, is not drawn',
    arcs.length === 1 && arcs[0].fresh === true && Math.hypot(mid[0], mid[1]) < Math.min(...ends.map(([x, z]) => Math.hypot(x, z))) &&
      Math.hypot(ends[0][0] - st.get('a').desk.x, ends[0][1] - st.get('a').desk.z) < 1e-9 && ST.handoffArcs([{ from: 'a', to: 'b', firedAt: 1 }], st, 1 + ST.HANDOFF_FRESH_MS + 1)[0].fresh === false)

  // The board.
  const tasks = [{ id: 'x', title: 'Docs', state: 'working', members: ['z'], steps: [] }, { id: 'y', title: 'Auth', state: 'working', members: ['a', 'b'], steps: [] }]
  ok('world.board.1 the board shows the picked agent\'s task, else the one with the most agents in the room, else none (and then the last request) — a task with a plan is its steps, one without is its title alone',
    ST.focusTask(tasks, 'z', ['a', 'b']).id === 'x' && ST.focusTask(tasks, null, ['a', 'b']).id === 'y' && ST.focusTask(tasks, null, []) === undefined &&
      SET.taskBoard({ title: 'Auth', steps: [{ title: 's', word: 'Working', tone: 'working' }] }, undefined).steps.length === 1 && SET.taskBoard({ title: 'Auth', steps: [] }, undefined).steps === undefined &&
      SET.taskBoard(undefined, undefined).title === 'Board')
  const steps = Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, title: `s${i}`, word: i < 4 ? 'Verified' : 'Waiting', tone: i < 4 ? 'done' : 'idle' }))
  ok('world.board.2 a long plan shows BOARD_STEPS lines, opened one above the first unfinished step so a person sees where it is up to',
    ST.boardSteps(steps).length === ST.BOARD_STEPS && ST.boardSteps(steps)[0].id === '3' && ST.boardSteps(steps.slice(0, 3)).length === 3)

  // The sub-agents and the drawing's doors.
  const dir = join(root, 'src/renderer/world')
  const robot = readFileSync(join(dir, 'WorldRobot.tsx'), 'utf8')
  const struct = readFileSync(join(dir, 'WorldStructure.tsx'), 'utf8')
  ok('world.subagent.1 a robot with a delegation open has a small robot orbiting it per sub-agent (at most SUB_MAX), inside the body\'s group so it leaves with it, read from the same open calls as the activity',
    /openDelegations\(rec, worldNow\(\)\)\.length/.test(robot) && /const SUB_MAX = 3/.test(robot) && robot.indexOf('{subs > 0 ? (') > robot.indexOf('<group ref={bob}>'))
  ok('world.structure.1 the structure re-renders only when a tile would look different (a string snapshot), paints a tile\'s texture only when its words change, and draws its lines as meshes (a THREE.Line is one pixel wide whatever it is told)',
    /useSyncExternalStore\(subscribeAgentWorld, tilesKey, tilesKey\)/.test(struct) && /\}, \[texture, tile\.name, tile\.dir, tile\.conflict, tile\.writers\.length, tint\]\)/.test(struct) && !/new THREE\.Line\b|<line\b/.test(struct) && /<cylinderGeometry args=\{\[1, 1, 1, 6, 1, true\]\} \/>/.test(struct))
}

// ── M424: what the card leads with, and the density layers ───────────────────
{
  const at = (seq, type, payload, ts = 1000 + seq) => ({ agentId: 'a', seq, ts, type, payload })
  const rec = (status, events, lastTs) => ({ status, events, lastTs: lastTs ?? (events.length ? events[events.length - 1].ts : 0), name: 'A' })
  const H = (r, o = {}) => ST.cardHeadline(r, { now: 2000, activity: AC.activityOf(r, 2000), words: 'my words', ...o })
  const failed = [at(1, 'tool_call', { tool: 'Bash', summary: 'npm test', status: 'started', callId: 'x' }), at(2, 'tool_result', { tool: 'Bash', summary: 'npm test', status: 'failed', detail: '1 failed', callId: 'x' })]
  const editing = [at(1, 'tool_call', { tool: 'Edit', summary: 'Edit src/a/b.ts', status: 'started', callId: 'e', path: 'src/a/b.ts' })]
  ok('world.lead.1 a card leads with the fact a person would act on, in order: a request (naming its tool), a stop, a failure just now, a file another agent is also writing, a long silence — then what the hands are on, then the agent\'s own words',
    H(rec('waiting_approval', editing), { approval: { toolName: 'Bash' } }).text === 'Asks to run Bash' && H(rec('waiting_approval', [])).text === 'Waiting on you' &&
      H(rec('error', [at(1, 'error', { message: 'rate limited' })])).text === 'Stopped: rate limited' &&
      H(rec('working', failed)).text === 'Failed: 1 failed' && H(rec('working', failed), { now: 1002 + ST.FAILED_MS + 1 }).tone !== 'stop' &&
      H(rec('working', editing), { partners: { file: 'b.ts', others: ['z'] }, partnerName: () => 'Zed' }).text === 'b.ts, also being written by Zed' &&
      H(rec('working', editing)).text === 'Editing b.ts' && H(rec('working', [], 0), { activity: 'quiet', now: 5 * 60_000 }).text === 'Quiet for 5 min' &&
      H(rec('thinking', [])).text === 'my words' && H(rec('thinking', [])).tone === 'said')
  const retried = [...failed, at(3, 'tool_call', { tool: 'Bash', summary: 'npm test', status: 'started', callId: 'y' }), at(4, 'tool_result', { tool: 'Bash', summary: 'npm test', status: 'done', callId: 'y' })]
  ok('world.lead.2 a failure stops leading once a later call of the same tool went through — a red card for a test that has since passed is a false alarm', H(rec('working', retried)).tone !== 'stop')
  const conflictRecs = [
    { agentId: 'a', events: [at(1, 'tool_call', { tool: 'Edit', summary: 'x', status: 'started', path: 'p.ts', callId: '1' })] },
    { agentId: 'b', events: [{ ...at(2, 'tool_call', { tool: 'Write', summary: 'x', status: 'started', path: 'p.ts', callId: '2' }), agentId: 'b' }] }
  ]
  ok('world.lead.3 an agent\'s conflict is read from the room\'s tiles, from its own side', JSON.stringify(ST.conflictPartners(conflictRecs, 'a', 1500)) === JSON.stringify({ file: 'p.ts', others: ['b'] }) && ST.conflictPartners(conflictRecs.slice(0, 1), 'a', 1500) === null)

  const T = ST.cardTier
  ok('world.tier.1 the card\'s layer follows distance — rest (name and dot) far off, the one-line headline mid-room, the full card up close — with hysteresis at both thresholds, so an orbit resting on one does not flicker',
    T(20, null) === 'rest' && T(60, null) === 'context' && T(120, null) === 'full' &&
      T(ST.TIER_FULL_PX * 0.97, 'full') === 'full' && T(ST.TIER_FULL_PX * 1.03, 'context') === 'context' && T(ST.TIER_REST_PX * 1.03, 'rest') === 'rest' && T(ST.TIER_REST_PX * 0.97, 'context') === 'context')
  const dir = join(root, 'src/renderer/world')
  const card = readFileSync(join(dir, 'WorldCard.tsx'), 'utf8'), view = readFileSync(join(dir, 'WorldView.tsx'), 'utf8'), office = readFileSync(join(dir, 'WorldOffice.tsx'), 'utf8')
  const styles = readFileSync(join(root, 'src/renderer/styles.css'), 'utf8')
  ok('world.tier.2 the tier is written straight onto the tag from the frame loop (no React render), CSS shows each layer\'s parts, and a request or a picked robot keeps its full card at any distance',
    /tag\.dataset\.tier = nextTier/.test(card) && /\.world-tag:not\(\[data-tier="context"\]\) \.world-chip \{ display: none; \}/.test(styles) &&
      /\.world-tag\[data-tier="rest"\]:not\(\[data-badge="wants-you"\]\):not\(\[data-picked\]\) \.world-card-frame \{ display: none; \}/.test(styles) &&
      /<p className="world-card__title" data-lead=\{headline\.tone\}>\{headline\.text\}<\/p>/.test(card) && /className="world-card__said"/.test(card))
  ok('world.clean.1 the frame readout is a developer\'s — hidden unless tc.world.stats is set (the probe still writes data-fps for the harness) — and the desks are low enough that a robot behind one shows its head and arms',
    PF.statsOn() === false && /data-on=\{statsShown \? '' : undefined\}/.test(view) && /\.world-view__stats:not\(\[data-on\]\) \{ display: none; \}/.test(styles) &&
      /const DESK = \{ w: 1\.7, d: 0\.85, top: 0\.6 \} as const/.test(office) && /el\.dataset\.fps = String\(fps\)/.test(view))
}

// ── M425: time in the room ───────────────────────────────────────────────────
{
  const e = (agentId, seq, ts, type, payload, name) => ({ agentId, seq, ts, type, payload, ...(name ? { name } : {}) })
  const raw = [
    e('a', 1, 100, 'status', 'working', 'Ana'), e('b', 1, 150, 'status', 'working', 'Ben'),
    e('a', 2, 200, 'tool_call', { tool: 'Edit', summary: 'Edit x.ts', status: 'started', callId: 'c', path: 'src/x.ts' }),
    e('b', 2, 250, 'tool_result', { tool: 'Bash', summary: 'npm test', status: 'failed', detail: '1 failed' }),
    e('a', 3, 300, 'status', 'waiting_approval'), e('b', 3, 350, 'error', { message: 'rate limited' }),
    e('a', 4, 400, 'status', 'working'), e('a', 5, 500, 'message', { text: 'Done: expiry in ms.' })
  ]
  // A journal line is the event and when the room GOT it (here: its own stamp).
  const j = raw.map((event) => ({ at: event.ts, event }))
  const at250 = RP.foldTo(j, 250)
  const stepped = RP.foldTo(j, 400, RP.foldTo(j, 250))
  const fresh = RP.foldTo(j, 400)
  ok('world.replay.1 the room as of t is the live reducer folded over the journal up to t, by ARRIVAL (what the room showed when) — forward from the last fold when t moves on, from the start when it goes back — and both roads give the same room',
    at250.records.get('a').status === 'working' && at250.records.get('b').events.length === 2 && at250.ids.join() === 'a,b' &&
      JSON.stringify([...stepped.records]) === JSON.stringify([...fresh.records]) && RP.foldTo(j, 200, fresh).next === 3 && fresh.records.get('a').status === 'working' && fresh.records.get('b').status === 'error')
  const big = Array.from({ length: 30 }, (_, i) => ({ at: i * 1000, event: e('a', i, i * 1000, 'thought', { text: `${i}` }) }))
  ok('world.replay.2 the journal keeps the last hour and at most JOURNAL_MAX, dropping from the front, and is the same array when nothing goes',
    RP.trimJournal(big, 29_000, 10).length === 10 && RP.trimJournal(big, 29_000, 10)[0].event.seq === 20 && RP.trimJournal(big, 29_500, 100, 10_000).length === 10 &&
      RP.trimJournal(big, 29_000) === big)
  const m = RP.timelineMarks(j, 100, 500, 4)
  ok('world.replay.3 the scrubber shows how busy each stretch was and marks the moments worth finding — a stop, a request, a failed tool',
    m.density.reduce((a, b) => a + b, 0) === j.length && m.points.map((p) => p.kind).sort().join() === 'fail,stop,wait')

  // The store's past room.
  // Real arrivals, a few ms apart: the journal's arrival clock only rises.
  const spin = (ms) => { const until = Date.now() + ms; while (Date.now() < until) { /* wait */ } }
  W.ingestAgentEvents([e('replay-x', 1, Date.now(), 'status', 'working', 'Rx')])
  spin(15)
  const t0 = Date.now()
  spin(15)
  W.ingestAgentEvents([e('replay-x', 2, Date.now(), 'thought', { text: 'later' })])
  W.setReplayAt(t0)
  const past = W.getAgent('replay-x')
  W.ingestAgentEvents([e('replay-x', 3, Date.now(), 'status', 'thinking')])
  const heldStill = W.getAgent('replay-x') === past
  const nowInPast = W.worldNow()
  W.setReplayAt(null)
  ok('world.replay.4 while a person looks at the past, every read answers from the fold (the agent as it was), live events keep arriving but the past room holds still, the room\'s clock is the past moment, and Live shows everything that came meanwhile',
    past !== undefined && past.events.length === 1 && heldStill && nowInPast === t0 && W.getAgent('replay-x').status === 'thinking' && W.replayAt() === null && W.getJournal().some((x) => x.event.agentId === 'replay-x' && x.event.seq === 3))

  // While you were away.
  const names = { a: 'Ana', b: 'Ben' }
  const beats = RP.awayBeats(j, 0, 1000, (id) => names[id] ?? id)
  ok('world.away.1 what happened meanwhile is a handful of beats, most important first — a stop, a request, a failure, a finished turn, files written — one per agent per kind, the latest of each',
    beats.beats.map((b) => b.kind).join() === 'stopped,asked,failed,finished,wrote' && beats.beats[0].text === 'Ben stopped: rate limited' && beats.beats[4].text === 'Ana wrote x.ts' && beats.more === 0 &&
      RP.awayBeats(j, 0, 1000, (id) => id, 2).more === 3)
  ok('world.away.2 away is long enough hidden or unfocused (AWAY_MS), stamped from the moment they left — a glance away is not away',
    AW.awayFrom(1000, 1000 + RP.AWAY_MS) === 1000 && AW.awayFrom(1000, 1000 + RP.AWAY_MS - 1) === null && AW.awayFrom(null, 5) === null &&
      (AW.noteLeft(10), AW.noteBack(10 + RP.AWAY_MS), AW.awaySince() === 10) && (AW.dismissAway(), AW.awaySince() === null))

  const dir = join(root, 'src/renderer/world')
  const time = readFileSync(join(dir, 'WorldTime.tsx'), 'utf8'), card = readFileSync(join(dir, 'WorldCard.tsx'), 'utf8') + readFileSync(join(dir, 'WorldCardBody.tsx'), 'utf8'), chrome = readFileSync(join(dir, 'WorldChrome.tsx'), 'utf8'), store = readFileSync(join(dir, 'agent-world-store.ts'), 'utf8')
  const scene = ['WorldCard.tsx', 'WorldRobot.tsx', 'WorldStructure.tsx'].map((f) => readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''))
  ok('world.replay.5 the room\'s parts read the room\'s clock (worldNow), never the wall clock, so the past room is quiet where it was quiet and a tile is fresh when it was',
    scene.every((src) => !/Date\.now\(\)/.test(src.replace(/handoffArcs\(ctx\.handoffs, byId, Date\.now\(\)\)/, ''))) && scene.every((src) => /worldNow\(\)/.test(src)))
  ok('world.replay.6 a past room keeps Approve, Deny and Open visible but disabled, with the one reason, the room goes back to live when it closes, and the away tracker is installed at startup (from the store), not when the room first opens',
    /PAST_ROOM_REASON/.test(card) && /disabled=\{past\}/.test(card) && /aria-describedby=\{reasonId\}/.test(card) &&
      /data-world-answer="allow"/.test(card) && /data-world-answer="deny"/.test(card) && /data-world-answer="open"/.test(card) &&
      !/const asked = past \? undefined :/.test(card) &&
      !/\{past \|\| \(actions !== null && !actions\.canOpen\(agentId\)\) \? null : <button/.test(card) &&
      /sending \|\| past\) return/.test(chrome) &&
      /useEffect\(\(\) => \(\) => setReplayAt\(null\), \[\]\)/.test(time) && /installAwayTracker\(\)\n\s*if \(!disconnect\)/.test(store))
  ok('world.tour.1 the tour shows each beat at its own moment with the camera on its agent — the moment BEFORE a stop, when the robot was still at its desk — falls back to the whole room when the agent is not in it, and ends live on the whole room',
    /setReplayAt\(beat\.kind === 'stopped' \? beat\.at - 1 : beat\.at\)/.test(time) && /if \(camera\.current\?\.focus\(beat\.agentId\) !== true\) camera\.current\?\.fit\(\)/.test(time) &&
      /setReplayAt\(null\)\n\s*camera\.current\?\.fit\(\)\n\s*dismissAway\(\)/.test(time))
  const fp = SET.focusPose({ x: 4, z: 0 }, { x: 0, y: 10, z: 10 }, { x: 0, y: 0, z: 0 })
  ok('world.tour.2 a focus glide stands FOCUS_DISTANCE from its agent along the line the camera already looks down', Math.abs(Math.hypot(fp.position.x - 4, fp.position.y - 0.9, fp.position.z) - SET.FOCUS_DISTANCE) < 1e-9 && fp.target.x === 4 && fp.position.y > fp.target.y)
}

// ── M426: the shared room ────────────────────────────────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const peersSrc = readFileSync(join(dir, 'WorldPeers.tsx'), 'utf8'), card = readFileSync(join(dir, 'WorldCard.tsx'), 'utf8'), pub = readFileSync(join(dir, 'useWorldContextPublisher.ts'), 'utf8')
  const canvasSrc = readFileSync(join(root, 'src/renderer/canvas/Canvas.tsx'), 'utf8')
  ok('world.peers.1 a teammate is in the room\'s context from the presence roster (live peers only, main owns awareness), and following one points the camera at the agent they are on when it is in this room — nothing when it is not, or they are elsewhere or gone',
    /return roster\.peers\.filter\(\(p\) => p\.live\)\.map/.test(pub) && /panelId: p\.presence\.currentPanelId \?\? null/.test(pub) && /mode: p\.presence\.mode/.test(pub) &&
      SEL.peerFollowTarget({ panelId: 'a' }, ['a']) === 'a' && SEL.peerFollowTarget({ panelId: 'a' }, ['b']) === null && SEL.peerFollowTarget({ panelId: null }, ['a']) === null && SEL.peerFollowTarget(undefined, ['a']) === null)
  ok('world.peers.2 the room tells teammates where you are and what you look at — mode \'world\' while it is up, and the robot you picked as your current panel — with no new presence field (the mode string already crosses, and verify:presence pins the payload\'s keys)',
    // M507. The presence report moved with the task lens; Canvas still calls it.
    (() => { const lensSrc = /= useTaskLens\(\{/.test(canvasSrc) ? readFileSync(join(root, 'src/renderer/canvas/useTaskLens.ts'), 'utf8') : ''
      return /mode: annotating \? 'annotate' : merged \? 'merged' : worldOn \? 'world' : chrome\.centerView/.test(lensSrc) && /focusedId: worldOn && worldPicked !== null \? worldPicked : focusedId/.test(lensSrc) })())
  ok('world.peers.3 the teammates looking at an agent wear their initials in its pill, in their own colour; the strip rings those in the room and follows on a press, glides on each move, and lets go when they leave the roster',
    /const watchers = ctx\.peers\.filter\(\(p\) => p\.panelId === agentId\)/.test(card) && /className="world-pill__peers"/.test(card) &&
      /if \(followed === undefined\) \{ setFollowing\(null\); return \}/.test(peersSrc) && /if \(target !== null\) camera\.current\?\.focus\(target\)/.test(peersSrc) && /data-in-room=\{p\.mode === 'world'/.test(peersSrc) && !THREE_DOOR_RE.test(peersSrc))
}

// ── M427: shipping it ───────────────────────────────────────────────────────
{
  // M430 replaced M427's stopgap (`starved()` → `setBloomOn(false, false)`) with the quality tier; the
  // intent is the same and so is this check's: a GPU still slow at the floor loses the bloom, not
  // before the ratio has stepped down, not on a broken streak, and for the session only — now by the
  // TIER holding the composer off, with the person's own bit untouched.
  const g = Q.createQualityGovernor(1.25)           // full, already at its floor (1.25)
  let leanAt = -1
  for (let i = 0; i < Q.TIER_WINDOWS * 2; i++) { const s = g.observe(20); if (s !== null && s.tier === 'lean' && leanAt < 0) leanAt = i + 1 }
  const g2 = Q.createQualityGovernor(1.75)
  const early = Array.from({ length: Q.TIER_WINDOWS }, () => g2.observe(20)).some((s) => s !== null && s.tier !== 'full')
  const g3 = Q.createQualityGovernor(1.25)
  for (let i = 0; i < Q.TIER_WINDOWS - 1; i++) g3.observe(20)
  g3.observe(60)
  for (let i = 0; i < Q.TIER_WINDOWS - 1; i++) g3.observe(20)
  const viewSrc = readFileSync(join(root, 'src/renderer/world/WorldView.tsx'), 'utf8')
  ok('world.ship.1 a GPU still slow at the pixel ratio\'s floor gives up the bloom after TIER_WINDOWS low windows there — not before the ratio has stepped down, not on a streak a good window broke — by stepping the TIER to lean, whose plan holds the composer off; the person\'s stored bit is never written for it (M430: the M427 stopgap is gone)',
    leanAt === Q.TIER_WINDOWS && !early && g3.tier === 'full' && !Q.qualityPlan('lean').bloom && !Q.bloomRenders(true, 'lean') && !/setBloomOn/.test(viewSrc),
    `leanAt=${leanAt}`)
}

// ── M430: one quality tier for the room ─────────────────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const text = (f) => readFileSync(join(dir, f), 'utf8')
  const code = (f) => text(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const P = Q.QUALITY_ORDER.map((t) => Q.qualityPlan(t))
  const [full, lean, flat] = P
  ok('world.quality.plan.1 each tier draws a plan: full is the M420 room (bloom, a 2048 shadow map, ratio up to 1.75, three cards), lean gives up the composer, a quarter of the shadow fill (1024), ratio up to 1.5 and a card, flat has no pass but the scene (no bloom, NO shadow map, 1x, one card)',
    Q.QUALITY_ORDER.join() === 'full,lean,flat' &&
      full.bloom === true && full.shadowMap === 2048 && full.dprMax === PF.DPR_MAX && full.cards === PF.CARD_BUDGET &&
      lean.bloom === false && lean.shadowMap === 1024 && lean.dprMax === 1.5 && lean.cards === 2 &&
      flat.bloom === false && flat.shadowMap === 0 && flat.dprMax === PF.DPR_MIN && flat.dprFloor === PF.DPR_MIN && flat.cards === 1,
    JSON.stringify(P))
  ok('world.quality.plan.2 a later tier never draws MORE of anything — bloom, shadow map, ratio cap or floor, cards — every tier keeps at least one full card, and each floor sits at or under its cap and at or over 1x',
    P.every((p, i) => i === 0 || (Number(p.bloom) <= Number(P[i - 1].bloom) && p.shadowMap <= P[i - 1].shadowMap && p.dprMax <= P[i - 1].dprMax && p.dprFloor <= P[i - 1].dprFloor && p.cards <= P[i - 1].cards)) &&
      P.every((p) => p.cards >= 1 && p.dprFloor <= p.dprMax && p.dprFloor >= PF.DPR_MIN))

  // The whole walk down, one low window at a time, from a 2x display.
  const g = Q.createQualityGovernor(2)
  const walk = []
  for (let i = 1; i <= 60; i++) { const s = g.observe(20); if (s !== null) walk.push(`${i}:${s.tier}@${s.dpr}`) }
  const L = PF.LOW_WINDOWS, T = Q.TIER_WINDOWS
  const want = [`${L}:full@1.5`, `${2 * L}:full@1.25`, `${2 * L + T}:lean@1.25`, `${3 * L + T}:lean@1`, `${3 * L + 2 * T}:flat@1`]
  ok('world.quality.step.1 a sustained low frame rate steps the ratio inside a tier (LOW_WINDOWS each) down to the tier\'s floor, then the TIER (TIER_WINDOWS at the floor, twice a ratio step\'s), bringing the ratio under the new cap — full@1.75 → 1.5 → 1.25 → lean → 1 → flat — and stops there',
    walk.join() === want.join() && g.tier === 'flat' && g.dpr === 1, walk.join())
  // Never back up: a lean governor in a fast room stays lean at its ratio, a new one starts at the session's tier, and the store refuses a dearer tier.
  const up = Q.createQualityGovernor(2)
  for (let i = 0; i < 2 * L + T; i++) up.observe(20)
  const before = `${up.tier}@${up.dpr}`
  let rose = false
  for (let i = 0; i < 200; i++) if (up.observe(144) !== null) rose = true
  const fresh = Q.createQualityGovernor(2, 'lean')
  ok('world.quality.step.2 it never steps back UP — not the ratio, not the tier — however fast the cheaper room runs (the fast windows measure the cheaper tier, which is why the room is fast: a rule that climbed would fail again and drop, the bloom pulsing and the shadows popping, with a recompile on every flip); a governor made for a reopened view starts at the session\'s tier and its cap',
    before === 'lean@1.25' && !rose && `${up.tier}@${up.dpr}` === before && fresh.tier === 'lean' && fresh.dpr === 1.5 && Q.createQualityGovernor(3, 'flat').dpr === 1, before)
  // Gaps and good windows forget the streak, at a ratio step and at a tier step alike.
  const gap = Q.createQualityGovernor(1.25)
  const half = Math.ceil(T / 2)
  const seen = []
  for (let i = 0; i < half; i++) seen.push(gap.observe(20))
  gap.gap()
  for (let i = 0; i < T - 1; i++) seen.push(gap.observe(20))
  seen.push(gap.observe(NaN))
  for (let i = 0; i < T - 1; i++) seen.push(gap.observe(20))
  ok('world.quality.step.3 a stalled window (gap), a good window or a non-number forgets the low streak — at the tier step as at a ratio step — so only an UNBROKEN run of low windows moves anything',
    seen.every((s) => s === null) && gap.tier === 'full' && gap.dpr === 1.25)
  // A step starts from what is DRAWN: under the bloom's budget the governor does not spend windows "stepping" a ratio nobody draws at.
  const cap = Q.createQualityGovernor(2)
  let capped = null
  for (let i = 0; i < L; i++) capped = cap.observe(20, 1.4) ?? capped
  const floorCap = Q.createQualityGovernor(2)
  let tierAt = -1
  for (let i = 1; i <= T; i++) { const s = floorCap.observe(20, 1.1); if (s !== null && tierAt < 0) tierAt = i }
  ok('world.quality.step.4 a step starts from the ratio actually drawn (the display and the bloom\'s budget cap it): 1.4 drawn steps to the floor, not to 1.5, and a ratio already capped under the floor steps the TIER after TIER_WINDOWS without wasted ratio steps',
    capped !== null && capped.dpr === 1.25 && tierAt === T && floorCap.tier === 'lean', `capped=${JSON.stringify(capped)} tierAt=${tierAt}`)
  ok('world.quality.dpr.1 the drawn ratio is the governed one under the tier\'s cap, the display\'s own and the bloom\'s budget — a 1x monitor is drawn at 1x, a pinned tier (governed = Infinity) at its own cap, and never under 1x',
    Q.worldDpr(1.75, 1, full) === 1 && Q.worldDpr(Infinity, 2, lean) === 1.5 && Q.worldDpr(Infinity, 2, flat) === 1 && Q.worldDpr(1.5, 2, full, 1.2) === 1.2 &&
      Q.worldDpr(1.5, 2, full, 0.4) === PF.DPR_MIN && Q.worldDpr(NaN, NaN, full) === PF.DPR_MIN)

  const scene = ['WorldView.tsx', 'WorldRobot.tsx', 'WorldStructure.tsx', 'WorldPlatform.tsx', 'WorldProps.tsx']
  // Who CALLS the person's bit (its own definition in world-bloom.ts is not a call).
  const personOnly = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && /(?<!function )useBloomOn\(\)/.test(code(f)))
  ok('world.quality.bloom.1 bloom renders iff the PERSON has it on AND the tier allows it — the tier only takes it away — and every part that compensates for the composer (the ground\'s pre-image, the trim, the eyes, the board, the terraces) reads THAT, never the person\'s bit alone (a material painted for a composer the tier holds off is a clipped trim and a wrong ground)',
    Q.bloomRenders(true, 'full') && !Q.bloomRenders(false, 'full') && !Q.bloomRenders(true, 'lean') && !Q.bloomRenders(true, 'flat') && !Q.bloomRenders(false, 'flat') &&
      scene.every((f) => /useBloomRendered\(\)/.test(code(f))) && personOnly.join() === 'world-quality.ts', personOnly.join())

  const store = code('world-quality.ts')
  const personBefore = BL.isBloomOn()
  const t0 = Q.getWorldQuality()
  Q.stepWorldQuality('lean')
  const t1 = Q.getWorldQuality()
  Q.stepWorldQuality('full')
  const t2 = Q.getWorldQuality()
  Q.pinWorldQuality('full')
  const t3 = Q.getWorldQuality()
  Q.pinWorldQuality(null)
  const t4 = Q.getWorldQuality()
  ok('world.quality.store.1 the tier is held in memory and NEVER stored (the M427 rule: a person\'s own choice is the only one written) — a step only goes down, a pin overrides it and lifting the pin returns to the governed tier, and none of it touches the person\'s bloom bit',
    [t0, t1, t2, t3, t4].join() === 'full,lean,lean,full,lean' && Q.sessionQuality() === 'lean' && BL.isBloomOn() === personBefore &&
      !/localStorage|sessionStorage|indexedDB/.test(store) && !/setBloomOn/.test(store), [t0, t1, t2, t3, t4].join())

  const view = code('WorldView.tsx'), perfSrc = code('world-perf.ts')
  ok('world.quality.stopgap.1 the M427 stopgap is gone: no starved() streak, no session-only setBloomOn from the scene, no second ratio governor — the tier is the one knob',
    PF.createDprGovernor === undefined && PF.STARVED_WINDOWS === undefined && !/starved/.test(perfSrc + view + store) && !/setBloomOn/.test(view) &&
      (view.match(/createQualityGovernor\(/g) ?? []).length === 1 && !/createDprGovernor/.test(view))

  const { execFileSync } = require('node:child_process')
  const grep = (args) => { try { return execFileSync('grep', args, { encoding: 'utf8' }).trim().split('\n').filter(Boolean) } catch { return [] } }
  const writes = grep(['-rnE', '__tcWorldQuality\\s*(=[^=]|\\?\\?=|\\|\\|=)', join(root, 'src')])
  ok('world.quality.pin.1 the harness pin `window.__tcWorldQuality` is READ once a window and written by no app code; a pinned tier is not fed to the governor (it is being measured); `.world-view[data-quality]` names the drawn tier and the stats readout shows it with the ratio',
    writes.length === 0 && /__tcWorldQuality\?: unknown/.test(view) && /pinWorldQuality\(pin\)/.test(view) && /if \(span > 1\.5 \|\| pin !== null\) g\.gap\(\)/.test(view) &&
      /className="world-view" data-world-view data-quality=\{quality\}/.test(view) && /\$\{getWorldQuality\(\)\} @\$\{state\.viewport\.dpr\.toFixed\(2\)\}x/.test(view) &&
      Q.readQualityPin('lean') === 'lean' && Q.readQualityPin('ultra') === null && Q.readQualityPin(undefined) === null && Q.readQualityPin(1) === null,
    writes.join(' | '))

  const flatView = view.replace(/\s+/g, ' ')
  ok('world.quality.shadow.1 shadows follow the tier through the KEY LIGHT\'s castShadow (it recompiles every lit material without the lookup and leaves the pass no light — the canvas\'s `shadows` flag alone recompiles nothing and freezes a stale map), the map is disposed and nulled on a size change (three allocates one only while it is null), and the canvas\'s `shadows` stays one constant',
    /castShadow=\{shadowMap > 0\}/.test(flatView) && /if \(shadowMap > 0\) shadow\.mapSize\.set\(shadowMap, shadowMap\)/.test(view) &&
      /if \(shadow\.map\) \{ shadow\.map\.dispose\(\) shadow\.map = null \}/.test(flatView) && /\}, \[shadowMap\]\)/.test(view) &&
      /shadows="percentage"/.test(view) && !/shadows=\{/.test(view) && !/shadow-mapSize/.test(view) && /<Lights extent=\{half \+ 3\} shadowMap=\{tierPlan\.shadowMap\} \/>/.test(view))
  const card = code('WorldCard.tsx')
  ok('world.quality.cards.1 the card budget follows the tier (read at each quarter-second ranking), and a waiting or picked agent still always gets its full card whatever the budget',
    /cardTiers\(candidates, current\.current, budget\.current\)/.test(view) && /budget\.current = max/.test(view) && /const full = !compact \|\| waiting \|\| picked/.test(card) &&
      PF.cardTiers([0, 1, 2, 3].map((i) => ({ agentId: `a${i}`, distance: i })), new Set(), flat.cards).size === 1)

  const stage = code('WorldStage.tsx'), probeSrc = readFileSync(join(root, 'src/renderer/webgl-probe.ts'), 'utf8')
  const gate = stage.indexOf('webgl && !lost ? ('), lazyAt = stage.indexOf('<WorldView '), note = stage.indexOf('data-world-no-webgl')
  const orchSrc = orchViewSource()
  ok('world.quality.probe.1 WebGL is PROBED before the lazy load: the stage asks a scratch context in the render that opens the view, renders the lazy WorldView only inside the probe\'s yes, says what and the way back otherwise, and the warm-up fetches nothing on a machine that said no — one shared probe (no imports, released at once), which Orchestrate uses too',
    /import \{ webglAvailable \} from '@renderer\/webgl-probe'/.test(stage) && /const webgl = useMemo\(\(\) => \(on && fits \? probeWebgl\(\) : \(probed \?\? true\)\), \[on, fits\]\)/.test(stage) &&
      gate > 0 && lazyAt > gate && note > lazyAt && (stage.match(/<WorldView /g) ?? []).length === 1 &&
      /The world view needs WebGL, which this machine is not providing right now\./.test(stage) && /data-world-no-webgl[\s\S]{0,400}onClick=\{\(\) => setWorldOn\(false\)\}>Back to canvas/.test(stage) &&
      /if \(!\(probed \?\? probeWebgl\(\)\)\) return\n\s*void loadWorldView\(\)/.test(stage) &&
      !/^import /m.test(probeSrc) && /WEBGL_lose_context/.test(probeSrc) && PROBE.webglAvailable() === false &&
      /import \{ webglAvailable \} from '@renderer\/webgl-probe'/.test(orchSrc) && !/getContext\('webgl/.test(orchSrc))
  ok('world.quality.lost.1 a context LOST at runtime that does not come back within LOST_GRACE_MS lands in the same note (with a retry), not a frozen frame — and one three restores by itself (it prevents the loss, so Chromium gives it back) never does: the scene listens on its own canvas for the loss AND the restore, removes both and the timer in the cleanup fiber runs before its own teardown loses the context, and the stage acts only while the world is on and starts each open clean',
    /addEventListener\('webglcontextlost', lost\)/.test(view) && /addEventListener\('webglcontextrestored', restored\)/.test(view) && /const restored = \(\): void => window\.clearTimeout\(timer\)/.test(view) &&
      /window\.setTimeout\(\(\) => latest\.current\(\), LOST_GRACE_MS\)/.test(view) && /export const LOST_GRACE_MS = \d{3,4}\b/.test(view) &&
      /return \(\) => \{\s*window\.clearTimeout\(timer\)\s*canvas\.removeEventListener\('webglcontextlost', lost\)\s*canvas\.removeEventListener\('webglcontextrestored', restored\)/.test(view) && /<ContextWatch onLost=\{onLost\} \/>/.test(view) &&
      /const onLost = useCallback\(\(\) => \{ if \(onRef\.current\) setLost\(true\) \}, \[\]\)/.test(stage) && /if \(on\) setLost\(false\)/.test(stage) && /data-world-no-webgl=\{lost \? 'lost' : 'none'\}/.test(stage) &&
      /\{lost \? <button type="button" onClick=\{\(\) => setLost\(false\)\}>Try again<\/button> : null\}/.test(stage))
  {
    // The open's (and each tier step's) compile/load/dolly windows are not a trend.
    const S = Q.SETTLE_WINDOWS, L = PF.LOW_WINDOWS, T = Q.TIER_WINDOWS
    const g = Q.createQualityGovernor(2, 'full', S)
    const at = []
    for (let i = 1; i <= S + 2 * L + T + S + L; i++) { const s = g.observe(20); if (s !== null) at.push(`${i}:${s.tier}@${s.dpr}`) }
    const want = [`${S + L}:full@1.5`, `${S + 2 * L}:full@1.25`, `${S + 2 * L + T}:lean@1.25`, `${S + 2 * L + T + S + L}:lean@1`]
    ok('world.quality.settle.1 the governor does not count the first SETTLE_WINDOWS windows of an open, nor those after a TIER step (each recompiles every lit material) — a slow start is not a trend, and with no step back up it would cost the session a tier for good; WorldView makes its governor with them',
      S >= 2 && at.join() === want.join() && /sessionQuality\(\), SETTLE_WINDOWS\)/.test(view), at.join())
  }
  {
    const before = Q.sessionDpr()
    Q.stepSessionDpr(1.5); const a = Q.sessionDpr()
    Q.stepSessionDpr(1.75); const b = Q.sessionDpr()
    Q.stepSessionDpr(NaN); const c = Q.sessionDpr()
    ok('world.quality.session-dpr.1 the governed RATIO is carried across a reopen beside the tier, down only, in memory: a reopened view\'s governor and its first frame start from it (and the first frame under the bloom\'s budget), not from the tier\'s cap',
      before === Infinity && a === 1.5 && b === 1.5 && c === 1.5 && /stepSessionDpr\(step\.dpr\)/.test(view) &&
        /createQualityGovernor\(Math\.min\(window\.devicePixelRatio, sessionDpr\(\)\)/.test(view) && /worldDpr\(sessionDpr\(\), display, qualityPlan\(getWorldQuality\(\)\), ceiling\)/.test(view) &&
        !/localStorage|sessionStorage/.test(code('world-quality.ts').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')))
  }
}

// ── M428: the work's own facts in the room ──────────────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const src = (f) => readFileSync(join(dir, f), 'utf8')
  const meter = (m) => ({ meter: m })
  const A = FX.agentFacts
  ok('world.facts.zero.1 a context under half a percent of its window is not "0% context", a context cap\'s figure under a thousand is not "0k", and a cap under half a cent is not "$0.00" — each zero is omitted like the spend\'s',
    A(meter({ context: 100, window: 200000 })) === null && A(meter({ context: 300, caps: { usd: 0, context: 150000 } })) === null &&
      A(meter({ spentUsd: 1, caps: { usd: 0.004, context: 0 } })).capUsd === undefined && A(meter({ context: 2000, window: 200000 })).contextPct === 1,
    JSON.stringify([A(meter({ context: 100, window: 200000 })), A(meter({ spentUsd: 1, caps: { usd: 0.004, context: 0 } }))]))
  ok('world.facts.1 an agent nothing knows anything about has NO facts (null, never a record of zeros), and each zero is omitted rather than said: a spend that rounds to $0.00, an empty queue, the default backend, a blank model',
    A({}) === null && A({ queued: 0, backend: 'claude', model: '  ' }) === null && A(meter({ spentUsd: 0 })) === null && A(meter({ spentUsd: 0.004 })) === null &&
      A({ queued: 2 }).queued === 2 && A({ backend: 'codex' }).backend === 'codex' && A({ backend: 'acp' }).backend === 'copilot (acp)',
    JSON.stringify([A({}), A(meter({ spentUsd: 0.004 })), A({ backend: 'codex' })]))
  ok('world.facts.2 the figures are kept at the precision the card says them — cents, whole percent, thousands — so the store\'s by-value dedupe drops a meter tick nobody could see',
    A(meter({ spentUsd: 1.234 })).spentUsd === 1.23 && A(meter({ spentUsd: 1.236 })).spentUsd === 1.24 &&
      JSON.stringify(A(meter({ spentUsd: 1.231, context: 124_100, window: 200_000 }))) === JSON.stringify(A(meter({ spentUsd: 1.234, context: 124_300, window: 200_000 }))),
    JSON.stringify(A(meter({ spentUsd: 1.231, context: 124_100, window: 200_000 }))))
  const capsCtx = { usd: 0, context: 150_000, ownUsd: false, ownContext: false }
  ok('world.facts.3 a context percentage needs a MEASURED window — none without one (a guessed window is the confident wrong answer); with a context cap and no window it is the tokens against the cap; with neither, nothing',
    A(meter({ context: 124_000, window: 200_000 })).contextPct === 62 && A(meter({ context: 124_000 })) === null && A(meter({ context: 124_000, window: 0 })) === null &&
      A(meter({ context: 84_400, caps: capsCtx })).contextK === 84 && A(meter({ context: 84_400, caps: capsCtx })).capContextK === 150 &&
      A(meter({ context: 999_000, window: 200_000 })).contextPct === 100)
  const inspector = readFileSync(join(root, 'src/renderer/shell/inspector-fields.ts'), 'utf8')
  ok('world.facts.4 the room\'s context figure and the Work tab\'s Window line are ONE rule (contextUsedPct, shared) — the inspector reads it too, so the two never round one meter differently',
    AS.contextUsedPct(124_000, 200_000) === 62 && AS.contextUsedPct(300_000, 200_000) === 100 && /const used = contextUsedPct\(context, window\)/.test(inspector) &&
      /import \{ contextUsedPct, holdWords, type CapHold, type NodeMeter \} from '@shared\/agent-session'/.test(src('world-facts.ts')))
  const full = { model: 'gpt-5.1-codex', backend: 'codex', spentUsd: 1.2, capUsd: 5, contextPct: 62, branch: 'tc/auth-fix', owner: 'Reviewer', queued: 2 }
  ok('world.facts.5 the fact line reads model · backend · spend (of its cap) · context · branch · teammate · queue, in that order, with money as $x.xx — and a teammate the agent is already named for is not said twice',
    FX.factLine(full, 'api') === 'gpt-5.1-codex · codex · $1.20 of $5.00 · 62% context · on tc/auth-fix · as Reviewer · 2 queued' &&
      FX.factLine(full, 'Reviewer · api').includes('as Reviewer') === false && FX.factLine({ spentUsd: 0.5 }) === '$0.50' &&
      FX.factLine({ contextK: 84, capContextK: 150 }) === '84k of 150k context' && FX.factLine(undefined) === '' &&
      !FX.factParts({ ...full, held: { unit: 'usd', spent: 2.1, limit: 2 } }).some((p) => /held/i.test(p.text)),
    FX.factLine(full, 'api'))
  const usd = { unit: 'usd', spent: 2.1, limit: 2 }, ctxHold = { unit: 'context', spent: 151_000, limit: 150_000, own: true }
  ok('world.facts.6 a hold leads in the decision queue\'s own words (holdWords) standing on their own — only the leading "is " goes — so the room says a hold the way the rest of the app does',
    FX.holdLead(usd) === 'Held at its $2.00 spend cap ($2.10 reported)' && FX.holdLead(ctxHold) === 'Held at its own 150k-token context cap (151k in the conversation)' &&
      [usd, ctxHold].every((h) => `is ${FX.holdLead(h).charAt(0).toLowerCase()}${FX.holdLead(h).slice(1)}` === AS.holdWords(h)),
    FX.holdLead(usd))
  const at = (seq, type, payload) => ({ agentId: 'a', seq, ts: 1000 + seq, type, payload })
  const rec = (status, events) => ({ status, events, lastTs: events.length ? events[events.length - 1].ts : 0, name: 'A' })
  const H = (r, o = {}) => ST.cardHeadline(r, { now: 2000, activity: AC.activityOf(r, 2000), words: 'my words', ...o })
  const failed = [at(1, 'tool_call', { tool: 'Bash', summary: 'npm test', status: 'started', callId: 'x' }), at(2, 'tool_result', { tool: 'Bash', summary: 'npm test', status: 'failed', detail: '1 failed', callId: 'x' })]
  ok('world.facts.7 a hold is a BLOCKER: it takes the card\'s lead (and so the mid-distance chip) in warn amber — second, after a request naming its tool, ahead of a stop, a failure, a conflict and the agent\'s own words',
    H(rec('idle', []), { held: usd }).text === FX.holdLead(usd) && H(rec('idle', []), { held: usd }).tone === 'warn' &&
      H(rec('waiting_approval', []), { held: usd, approval: { toolName: 'Bash' } }).text === 'Asks to run Bash' &&
      H(rec('error', [at(1, 'error', { message: 'boom' })]), { held: usd }).tone === 'warn' && H(rec('working', failed), { held: usd }).tone === 'warn' &&
      H(rec('working', failed), { held: usd, partners: { file: 'b.ts', others: ['z'] } }).text === FX.holdLead(usd) && H(rec('idle', [])).tone === 'said')
  const idle = rec('idle', [])
  ok('world.facts.8 a held agent wears the needs-you badge (the rest layer\'s one state: amber, and its card stands at any distance like a request\'s) and keeps its desk in the LIVE room — but not in the past room, and an idle agent with no hold still leaves',
    FX.badgeFor(idle, 2000, true).kind === 'wants-you' && FX.badgeFor(idle, 2000, true).word === PS.agentWord('wants-you').word && FX.badgeFor(idle, 2000, false).kind === 'idle' &&
      FX.inRoom('idle', true, false) === true && FX.inRoom('idle', true, true) === false && FX.inRoom('idle', false, false) === false && FX.inRoom('working', false, true) === true && FX.inRoom('error', true, false) === true)

  const card = src('WorldCard.tsx'), styles = readFileSync(join(root, 'src/renderer/styles.css'), 'utf8'), roster = src('world-roster.ts')
  const pill = (card.match(/<div className="world-pill"[\s\S]*?\n {10}<\/div>/) ?? [''])[0]
  ok('world.facts.9 the card shows the facts on its FULL card only, CSS shows them only up close (data-tier full) or on the picked robot, and the pill carries none of them',
    /const parts = full \? factParts\(facts, record\.name\) : \[\]/.test(card) && /className="world-card__facts" data-world-facts/.test(card) &&
      /\.world-tag:not\(\[data-tier="full"\]\):not\(\[data-picked\]\) \.world-card__facts \{ display: none; \}/.test(styles) &&
      pill.length > 0 && !/factParts|factLine|facts|parts/.test(pill),
    `pill=${pill.length}`)
  ok('world.facts.10 the PAST room shows none of it — no facts, no hold lead, no held badge, no held desk: they are present-day values (RequestBlock hides its verbs for the same reason) — and the frame loop asks the badge with the same hold the render used, or it would re-render every second',
    /const facts = past \? undefined : ctx\.facts\[agentId\]/.test(card) && /const held = facts\?\.held/.test(card) && /const badge = badgeFor\(record, worldNow\(\), held !== undefined\)/.test(card) &&
      /const hold = replayAt\(\) === null \? getWorldContext\(\)\.facts\[agentId\]\?\.held : undefined/.test(card) && /badgeFor\(rec, n, hold !== undefined\)/.test(card) &&
      /const past = replayAt\(\) !== null/.test(roster) && /subscribeWorldContext\(listener\)/.test(roster))
  const pub = src('useWorldContextPublisher.ts')
  ok('world.facts.11 the publisher derives the facts from what Canvas already holds — the chat store\'s snapshot (meter, model, backend, queue) read NOW, the panel\'s branch and teammate through Canvas\'s own resolutions — and republishes on a chat\'s own notify while the room is up, and only then (no subscription when it is off)',
    /facts: factsOf\(panels, input\.branchOf, input\.teammateNameOf\)/.test(pub) && /const snap = getChat\(id\)\.snapshot/.test(pub) &&
      /\.\.\.\(snap\?\.meter === undefined \? \{\} : \{ meter: snap\.meter \}\)/.test(pub) && /queued: snap\.queued/.test(pub) &&
      /const chatKey = on \? panels\.filter\(isChatPanel\)/.test(pub) && /if \(chatKey === ''\) return/.test(pub) && /subscribeChat\(id, republish\)/.test(pub) &&
      /publishWorldContext\(\{ \.\.\.getWorldContext\(\), facts: factsOf\(/.test(pub))
  const canvasSrc = readFileSync(join(root, 'src/renderer/canvas/Canvas.tsx'), 'utf8')
  ok('world.facts.12 Canvas names the branch from a terminal\'s ACTIVE worktree outcome or a chat\'s task lane (the handoff hook\'s records, never the palette\'s lazy list), and the rail and the room share one teammate-name resolution',
    /status\?\.kind === 'running' && status\.worktree\?\.kind === 'active' \? status\.worktree\.branch : undefined/.test(canvasSrc) && /laneOfPath\(panel\.chat\.cwd, lanes\)\?\.branch/.test(canvasSrc) &&
      /const lane = taskLaneOf\(item\.id\); return lane === undefined/.test(canvasSrc) &&
      // M505. The rail's half moved with the navigator's models: one use in
      // each file, and Canvas hands the hook the SAME resolution.
      (canvasSrc.match(/^\s+teammateNameOf,$/gm) ?? []).length === 1 &&
      (readFileSync(join(root, 'src/renderer/canvas/useNavigatorModels.ts'), 'utf8').match(/^\s+teammateNameOf,$/gm) ?? []).length === 1 &&
      /= useNavigatorModels\(\{[^}]*\bteammateNameOf\b/.test(canvasSrc))
  let n = 0
  const off = CTX.subscribeWorldContext(() => n++)
  const base = { tasks: [], approvals: [], handoffs: [], peers: [] }
  CTX.publishWorldContext({ ...base, facts: { a: A(meter({ spentUsd: 1.231 })) } })
  CTX.publishWorldContext({ ...base, facts: { a: A(meter({ spentUsd: 1.234 })) } })
  CTX.publishWorldContext({ ...base, facts: { a: A(meter({ spentUsd: 1.236 })) } })
  off()
  CTX.publishWorldContext(CTX.EMPTY_CONTEXT)
  ok('world.facts.13 a meter tick the card would not show publishes nothing; a cent does', n === 2, `notified=${n}`)

  const factsSrc = src('world-facts.ts')
  const imports = [...factsSrc.matchAll(/^import [^\n]* from '([^']+)'/gm)].map((m) => m[1])
  ok('world.facts.door.1 world-facts imports the app\'s SHARED vocabulary and the world\'s own pure modules only — nothing from canvas, chat, shell or presence (only the publisher reaches those), no React and no three.js — so verify:world runs every rule in plain node',
    imports.length > 0 && imports.every((m) => /^@shared\//.test(m) || m === '@renderer/panels/panel-state' || /^\.\/world-(scene|context-store)$/.test(m)) && !THREE_DOOR_RE.test(factsSrc) && !/from 'react'/.test(factsSrc),
    imports.join())
}

// ── M429: from a robot to its panel ──────────────────────────────────────────
{
  const dir = join(root, 'src/renderer/world')
  const src = (f) => readFileSync(join(dir, f), 'utf8')
  const door = (can) => ({ canOpen: (id) => can.includes(id) })
  ok('world.open.1 one gate for every way to a panel: a picked id, the LIVE room, a door Canvas registered, and a panel to land on — and the second click of a double-click is a repeat that must leave the pick alone',
    SEL.openableFrom('a', false, door(['a'])) === true && SEL.openableFrom('a', true, door(['a'])) === false && SEL.openableFrom('sim', false, door(['a'])) === false &&
      SEL.openableFrom(null, false, door(['a'])) === false && SEL.openableFrom('a', false, null) === false &&
      SEL.isRepeatClick(1) === false && SEL.isRepeatClick(2) === true && SEL.isRepeatClick(3) === true && SEL.isRepeatClick(0) === false)
  const E = (o = {}) => SEL.enterOpens({ key: 'Enter', repeat: false, modified: false, composing: false, inField: false, onControl: false, overlayOpen: false, ...o })
  ok('world.open.2 Enter is the room\'s only when nothing else owns it — never in a field (the Ask pill sends on Enter), on a focused button (its own activation), in an open menu or dialog, as a chord, mid-IME, or as a held key repeating',
    E() === true && E({ key: 'a' }) === false && E({ inField: true }) === false && E({ onControl: true }) === false && E({ overlayOpen: true }) === false &&
      E({ modified: true }) === false && E({ composing: true }) === false && E({ repeat: true }) === false)
  const robot = src('WorldRobot.tsx')
  const onClick = (robot.match(/onClick=\{\(event\) => \{[\s\S]*?\n {6}\}\}/) ?? [''])[0]
  const onDouble = (robot.match(/onDoubleClick=\{\(event\) => \{[\s\S]*?\n {6}\}\}/) ?? [''])[0]
  ok('world.open.3 a double-click on a robot opens its panel through the room\'s open door (worldActions → Canvas\'s jump), behind the same drag guard as the click, re-picking it first; the click skips its toggle on a repeat, BEFORE it would toggle; and the robot reaches no canvas code and no bridge',
    /if \(event\.delta > CLICK_SLOP_PX \|\| leftAtRef\.current !== null\) return/.test(onDouble) && /selectAgent\(agentId\)/.test(onDouble) &&
      /const actions = worldActions\(\)\n\s*if \(openableFrom\(agentId, replayAt\(\) !== null, actions\)\) actions!\.open\(agentId\)/.test(onDouble) &&
      onClick.indexOf('if (isRepeatClick(event.nativeEvent.detail)) return') > 0 && onClick.indexOf('if (isRepeatClick(event.nativeEvent.detail)) return') < onClick.indexOf('selectAgent(picked ? null : agentId)') &&
      !/from '@renderer\/(canvas|chat|shell|panels\/panels)/.test(robot) && !/window\.canvas/.test(robot),
    `click=${onClick.length} dbl=${onDouble.length}`)
  const store = src('world-context-store.ts'), pub = src('useWorldContextPublisher.ts')
  const canvasSrc = readFileSync(join(root, 'src/renderer/canvas/Canvas.tsx'), 'utf8')
  // M507. canJumpAnywhere moved with the main-owned rows; Canvas still calls them.
  const rowsSrc = /= useMainRows\(\{/.test(canvasSrc) ? readFileSync(join(root, 'src/renderer/canvas/useMainRows.ts'), 'utf8') : ''
  ok('world.open.4 canOpen is on the room\'s door interface and Canvas answers it with jumpAnywhere\'s own two cases (a panel on this canvas, or in another workspace) — and open itself refuses an id it cannot land, BEFORE the room closes (jumpAnywhere drops one silently)',
    /\n {2}canOpen\(agentId: string\): boolean\n/.test(store) && /canOpen: \(agentId\) => canJump\(agentId\)/.test(pub) && /if \(!canJump\(agentId\)\) return\n\s*closeWorld\(\)/.test(pub) &&
      /canJump: canJumpAnywhere,/.test(canvasSrc) &&
      /const canJumpAnywhere = useCallback\(\(panelId: string\): boolean =>\n\s*displayPanelsRef\.current\.some\(\(p\) => p\.rect\.id === panelId\) \|\| workspaceRows\.some\(\(w\) => !w\.active && w\.panelIds\.includes\(panelId\)\)/.test(rowsSrc) &&
      /displayPanelsRef\.current\.some\(\(p\) => p\.rect\.id === panelId\)\) \{ jumpToAttention\(panelId\); return \}/.test(canvasSrc + rowsSrc) && /workspaceRows\.find\(\(w\) => !w\.active && w\.panelIds\.includes\(panelId\)\)/.test(canvasSrc + rowsSrc))
  const card = src('WorldCard.tsx') + src('WorldCardBody.tsx')
  ok('world.open.5 the card\'s Open is on the PICKED robot\'s card only, never in the past room, never for an agent with no panel, never twice on a waiting card (its request has one) — the shared act styling inside the one pointer-taking group — and the request\'s own Open hides for an agent with no panel too',
    /const openable = openableFrom\(agentId, past, actions\)/.test(card) && /const openHere = picked && !waiting && openable/.test(card) &&
      /\{openHere \|\| orchHere \? \(\s*<div className="world-card__actions"[^>]*>\s*\{openHere \? <button type="button" className="world-card__act" onClick=\{\(\) => actions\?\.open\(agentId\)\}/.test(card) &&
      /\{actions !== null && !actions\.canOpen\(agentId\) \? null : <button type="button" className="world-card__act" onClick=\{\(\) => actions\?\.open\(agentId\)\}/.test(card))
  const chrome = src('WorldChrome.tsx'), stage = src('WorldStage.tsx')
  // R-072. Bare Enter glides (`engageFocus`). The open is ⌘Enter, and the
  // `door!.open(id)` has to sit in that step-in handler — a file-wide match
  // stayed green after the glide took the bare-Enter listener.
  const enterAt = chrome.indexOf('const onEnter =')
  const enterEnd = chrome.indexOf("window.addEventListener('keydown', onEnter)")
  const bareEnter = enterAt >= 0 && enterEnd > enterAt ? chrome.slice(enterAt, enterEnd) : ''
  const stepAt = chrome.indexOf("if (chord?.id === 'step-in')")
  const allowAt = chrome.indexOf("if (chord?.id === 'allow')")
  const stepIn = stepAt >= 0 && allowAt > stepAt ? chrome.slice(stepAt, allowAt) : ''
  ok('world.open.6 ⌘Enter (step-in) opens the picked robot — the same gate and the same door — while bare Enter still asks enterOpens and glides in, and Escape and Enter ask the SAME field and overlay selectors',
    /if \(!enterOpens\(facts\) \|\| !isWorldOn\(\)\) return/.test(bareEnter) && /const id = selectedAgent\(\)/.test(bareEnter) && /engageFocus\(id\)/.test(bareEnter) && !/door!\.open\(id\)/.test(bareEnter) &&
      /if \(!openableFrom\(id, replayAt\(\) !== null, door\)\) return/.test(stepIn) && /const id = selectedAgent\(\)/.test(stepIn) && /door!\.open\(id\)/.test(stepIn) &&
      /inField: el\?\.closest\(FIELD_SELECTOR\) != null/.test(chrome) && /overlayOpen: document\.querySelector\(OVERLAY_SELECTOR\) !== null/.test(chrome) &&
      /target\.closest\(FIELD_SELECTOR\) !== null\) return/.test(stage) && /document\.querySelector\(OVERLAY_SELECTOR\) !== null\) return/.test(stage) && !/window\.canvas/.test(chrome))
  ok('world.open.7 the way there is discoverable: the robot\'s hover tooltip (the canvas element\'s title — the card layer is deaf to the pointer, so a title there never shows), the tag\'s label and the button\'s title say it, short, and only when it can open',
    SEL.OPEN_HINT.length <= 64 && /gl\.domElement\.title = leftAtRef\.current === null && openableFrom\(agentId, replayAt\(\) !== null, worldActions\(\)\) \? OPEN_HINT : ''/.test(robot) && /gl\.domElement\.title = ''/.test(robot) &&
      /\$\{openable \? `\. \$\{OPEN_HINT\}` : ''\}/.test(card) && /title=\{OPEN_HINT\} data-world-open/.test(card),
    SEL.OPEN_HINT)
  {
    const view = src('WorldView.tsx'), chrome = src('WorldChrome.tsx')
    ok('world.open.8 a pick is of a robot IN the room: one that leaves the roster lets the pick go, a closed room keeps none (a reopened room is a fresh look — the first Enter after a double-click left for a panel would otherwise go straight back), and the Enter door asks the room itself at the keypress',
      /if \(id !== null && !roster\.some\(\(a\) => a\.agentId === id\)\) selectAgent\(null\)/.test(view) && /useEffect\(\(\) => \(\) => selectAgent\(null\), \[\]\)/.test(view) &&
        /if \(!inRoom\.current\.includes\(id\)\) return/.test(chrome) && /inRoom\.current = roster\.map\(\(a\) => a\.agentId\)/.test(chrome))
    ok('world.open.9 a robot that unmounts under a resting pointer takes its hint and cursor with it — fiber drops an unmounted object from its hovered set with NO pointerout (removeInteractivity) — and a robot mid-leave promises no open',
      /const hovered = useRef\(false\)/.test(robot) && /useEffect\(\(\) => \(\) => \{\s*if \(!hovered\.current\) return\s*gl\.domElement\.style\.cursor = ''\s*gl\.domElement\.title = ''/.test(robot))
  }
}

// ── the richness pass: rim, breath, contact, floor, accessories ─────────────
{
  const dir = join(root, 'src/renderer/world')
  const src = (f) => readFileSync(join(dir, f), 'utf8')
  // The breath: still for an idle (or empty, or only-waiting) room, deeper the busier the room, and only ever brightening.
  const still = SET.trimPulse([]), idle = SET.trimPulse(['idle', 'idle']), waits = SET.trimPulse(['waiting_approval'])
  const some = SET.trimPulse(['working', 'idle', 'waiting_approval']), all = SET.trimPulse(['working', 'thinking'])
  const samples = Array.from({ length: 200 }, (_, i) => SET.trimBreath(i * 0.037, all, false))
  ok('world.rich.1 the trim breathes with the room\'s work: still (depth 0) with nobody busy — empty, all idle, or only waiting (the table\'s amber says that) — deeper and quicker the larger the busy share, and below 0.6 Hz',
    still.depth === 0 && idle.depth === 0 && waits.depth === 0 && some.depth > 0 && all.depth > some.depth && all.hz > some.hz && all.hz < 0.6,
    JSON.stringify({ some, all }))
  ok('world.rich.2 the breath only brightens — 1 at rest, at most 1 + depth — and is EXACTLY 1 for a still room and under reduced motion, so the resting trim is M416\'s',
    samples.every((b) => b >= 1 - 1e-9 && b <= 1 + all.depth + 1e-9) && Math.max(...samples) > 1 + all.depth * 0.9 &&
      SET.trimBreath(1.3, all, true) === 1 && SET.trimBreath(1.3, still, false) === 1)
  const plat = src('WorldPlatform.tsx')
  ok('world.rich.3 the breath is written from the frame loop onto the trim\'s materials — the busy share re-read from the store on a slow beat, never React state — and the room\'s frameloop is still `always`, so it forces no extra frames',
    /trimPulse\(getAgentIds\(\)\.map\(\(id\) => getAgent\(id\)\?\.status\)\)/.test(plat) && /trimBreath\(state\.clock\.elapsedTime, pulse\.current, reduced\)/.test(plat) &&
      /<WorldPlatform arcRadius=\{arcRadius\} reduced=\{reduced\} \/>/.test(src('WorldOffice.tsx')) && /frameloop="always"/.test(src('WorldView.tsx')) && !/useState/.test(plat))
  // The contact blob.
  const rest = SET.contactBlob(0, 1), up = SET.contactBlob(0.16, 1), gone = SET.contactBlob(0, 0), half = SET.contactBlob(0, 0.5)
  ok('world.rich.4 the contact blob is full under a standing robot, smaller and fainter as it hops, and nothing when the body is (popping in, leaving, sunk)',
    rest.scale === 1 && rest.opacity === SET.CONTACT.opacity && up.scale < 1 && up.opacity < rest.opacity && gone.scale === 0 && gone.opacity === 0 && half.opacity < rest.opacity,
    JSON.stringify({ rest, up, half }))
  const robot = src('WorldRobot.tsx')
  ok('world.rich.5 the blob follows the BODY\'s scale and the hopper\'s lift, its material is per robot and disposed, its texture is the shared kit\'s, and it writes no depth; the shell has its sheen rim',
    /contactBlob\(hopper\.current\?\.position\.y \?\? 0, body\)/.test(robot) && /useEffect\(\(\) => \(\) => blobMaterial\.dispose\(\), \[blobMaterial\]\)/.test(robot) &&
      /alphaMap: k\.blobTexture, transparent: true, depthWrite: false/.test(robot) && /sheen: SHELL_RIM\.sheen, sheenRoughness: SHELL_RIM\.roughness/.test(robot))
  // The floor.
  const seams = SET.floorSeams(12, 1.6)
  ok('world.rich.6 the floor\'s tile seams are centred on the table (one through the middle, symmetric), every tile apart, strictly inside the floor — and the paint is a disposed canvas texture on its own plane over the flat top, writing no depth',
    seams.includes(0.5) && seams.every((s, i) => Math.abs(s + seams[seams.length - 1 - i] - 1) < 1e-9) && seams.every((s) => s > 0 && s < 1) &&
      seams.slice(1).every((s, i) => Math.abs((s - seams[i]) * 12 - 1.6) < 1e-9) && SET.floorSeams(0).length === 0 &&
      /useEffect\(\(\) => \(\) => texture\.dispose\(\), \[texture\]\)/.test(plat) && /alphaMap=\{texture\} transparent depthWrite=\{false\}/.test(plat) && /const span = \(half - SLAB\.radius\) \* 2/.test(plat),
    JSON.stringify(seams))
  // The accessories.
  const order = ['a', 'world:you', 'b', 'c', 'd', 'e']
  const picks = order.filter((id) => !id.startsWith('world:')).map((id) => SET.deskAccessory(id, order))
  ok('world.rich.7 a desk\'s accessory comes from the agent\'s seat — the SAME count its tint reads (the board\'s pseudo-agent takes no seat) — so the first four desks differ, the fifth repeats the first on the other end, and it never changes for an agent',
    new Set(picks.slice(0, 4).map((p) => p.kind)).size === 4 && picks[4].kind === picks[0].kind && picks[4].side === -picks[0].side &&
      JSON.stringify(SET.deskAccessory('c', order)) === JSON.stringify(SET.deskAccessory('c', [...order, 'z'])) &&
      PAL.seatIndex('c', order) === 2 && PAL.robotTint('c', order) === PAL.ROBOT_TINTS[2 % PAL.ROBOT_TINTS.length],
    JSON.stringify(picks))
}

// ── M432–M434: Orchestrate ↔ World, the instanced room, the minimap ────────
{
  const dir = join(root, 'src/renderer/world')
  const src = (f) => readFileSync(join(dir, f), 'utf8')
  const code = (f) => src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  buildSync({
    entryPoints: [join(dir, 'world-minimap.ts')], outfile: join(root, 'out/verify/world-minimap.cjs'),
    bundle: true, platform: 'node', format: 'cjs', logLevel: 'error'
  })
  const MAP = require('../out/verify/world-minimap.cjs')
  const canvasSrc = readFileSync(join(root, 'src/renderer/canvas/Canvas.tsx'), 'utf8')
  // M498. Orchestrate's props are laid out in CenterPages.tsx, which Canvas renders.
  const pagesSrc = /<CenterPages\b/.test(canvasSrc) ? readFileSync(join(root, 'src/renderer/canvas/CenterPages.tsx'), 'utf8') : ''
  const orch = orchViewSource()

  // The arrival: held until the room settles, the first member IN the room, kept a grace while none is, then dropped.
  const inRoom = (ids) => (id) => ids.includes(id)
  SEL.requestArrival(['x', 'b', 'c'], 0)
  const none = SEL.takeArrival(inRoom([]), 100)
  const kept = SEL.hasArrival()
  const got = SEL.takeArrival(inRoom(['b', 'c']), 200)
  const cleared = !SEL.hasArrival()
  SEL.requestArrival(['x'], 0)
  SEL.takeArrival(inRoom([]), SEL.ARRIVAL_GRACE_MS + 1)
  const expired = !SEL.hasArrival()
  SEL.requestArrival([], 0)
  ok('world.cross.1 a "View in World" arrival waits for the room: none of it in the room yet keeps it (the feed says every agent a beat after the room opens), the first member standing in it is taken and the request cleared, a request older than ARRIVAL_GRACE_MS is dropped (a stale one would yank the camera on some later open), and an empty one is no request',
    none === null && kept && got === 'b' && cleared && expired && !SEL.hasArrival(), `none=${none} kept=${kept} got=${got} cleared=${cleared} expired=${expired}`)
  const view = code('WorldView.tsx')
  ok('world.cross.2 the rig takes an arrival only on a RESTING frame (a glide mid-transition is dropped by the rig itself), picks the robot and glides to it through the same focus door the tour uses — and Canvas asks for it BEFORE the page change, turning the room on a frame later, from the focused plate\'s chip only',
    /if \(atRest\) \{[\s\S]{0,700}if \(hasArrival\(\)\) \{\s*const id = takeArrival\(\(agentId\) => stations\.current\?\.has\(agentId\) === true, Date\.now\(\)\)\s*if \(id !== null\) \{\s*selectAgent\(id\)\s*api\.current\?\.focus\(id\)/.test(view) &&
      /onViewInWorld=\{\(ids\) => \{\s*requestArrival\(ids, Date\.now\(\)\)\s*leaveForCanvas\(\)\s*requestAnimationFrame\(\(\) => setWorldOn\(true\)\)/.test(pagesSrc) &&
      /props\.onViewInWorld !== undefined && focusedIsOn\(t\.id\) && \(pp\.p\.island\?\.memberIds\.length \?\? 0\) > 0/.test(orch) && /data-orch-platform-world=\{p\.id\} role="button" tabIndex=\{0\}/.test(orch))
  const card = src('WorldCard.tsx'), pub = src('useWorldContextPublisher.ts'), store = src('world-context-store.ts')
  ok('world.cross.3 "View in Orchestrate" is on the PICKED robot\'s card, never in the past room, only for an agent with a panel on THIS canvas (Orchestrate has no row for another workspace\'s or the simulator\'s) — and Canvas makes it the selection before the page switch, the carry every canvas → Orchestrate switch gets',
    /const orchHere = picked && !past && actions !== null && actions\.canOrchestrate\(agentId\)/.test(card) && /data-world-orchestrate>View in Orchestrate</.test(card) &&
      /orchestrate\(agentId: string\): void/.test(store) && /canOrchestrate: \(agentId\) => byId\(agentId\) !== undefined/.test(pub) && /if \(byId\(agentId\) === undefined\) return\s*orchestrate\(agentId\)/.test(pub) &&
      /orchestrate: \(panelId\) => \{\s*selectOnly\(panelId\)\s*setCenterView\('orchestration'\)/.test(canvasSrc))

  // The level of detail: a far robot drops its casters and its halo, with a band so an orbit on the line does not flicker it.
  const L = PF.robotLod
  ok('world.lod.1 robotLod: near up close, far below LOD_FAR_PX, and back to near only past LOD_FAR_PX × LOD_HYSTERESIS — a non-finite measure keeps what it had',
    L(100, null) === 'near' && L(PF.LOD_FAR_PX - 1, null) === 'far' && L(PF.LOD_FAR_PX + 1, 'far') === 'far' && L(PF.LOD_FAR_PX * PF.LOD_HYSTERESIS, 'far') === 'near' &&
      L(PF.LOD_FAR_PX - 1, 'near') === 'far' && L(NaN, 'far') === 'far' && L(NaN, null) === 'near')
  const robot = code('WorldRobot.tsx'), office = code('WorldOffice.tsx')
  ok('world.lod.2 the robot writes its LOD only when it flips — every caster\'s castShadow (no recompile: it moves the mesh in or out of the shadow pass) and the halo — and all six casters are collected',
    /if \(nextLod !== lod\.current\) \{\s*lod\.current = nextLod\s*for \(const mesh of casters\.current\) mesh\.castShadow = nextLod === 'near'\s*if \(halo\.current\) halo\.current\.visible = nextLod === 'near'/.test(robot) &&
      (robot.match(/<mesh ref=\{cast\} [^>]*castShadow \/>/g) ?? []).length === 6)
  ok('world.lod.3 the desks are ONE instanced draw, culled never (its bounds are where the desks started), each desk writing its slot AFTER its glide, hidden when sunk, and its slot freed when it goes — the screen stays a mesh per desk (its glow is its agent\'s)',
    (office.match(/new THREE\.InstancedMesh\(/g) ?? []).length === 1 && /m\.frustumCulled = false/.test(office) && /slots\.write\(mine\.current, g\.visible \? g\.matrixWorld : null\)/.test(office) &&
      /return \(\) => \{ slots\.give\(taken\); mine\.current = -1 \}/.test(office) && (office.slice(office.indexOf('function Desk('), office.indexOf('function MeetingTable(')).match(/<mesh /g) ?? []).length === 1 && /<meshStandardMaterial ref=\{screen\}/.test(office))

  // The minimap: the floor and the map are each other's inverse, a press off the slab lands on its edge, and a small room has none.
  const half = 9
  const pts = [{ x: 0, z: 0 }, { x: 4.5, z: -3 }, { x: -9, z: 9 }]
  const round = pts.every((p) => { const m = MAP.toMap(p, half); const back = MAP.fromMap(m.x, m.y, half); return Math.abs(back.x - p.x) < 1e-9 && Math.abs(back.z - p.z) < 1e-9 })
  const off = MAP.fromMap(-50, MAP.MINIMAP_SIZE + 50, half)
  const plan = { half, camera: { x: 10, z: 10 }, target: { x: 0, z: 0 }, agents: [{ agentId: 'a', at: { x: 1, z: 1 }, waiting: false }] }
  const nudged = { ...plan, camera: { x: 10.001, z: 10 } }
  ok('world.map.1 the minimap maps the floor and back exactly, clamps a press off the slab onto its edge, keys a plan by what it can SHOW (a hair of camera drift re-renders nothing; a robot sent to the table does), and is shown only from MINIMAP_MIN_AGENTS',
    round && off.x === -half && off.z === half && MAP.planKey(plan) === MAP.planKey(nudged) &&
      MAP.planKey(plan) !== MAP.planKey({ ...plan, agents: [{ ...plan.agents[0], waiting: true }] }) && MAP.planKey(null) === '' &&
      !MAP.minimapShown(MAP.MINIMAP_MIN_AGENTS - 1) && MAP.minimapShown(MAP.MINIMAP_MIN_AGENTS), JSON.stringify(off))
  const mini = src('WorldMinimap.tsx'), pure = src('world-minimap.ts')
  ok('world.map.2 the minimap is plain DOM and its rules are pure — neither imports three, fiber or drei — it reaches the scene through the CameraApi (plan, centre, focus), polls it a few times a second rather than per frame, and a dot press picks before it glides',
    !THREE_DOOR_RE.test(mini) && !THREE_DOOR_RE.test(pure) && !/^import(?!.*type)/m.test(pure) && /camera\.current\?\.plan\(\)/.test(mini) && /camera\.current\?\.centre\(floor\.x, floor\.z\)/.test(mini) &&
      /window\.setInterval\(look, POLL_MS\)/.test(mini) && !/useFrame/.test(mini) && /selectAgent\(a\.agentId\)\s*camera\.current\?\.focus\(a\.agentId\)/.test(mini) &&
      /plan\(\): RoomPlan \| null/.test(src('world-set.ts')) && /centre\(x: number, z: number\): void/.test(src('world-set.ts')) && /<WorldMinimap camera=\{camera\} \/>/.test(src('WorldChrome.tsx')))
}

{
  const { readdirSync, statSync } = require('node:fs')
  const hexes = new Set(SP.stateHexes())
  const walk = (dir) => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
  const offenders = []
  for (const file of walk(join(root, 'src', 'renderer', 'world'))) {
    if (!/\.tsx?$/.test(file)) continue
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
    for (const m of text.matchAll(/#[0-9a-fA-F]{6}\b/g)) {
      if (hexes.has(m[0].toLowerCase())) offenders.push(`${file.slice(root.length + 1)}:${m[0]}`)
    }
  }
  ok('rd-world.parity.1 every state colour in world/ is read from state-palette; a literal state hex fails',
    offenders.length === 0 &&
      PAL.stateHexForAgent('waiting_approval') === SP.STATE_PALETTE.dark['--state-needs'] &&
      PAL.stateHexForAgent('error') === SP.STATE_PALETTE.dark['--state-failed'] &&
      PAL.stateHexForAgent('idle') === SP.STATE_PALETTE.dark['--state-idle'] &&
      PAL.stateHexForAgent('thinking') === SP.STATE_PALETTE.dark['--state-working'] &&
      PAL.NIGHT.amber === SP.STATE_PALETTE.dark['--state-needs'] &&
      PAL.NIGHT.ground === '#0b0d12',
    offenders.slice(0, 6).join(', ') || 'clean')
  const srgbToLinear = (channel) => { const c = channel / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  const labOf = (hex) => {
    const n = parseInt(hex.slice(1), 16)
    const r = srgbToLinear((n >> 16) & 255), g = srgbToLinear((n >> 8) & 255), b = srgbToLinear(n & 255)
    const x = r * 0.4124564 + g * 0.3575761 + b * 0.1804375
    const y = r * 0.2126729 + g * 0.7151522 + b * 0.0721750
    const z = r * 0.0193339 + g * 0.1191920 + b * 0.9503041
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
    const fx = f(x / 0.95047), fy = f(y / 1), fz = f(z / 1.08883)
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
  }
  const deltaE = (a, b) => { const A = labOf(a), B = labOf(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) }
  const five = ['--state-working', '--state-needs', '--state-done', '--state-failed', '--state-idle'].map((token) => SP.STATE_PALETTE.dark[token])
  const near = PAL.ROBOT_TINTS.map((hex) => ({ hex, min: Math.min(...five.map((s) => deltaE(hex, s))) })).filter((row) => row.min < 20)
  ok('rd-world.identity.1 no chest-light hue is within Delta-E 20 of a state colour',
    PAL.ROBOT_TINTS.length >= 2 && near.length === 0 && deltaE(PAL.SHELL, SP.STATE_PALETTE.dark['--state-idle']) >= 20,
    near.map((row) => `${row.hex}:${row.min.toFixed(1)}`).join(', ') || 'clear')
}

// ── M705: the World, easier to read ─────────────────────────────────────────
{
  const src = (rel) => readFileSync(join(root, rel), 'utf8')
  const box = (id, x, y, rank = 3, depth = 10, w = 120, h = 20) => ({ id, x, y, w, h, rank, depth })
  // Two pills on the same spot: the nearer stands, the farther folds. Apart, both stand.
  const same = DC.declutter([box('far', 400, 300, 3, 20), box('near', 410, 302, 3, 5)])
  const apart = DC.declutter([box('a', 100, 300), box('b', 400, 300)])
  // A waiting agent outranks a nearer idle one; the pick stands over anything, even another waiting.
  const ranked = DC.declutter([box('idle', 400, 300, 3, 1), box('wait', 400, 300, 1, 30)])
  const picked = DC.declutter([box('wait', 400, 300, 1, 1), box('pick', 400, 300, 0, 50)])
  // Hysteresis: a folded pill 4px clear stays folded; an open pill 4px clear stays open.
  const near = [box('a', 100, 300, 3, 1), box('b', 224, 300, 3, 2)]
  const stays = DC.declutter(near, new Set(['b']))
  const open = DC.declutter(near, new Set())
  // The picked card takes room beside its pill.
  const card = DC.declutter([{ ...box('pick', 100, 300, 0, 1), extra: { dx: 60, dy: -4, w: 200, h: 120 } }, box('under', 200, 380)])
  ok('world.declutter.1 a pill that would land on one already standing folds to its dot: the nearer stands inside a rank, a waiting agent outranks the rest, the pick stands over anything, a folded pill must clear by HYSTERESIS_PX to open, and the picked card takes room too',
    same.has('far') && !same.has('near') && apart.size === 0 && ranked.has('idle') && !ranked.has('wait') && picked.has('wait') && !picked.has('pick') &&
      stays.has('b') && open.size === 0 && card.has('under') && DC.declutter([box('x', NaN, 0), box('y', 0, 0)]).size === 0 &&
      DC.tagRank({ picked: false, focused: true, waiting: true, stopped: false }) === 0 && DC.tagRank({ picked: false, focused: false, waiting: false, stopped: true }) === 2,
    `same=${[...same]} ranked=${[...ranked]} picked=${[...picked]} stays=${[...stays]} card=${[...card]}`)
  const cardSrc = src('src/renderer/world/WorldCard.tsx'), viewSrc = src('src/renderer/world/WorldView.tsx'), declSrc = src('src/renderer/world/world-declutter.ts')
  ok('world.declutter.2 the pass is wired once and runs a few times a second: TagDeclutter is mounted inside the Canvas, throttled by DECLUTTER_MS, measures a pill only while it is open, writes data-crowded and nothing else, and CSS folds a crowded pill to its dot; world-declutter.ts imports nothing',
    (viewSrc.match(/<TagDeclutter \/>/g) ?? []).length === 1 && viewSrc.indexOf('<TagDeclutter />') > viewSrc.indexOf('<Canvas') && viewSrc.indexOf('<TagDeclutter />') < viewSrc.indexOf('</Canvas>') &&
      /now - last\.current < DECLUTTER_MS/.test(cardSrc) && /if \(!folded\.current\.has\(id\)\)/.test(cardSrc) && /tag\.dataset\.crowded = ''/.test(cardSrc) &&
      /\.world-tag\[data-crowded\] \.world-pill > :not\(\.world-dot\) \{ display: none; \}/.test(src('src/renderer/styles.css')) && !/^import /m.test(declSrc))
  // Framing: a point off the view line asks for its offset over the half-angle; one nearer the eye by 1 asks for 1 more.
  const dir = { x: 0, y: 0, z: 1 }
  const t0 = { x: 0, y: 0, z: 0 }
  const tan = Math.tan((34 * Math.PI) / 360)
  const d1 = SET.frameDistance([{ x: 0, y: 2, z: 0 }], t0, dir, 34, 1, 1)
  const d2 = SET.frameDistance([{ x: 3, y: 0, z: 0 }], t0, dir, 34, 2, 1)
  const d3 = SET.frameDistance([{ x: 0, y: 2, z: 1 }], t0, dir, 34, 1, 1)
  const far = SET.isoPose(20)
  const framed = SET.framedPose([{ x: 1, y: 0, z: 1 }, { x: -1, y: 2, z: -1 }], 20, 1.6)
  const lone = SET.framedPose([{ x: 0, y: 0, z: 0 }], 20, 1.6)
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
  ok('world.frame.1 the opening and Fit are framed on the robots: frameDistance is the perspective closed form (offset over tan of the half fov, less the depth already along the line, wider by the aspect), and framedPose stands at VIEW\'s angle, never farther than the slab framing it replaced nor nearer than FRAME_MIN_DISTANCE',
    Math.abs(d1 - 2 / tan) < 1e-9 && Math.abs(d2 - 3 / (tan * 2)) < 1e-9 && Math.abs(d3 - (2 / tan + 1)) < 1e-9 &&
      dist(framed, SET.ORBIT_TARGET) < dist(far, SET.ORBIT_TARGET) && Math.abs(dist(lone, SET.ORBIT_TARGET) - SET.FRAME_MIN_DISTANCE) < 1e-9 &&
      JSON.stringify(SET.framedPose([], 20, 1.6)) === JSON.stringify(far) && /framedPose\(robotPoints\(placed\.values\(\), shift\)/.test(viewSrc),
    `d1=${d1.toFixed(3)} d2=${d2.toFixed(3)} d3=${d3.toFixed(3)}`)
  ok('world.frame.2 the opening move re-frames on the room as it is while the move runs (rest is re-taken from the live stations before each dolly frame), so a room that re-flows after mount does not land with a robot outside the frame',
    /rest\.current = framedPose\(points, arc\.current,[^\n]*\n\s*const at = dollyAt\(rest\.current/.test(viewSrc))
  // Beside the sheet: both ends slide the same way, along the view's left, by half the sheet in world units.
  const pos = { x: 0, y: 5, z: 10 }, tgt = { x: 0, y: 0, z: 0 }
  const moved = SET.besideSheet(pos, tgt, 34, 800)
  const right = SET.besideSheet(pos, tgt, 34, 800, -SET.SHELL_CARD_PX)
  const per = 800 / (2 * Math.hypot(0, 5, 10) * tan)
  ok('world.focus.side.1 while the close-up sheet is open a glide lands its look point in the part of the view the sheet leaves: both ends move along the view\'s left by half the sheet (FOCUS_SHEET_PX) in world units at that distance, a shell card on the right moves them the other way, and the angle is unchanged',
    Math.abs(moved.target.x - -(SET.FOCUS_SHEET_PX / 2) / per) < 1e-9 && moved.target.z === 0 && Math.abs(moved.position.x - moved.target.x) < 1e-9 && moved.position.y === 5 &&
      right.target.x > 0 && /focusedAgent\(\) === null \? \{ position: to, target: toTarget \}|focus === null \? \{ position: to, target: toTarget \} : besideSheet\(/.test(viewSrc),
    `x=${moved.target.x.toFixed(3)}`)
  const stray = ['WorldView.tsx', 'WorldStructure.tsx', 'WorldChrome.tsx', 'WorldMinimap.tsx', 'world-flight.ts'].filter((f) => /goalOf\(/.test(src(`src/renderer/world/${f}`)))
  ok('world.stands.1 everything that looks for a robot asks where it STANDS (standsAt: its home, else its seat), as WorldRobot places it since M448: the camera\'s focus, the minimap\'s plan, ⌘J\'s flight and the file tiles no longer aim at an empty table seat for a waiting robot',
    stray.length === 0 && Z.standsAt({ home: { x: 1, z: 2, facing: 0 }, seat: { x: 9, z: 9, facing: 0 } }).x === 1 && Z.standsAt({ seat: { x: 9, z: 8, facing: 0 } }).z === 8 &&
      (viewSrc.match(/standsAt\(station\)/g) ?? []).length >= 3 && /const slot = here\.home \?\? here\.seat/.test(src('src/renderer/world/WorldRobot.tsx')),
    stray.join(', ') || 'none')
  const chrome = src('src/renderer/world/WorldChrome.tsx'), keys = src('src/shared/shortcuts.ts')
  ok('world.keys.1 ] and [ step the pick through the room in its own order, wrapping, from either end when nothing is picked; a field keeps its brackets; the change is said in a polite live region (name, state, where in the list)',
    SEL.stepPick(['a', 'b', 'c'], null, 1) === 'a' && SEL.stepPick(['a', 'b', 'c'], null, -1) === 'c' && SEL.stepPick(['a', 'b', 'c'], 'c', 1) === 'a' && SEL.stepPick(['a', 'b', 'c'], 'a', -1) === 'c' &&
      SEL.stepPick(['a', 'b'], 'gone', 1) === 'a' && SEL.stepPick([], 'a', 1) === null &&
      SEL.pickAnnouncement('Codex', 'Needs you', 1, 4) === 'Codex, needs you. 2 of 4.' && SEL.pickAnnouncement('Solo', 'Idle', 0, 1) === 'Solo, idle.' &&
      /\{ id: 'world-next', chord: '\]'/.test(keys) && /\{ id: 'world-prev', chord: '\['/.test(keys) &&
      /chord\?\.id === 'world-next' \|\| chord\?\.id === 'world-prev'/.test(chrome) && /if \(inField \|\| event\.repeat\) return/.test(chrome) && /stepPick\(inRoom\.current, selectedAgent\(\)/.test(chrome) &&
      /role="status" aria-live="polite" data-world-pick-said/.test(chrome))
  const panel = src('src/renderer/world/WorldCameraPanel.tsx'), css = src('src/renderer/styles.css')
  ok('world.camera.fold.1 the camera panel opens folded to one row that keeps the tier word, says whether it is open (aria-expanded), and stands aside while the close-up is open; its Fit asks the rig to frame the room rather than pushing a plan-view pose',
    /useState\(false\)/.test(panel) && /aria-expanded=\{open\}/.test(panel) && /hidden=\{!open\}/.test(panel) && /camera\.current\?\.fit\(\)/.test(panel) && !/apply\(fitRoom\(/.test(panel) &&
      /\.world-view\[data-world-focus\] \.world-camera \{ display: none; \}/.test(css))
  ok('world.chip.1 an ask or a card\'s lead is ink on the solid pill colour, its tone a bar on the edge: amber text on the frosted chip read at about 1.4:1 in the dark room',
    /\.world-tag \.world-chip\[data-ask\] \{\s*--world-chip-tone: transparent;\s*background: var\(--world-holo-solid\);\s*color: var\(--world-holo-ink\);/.test(css) &&
      /box-shadow: inset 3px 0 0 var\(--world-chip-tone\)/.test(css) && /\.world-tag \.world-chip\[data-ask\] \{ --world-chip-tone: var\(--state-needs\);/.test(css))
}

const failures = results.filter((r) => !r.pass)
console.log(`\n${results.length - failures.length}/${results.length} checks passed`)
process.exitCode = failures.length ? 1 : 0
