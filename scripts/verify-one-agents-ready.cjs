'use strict'
/* Run with: node scripts/verify-one-agents-ready.cjs
   M1253. What a room does near the end of a plan: one at a time, then something else where that is allowed, or a wait
   until it opens again. What goes wrong silently: a room that stands still for a figure nobody reported, and an agent
   you fixed that is moved all the same. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-agents-ready.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `export * from './src/renderer/one/agents/ready'\nexport { readyIn } from './src/renderer/one/agents/keep-ready'\nexport { waitsIn, noteWait, STALE } from './src/renderer/one/agents/plan-waits'\nexport { Waits } from './src/renderer/one/agents/Waits'\nexport { createElement } from 'react'\nexport { renderToStaticMarkup } from 'react-dom/server'\nexport { emptyTeammate } from './src/shared/teammates'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', loader: { '.css': 'empty' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const say = (x) => JSON.stringify(x)
const T = new Date(2026, 11, 24, 12, 0).getTime(), HOUR = 3600e3
const MODELS = [{ value: 'big', name: 'Big', says: 'For hard work', standard: true }, { value: 'small', name: 'Small', says: 'For simpler tasks' }]
const facts = (backend, windows, more = {}) => ({ backend, installed: true, signIn: 'found', signedIn: true, models: { kind: 'list', at: T, models: MODELS }, plan: windows === null ? { kind: 'silent', why: 'Not said' } : { kind: 'reported', at: T, windows }, ...more })
const week = (used, more = {}) => ({ name: '7 days', used, resetsAt: T + 5 * HOUR, ...more })

const M = require(out)
const ann = (engine) => ({ ...M.emptyTeammate('ann', 'Ann', 0), ...(engine === undefined ? {} : { engine: { at: 0, by: 'lead', ...engine } }) })
const ask = (f, more = {}) => ({ mate: ann(), item: {}, piece: { stage: 'building', builders: [] }, facts: f, optIn: false, busy: [], now: T, ...more })
const kind = (f, more) => M.ready(ask(f, more)).kind

ok('ready.known.1 with no figure reported, or nobody asked yet, work goes on however many are at it', kind([], { busy: ['claude'] }) === 'now' && kind([facts('claude', null)], { busy: ['claude', 'claude'] }) === 'now')
{
  const near = M.ready(ask([facts('claude', [week(0.9)])], { busy: ['claude'] }))
  ok('ready.near.1 near the end its agents go one at a time, and it says how much is used and when it opens', near.kind === 'wait' && near.until === T + M.AGAIN && near.why.includes('90%') && near.why.includes('one at a time') && /opens again/.test(near.why), say(near))
  ok('ready.near.2 alone it goes on, and one on another plan slows nobody down', kind([facts('claude', [week(0.9)])]) === 'now' && kind([facts('claude', [week(0.9)])], { busy: ['codex'] }) === 'now')
}
{
  const full = [facts('claude', [week(1)])], w = M.ready(ask(full))
  ok('ready.out.1 at the end it waits for the time the service gave and a minute more, and starts again by itself then', w.kind === 'wait' && w.until === T + 5 * HOUR + M.LATE && /Ann goes on at/.test(w.why) && kind(full, { now: T + 5 * HOUR + 1 }) === 'wait' && kind(full, { now: T + 5 * HOUR + M.LATE + 1 }) === 'now', say(w))
  const bare = M.ready(ask([facts('claude', [week(1, { resetsAt: undefined })])]))
  ok('ready.out.2 with no time given it says none', bare.kind === 'wait' && bare.until === T + M.ASK_LATER && /as soon as it takes work again$/.test(bare.why), say(bare))
}
{
  const both = [facts('claude', [week(1)]), facts('codex', [week(0.2)])]
  const to = M.otherwise(ask(both))?.engine
  ok('ready.other.1 with another program ready the agent goes on with that, as the lead’s choice and with its reason', to?.backend === 'codex' && to.by === 'lead' && /no more of your 7 days/.test(to.why), say(to))
  ok('ready.other.2 never one you chose for or put back, nor where the task names its program', M.otherwise(ask(both, { mate: ann({ by: 'you', backend: 'claude', fixed: true }) })) === undefined && M.otherwise(ask(both, { mate: ann({ by: 'you' }) })) === undefined && M.otherwise(ask(both, { item: { backend: 'claude' } })) === undefined)
  ok('ready.other.3 nor to a program near its own end, or not signed in, or for a few minutes', M.otherwise(ask([both[0], facts('codex', [week(0.9)])])) === undefined && M.otherwise(ask([both[0], facts('codex', [week(0)], { signedIn: false })])) === undefined && M.otherwise(ask([facts('claude', [week(1, { resetsAt: T + 60_000 })]), both[1]])) === undefined)
  const own = M.otherwise(ask([facts('claude', [week(1, { only: 'Big' })]), both[1]]))?.engine
  const aged = [{ ...MODELS[0] }, { value: 'old', name: 'Old', says: 'For hard work', older: true }]
  ok('ready.other.5 never to a model its maker has replaced', M.otherwise(ask([facts('claude', [week(1, { only: 'Big' })], { models: { kind: 'list', at: T, models: aged } })])) === undefined)
  ok('ready.other.4 where only one model’s share is used up it stays with its program and takes another model', own?.backend === 'claude' && own.model === 'small', say(own))
}
{
  const no = M.ready(ask([facts('claude', null, { installed: false })]))
  ok('ready.no.1 a program that is not there is said before any work is given, with the line that mends it', no.kind === 'no' && /Ann cannot start: .*not installed/.test(no.why) && /npm|curl|brew/.test(no.why), say(no))
}
{
  const both = [facts('claude', [week(1)]), facts('codex', [week(0.1)])], sits = { goesOn: { backend: 'codex' } }
  ok('ready.goes-on.1 one that has a side of the work is judged by the conversation it has, and is not moved', kind(both, sits) === 'now' && M.otherwise(ask(both, { goesOn: { backend: 'claude' } })) === undefined && kind(both, { goesOn: { backend: 'claude' } }) === 'wait')
}
{
  const s = (events = []) => ({ itemId: 'i', events }), room = (more = {}) => ({ id: 'r', plan: [{ itemId: 'i' }], handovers: [s()], team: [], ...more })
  const w = (agentId, until, more = {}) => ({ itemId: 'i', agentId, why: agentId, until, at: T, ...more })
  const two = M.waitsIn(room(), [w('t:ann', T + 9e6), w('t:bob', T + 5e6)], T)
  ok('ready.waits.1 a piece of work is listed once, by whoever can take it soonest', two.length === 1 && two[0].agentId === 't:bob', say(two))
  const given = room({ handovers: [s([{ kind: 'assigned', at: T, agent: 't:ann', stage: 'building' }])] })
  ok('ready.waits.2 nothing is listed once nobody asks about it, in a room you stopped, for another room, or for who no longer has it',
    M.waitsIn(room(), [w('t:ann', T)], T + M.STALE).length === 0 && M.waitsIn(room({ stopped: { at: T } }), [w('t:ann', T)], T).length === 0 && M.waitsIn(room({ plan: [] }), [w('t:ann', T)], T).length === 0 && M.waitsIn(given, [w('t:bob', T)], T).length === 0 && M.waitsIn(given, [w('t:ann', T)], T).length === 1)
}
;(async () => {
  const saved = [], asked = [], pause = () => new Promise((r) => setTimeout(r, 5))
  let told = [facts('claude', [week(1, { resetsAt: Date.now() + 5 * HOUR })]), facts('codex', [])], give, broken = false, kept = [{ ...ann(), focus: 'You changed this a moment ago' }]
  global.window = { canvas: { env: { engines: (again) => { asked.push(again); return new Promise((r) => { give = () => r(told) }) } }, teammate: { list: async () => kept, save: async (t) => { if (broken) throw new Error('disk'); saved.push(t) } } } }
  const engine = { teammates: [ann()], workItemsRef: { current: [{ id: 'i' }] }, panelsRef: { current: [] }, rooms: { get: () => [] }, reloadTeammates: async () => { engine.teammates = [saved.at(-1)] } }
  const room = M.readyIn({ current: engine }), s = { stage: 'building', builders: [], breakers: [], readers: [] }, item = { id: 'i' }
  const first = [room.ready('ann', item, s), room.ready('ann', item, s)]
  give(); await pause()
  ok('ready.window.1 until the programs have answered once no work is given, and they are asked once', first.every((r) => r.kind === 'wait' && r.until - Date.now() < 10_000) && asked.length === 1, say({ first, asked }))
  const twice = [room.ready('ann', item, s), room.ready('ann', item, s)]
  await pause()
  const after = room.ready('ann', item, s)
  ok('ready.window.2 asked by the room, a used-up agent is moved once, without taking back what you changed since, and is then ready', twice.every((r) => r.kind === 'wait' && r.until - Date.now() < 10_000) && saved.length === 1 && saved[0].focus !== undefined && saved[0].engine.backend === 'codex' && after.kind === 'now' && asked.length === 1, say({ twice, saved: saved.length, after }))

  engine.teammates = [ann({ by: 'you', backend: 'claude', fixed: true })]; told = [facts('claude', [week(0.5)])]
  await pause()
  const since = Date.now(); await pause()
  const before = room.full('ann', item, since), again = room.full('ann', item, since)
  told = [facts('claude', [week(1, { resetsAt: Date.now() + HOUR })])]; give(); await pause()
  const then = room.full('ann', item, since)
  ok('ready.full.1 a turn that failed is judged by what its service says after it, asked for once', before === 'asking' && again === 'asking' && asked.length === 2 && asked[1] === true && then === 'full', say({ before, again, then, asked }))
  const shown = (r) => M.renderToStaticMarkup(M.createElement(M.Waits, { room: { id: 'r', plan: [{ itemId: 'i' }], handovers: [], team: [], ...r }, title: () => 'The parser' }))
  ok('ready.shown.1 the room says what waits, why and until when, and draws nothing where nothing waits', /role="status"/.test(shown({})) && /“The parser” waits. Claude Code has no more of your 7 days[^.]*\. Ann goes on /.test(shown({})) && shown({ plan: [] }) === '', shown({}))
  const later = Date.now(); await pause(); room.full('ann', item, later); told = [facts('claude', [week(0.5)])]; give(); await pause()
  ok('ready.full.2 with room left in its plan the turn failed for another reason', room.full('ann', item, later) === null && room.full('nobody', item, later) === null)
  const reset = (now, o = {}) => { told = now; for (const k of Object.keys(engine)) if (!(k in base)) delete engine[k]; Object.assign(engine, base, o) }
  const base = { ...engine, teammates: [], panelsRef: { current: [] }, rooms: { get: () => [] } }
  const late = async () => { give?.(); await pause() }

  // Another agent asks the cheap way just after the failure, and main answers from memory.
  reset([facts('claude', [week(0.9)])], { teammates: [ann(), { ...ann(), id: 'bob', name: 'Bob' }] })
  const clock = Date.now; let ahead = 120_000; Date.now = () => clock() + ahead
  const fail = Date.now(); await pause(); room.ready('bob', item, s); await late()
  const n = asked.length, one = room.full('ann', item, fail), two = room.full('ann', item, fail)
  told = [facts('claude', [week(1, { resetsAt: Date.now() + HOUR })])]; await late()
  ok('ready.fresh.1 an answer from memory given after the failure is not taken for what the service says', one === 'asking' && two === 'asking' && asked.length === n + 1 && asked.at(-1) === true && room.full('ann', item, fail) === 'full', say({ one, two, asked }))
  // Seen an hour later.
  ahead += HOUR * 2; const old = Date.now() - HOUR
  const slow = room.full('ann', item, old); told = [facts('claude', [week(1, { resetsAt: Date.now() + HOUR })])]; await late()
  ok('ready.fresh.2 a failure seen an hour late still waits for the answer', slow === 'asking' && room.full('ann', item, old) === 'full', say(slow))
  // Another workspace on the screen and back: a new runner.
  ahead += HOUR * 2; const other = M.readyIn({ current: engine }); other.full('ann', item, old); told = [facts('claude', [week(0)])]
  const ping = () => { other.ready('ann', item, s) }; ping(); await late(); ping(); await late()
  ok('ready.fresh.3 that it was the plan is known to the window, so a new runner still goes on', other.full('ann', item, old) === 'open', String(other.full('ann', item, old)))

  // One at a time, though every room asks before any has given anything.
  ahead += HOUR; reset([facts('claude', [week(0.9, { resetsAt: Date.now() + 9 * HOUR })])], { teammates: [ann(), { ...ann(), id: 'bob', name: 'Bob' }] }); ping(); await late()
  const a = other.ready('ann', item, s), b = other.ready('bob', { id: 'j' }, s)
  ok('ready.near.3 two asked in the same moment do not both start', a.kind === 'now' && b.kind === 'wait' && b.why.includes('one at a time'), say({ a, b }))
  ahead += 10_000
  ok('ready.near.4 one told to start that then got nothing holds nobody up', other.ready('bob', { id: 'j' }, s).kind === 'now')
  const at = (more) => [{ id: 'r', plan: [{ itemId: 'k' }], team: [{ agentId: 't:ann' }], handovers: [{ itemId: 'k', events: [{ kind: 'assigned', at: 1, by: 'lead', agent: 't:ann' }, ...(more.events ?? [])] }], ...more.room }]
  const beside = (more) => { ahead += 30_000; engine.rooms = { get: () => at(more) }; return other.ready('bob', { id: 'j' }, s).kind }
  ok('ready.near.5 work that waits for you, or in a room you stopped, holds nobody else up, and work that goes on does', beside({}) === 'wait' && beside({ events: [{ kind: 'blocked', at: 2, why: 'x' }] }) === 'now' && beside({ room: { stopped: { at: 1 } } }) === 'now')

  {
    // Ann's model has no more; the plan as a whole is near its end.
    const plan = [week(0.9, { resetsAt: Date.now() + 90 * HOUR }), week(1, { only: 'Big', resetsAt: Date.now() + 90 * HOUR })], big = { kind: 'chat', rect: { id: 'p' }, chat: { cwd: '/a', teammateId: 'ann', agentOptions: { model: 'big' } } }
    ahead += HOUR
    const small = { by: 'you', backend: 'claude', model: 'small' }
    reset([facts('claude', plan)], { teammates: [ann(small), { ...ann(small), id: 'bob', name: 'Bob' }], panelsRef: { current: [big] }, workItemsRef: { current: [{ id: 'k', panelId: 'p' }] }, rooms: { get: () => [{ ...at({})[0], team: [{ agentId: 't:ann', panelId: 'p' }] }] } })
    const when = Date.now(); other.full('ann', { id: 'k' }, when); await late()
    const working = other.ready('bob', { id: 'j' }, s).kind, parked = other.full('ann', { id: 'k' }, when), then = other.ready('bob', { id: 'j' }, s).kind
    ok('ready.near.6 one who waits half way for its own model’s share holds nobody else up, and is judged by the model its conversation runs on', working === 'wait' && parked === 'full' && then === 'now', say({ working, parked, then }))
  }

  ahead += HOUR
  reset([facts('claude', [week(0.9, { resetsAt: Date.now() + 90 * HOUR })])], { teammates: [ann(), { ...ann(), id: 'bob', name: 'Bob' }], rooms: { get: () => at({ room: { stopped: { at: 1 } } }) } })
  other.ready('bob', { id: 'j' }, s); await late(); ahead += 60_000
  ok('ready.near.7 one who has work already, in a room you stopped, is asked first and holds nobody else up', other.ready('ann', { id: 'j' }, s).kind === 'now' && other.ready('bob', { id: 'j' }, s).kind === 'now')

  // Signed out, said, and signed in.
  ahead += HOUR; reset([facts('claude', null, { signedIn: false })], { teammates: [ann()] }); ping(); await late()
  const ask1 = other.ready('ann', item, s); await late(); const no = other.ready('ann', item, s)
  told = [facts('claude', null)]; ahead += 15_000
  const retry = other.ready('ann', item, s); await late()
  ok('ready.no.2 tried again after you signed in, the programs are asked again before it is refused', ask1.kind === 'wait' && no.kind === 'no' && /Nobody is signed in/.test(no.why) && retry.kind === 'wait' && other.ready('ann', item, s).kind === 'now', say({ ask1, no, retry }))

  ahead += HOUR; reset([facts('claude', null, { signedIn: false })], { teammates: [ann()] }); ping(); await late()
  const seldom = []; for (let i = 0; i < 3; i += 1) { ahead += 60_000; seldom.push(other.ready('ann', item, s).kind); await late() }
  ok('ready.no.3 looked at only once a minute, as in a hidden window, it is still said', seldom.includes('no'), say(seldom))

  // The conversation it has on this work, and not the one it sits in now.
  ahead += HOUR
  const chat = (id, backend, cwd) => ({ kind: 'chat', rect: { id }, chat: { cwd, teammateId: 'ann', backend } })
  reset([facts('claude', [week(1, { resetsAt: Date.now() + 9 * HOUR })]), facts('codex', [])], { teammates: [ann({ backend: 'codex' })], workItemsRef: { current: [{ id: 'i', panelId: 'p1' }] }, panelsRef: { current: [chat('p1', 'claude', '/a'), chat('p2', 'codex', '/b')] }, rooms: { get: () => [{ id: 'r', plan: [], handovers: [], team: [{ agentId: 't:ann', panelId: 'p2' }] }] } })
  ping(); await late()
  ok('ready.goes-on.2 work it built is judged by the conversation it has there, and new work by what it runs on now', other.ready('ann', item, { ...s, builders: ['t:ann'] }).kind === 'wait' && other.ready('ann', { id: 'new' }, s).kind === 'now')

  broken = true; reset(told, { teammates: [ann()] }); kept = [ann()]
  other.ready('ann', item, s); await pause()
  ok('ready.window.3 a move that cannot be saved is a wait, and the room says so', /“The parser” waits/.test(shown({})) && saved.length === 1)
  Date.now = clock
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})()
