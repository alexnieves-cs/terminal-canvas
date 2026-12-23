'use strict'
/* Run with: node scripts/verify-one-room-acts.cjs
   M1111 and M1112. What a person does in a room (stop everybody, go on, give
   it to somebody else, send it back, drop it), and what the room shows about
   it. The room record is the real one; the conversations are stand-ins that
   write down what they were told to do. */
const { build } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-room-acts.cjs')
const chats = (globalThis.__chats = new Map()), order = (globalThis.__order = [])
const stubs = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /chat\/(ChatConversation|chat-store)$/ }, (a) => ({ path: a.path, namespace: 'stub' }))
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: `
    export const getChat = (p) => globalThis.__chats.get(p) ?? { snapshot: null, turns: [], live: null, refusal: null }
    export const answerRequest = (...a) => { globalThis.__order.push(['answer', ...a]) }` }))
} }
const change = (n) => ({ base: 'a'.repeat(40), content: String(n).repeat(32) })
const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }

async function main() {
  await build({
    stdin: { resolveDir: ROOT, loader: 'ts', contents: `
      export * from './src/shared/rooms'
      export * from './src/renderer/one/room/acts'
      export * from './src/renderer/one/room/view'
      export { createRoomsClient } from './src/renderer/rooms/rooms-client'` },
    outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', plugins: [stubs], loader: { '.css': 'empty' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
  })
  const M = require(out)
  let now = 1_000_000
  const tick = () => (now += 1000)
  globalThis.window = { canvas: { agentSession: { interrupt: async (p) => { order.push(['interrupt', p]); const c = chats.get(p); chats.set(p, { ...c, snapshot: { ...c.snapshot, status: 'ready', pending: [] } }); return true } } } }

  /** Ann builds t1, Bob and Cat are free, t2 has not begun. */
  async function room(o = {}) {
    chats.clear(); order.length = 0
    let stored = [must(M.newRoom({ id: 'r', name: 'Web', goal: 'Export', at: tick() })), must(M.newRoom({ id: 'other', name: 'API', goal: 'x', at: tick() }))]
    let m = 0
    const move = (act) => { stored = must(M.makeMove(stored, act, { id: `m${(m += 1)}`, at: tick(), by: 'you' })) }
    move({ kind: 'plan', roomId: 'r', work: ['t1', 't2'].map((itemId) => ({ itemId })) })
    for (const a of ['ann', 'bob', 'cat']) { move({ kind: 'hire', roomId: 'r', agentId: `t:${a}`, panelId: a }); chats.set(a, { snapshot: { id: a, status: 'ready', pending: [], queued: 0 }, turns: [], live: null, refusal: null }) }
    for (const [item, e] of o.events ?? [['t1', { kind: 'assigned', agent: 't:ann', by: 'lead' }]]) { const t = tick(); stored = [must(M.recordHandover(stored[0], item, { at: t, ...e, ...(e.checks ? { checks: e.checks.map((c) => ({ ...c, startedAt: t - 2, at: t - 1 })) } : {}) }, [])), ...stored.slice(1)] }
    for (const p of o.busy ?? ['ann']) chats.get(p).snapshot.status = 'streaming'
    const door = {
      list: async () => structuredClone(stored),
      save: async (_w, s) => { order.push(['save']); const next = new Map(stored.map((r) => [r.id, r])); for (const r of s.rooms) { if (next.get(r.id)?.rev !== r.rev) return { kind: 'stale', rooms: structuredClone(stored) }; next.set(r.id, { ...r, rev: r.rev + 1 }) } stored = [...next.values()]; return { kind: 'saved', rooms: structuredClone(stored) } }
    }
    const rooms = M.createRoomsClient(door, 'w'); await rooms.load()
    return { engine: { rooms, workItems: [] }, get: () => stored[0], all: () => stored, state: (i = 't1') => M.handoverState(stored[0].handovers.find((h) => h.itemId === i)), kinds: (i = 't1') => (stored[0].handovers.find((h) => h.itemId === i)?.events ?? []).map((e) => e.kind).join(' ') }
  }
  const built = [['t1', { kind: 'assigned', agent: 't:ann', by: 'lead' }], ['t1', { kind: 'built', agent: 't:ann', change: change(1), said: 'Made it. {"verdict":"x"}' }]]
  const at = Date.now
  Date.now = () => tick()

  { const w = await room({ busy: ['ann', 'bob'] })
    const no = await M.stopRoom(w.engine, 'r')
    ok('one-acts.stop.1 stopping everybody is written down before any turn is ended, and ends every turn that is going', no === null && w.get().stopped > 0 && order[0][0] === 'save' && order.filter((x) => x[0] === 'interrupt').map((x) => x[1]).sort().join() === 'ann,bob', JSON.stringify(order))
    const start = M.startProblem(w.get(), 't2', []), auto = M.ruleAccepts({ ...w.get(), rule: 'go' }, { risk: 'low' })
    ok('one-acts.stop.2 while it is stopped nothing starts and the rule accepts nothing, and both say why', /stopped everybody/.test(typeof start === 'string' ? start : JSON.stringify(start)) && /stopped everybody/.test(JSON.stringify(auto)), JSON.stringify({ start, auto }))
    const read = (rooms) => M.parseRooms(JSON.parse(JSON.stringify(rooms)), [])
    const back = read(w.all())
    ok('one-acts.stop.3 a room that was stopped is still stopped after a restart, and a mark that cannot be read counts as stopped', back?.[0].stopped === w.get().stopped && M.parseRooms(JSON.parse(JSON.stringify([{ ...w.get(), stopped: 'yes' }])), [])?.[0].stopped === 0, JSON.stringify(back).slice(0, 300))
    const before = w.kinds(); const no2 = await M.goOnRoom(w.engine, 'r')
    ok('one-acts.stop.4 going on gives the work back to whoever had it, on your word, and to nobody else', no2 === null && w.get().stopped === undefined && w.kinds() === `${before} assigned` && w.state().agent === 't:ann' && w.kinds('t2') === '', w.kinds()) }

  { const w = await room()
    const no = await M.giveTo(w.engine, 'r', 't1', 't:bob')
    ok('one-acts.give.1 the one who had it stops before somebody else is given it', no === null && order.map((x) => x[0]).join() === 'interrupt,save' && w.state().agent === 't:bob', JSON.stringify(order)) }
  { const w = await room({ events: [...built, ['t1', { kind: 'assigned', agent: 't:bob', by: 'lead' }]], busy: ['bob'] })
    const list = M.takersOf(w.all(), w.get(), 't1')
    ok('one-acts.give.2 everybody is listed with the reason when they may not have it: whoever built it never checks it', list.length === 3 && list[0].agentId === 't:cat' && list[0].no === undefined && list.find((t) => t.agentId === 't:ann').no !== undefined && list.find((t) => t.agentId === 't:bob').no !== undefined, JSON.stringify(list))
    const no = await M.giveTo(w.engine, 'r', 't1', 't:ann')
    ok('one-acts.give.3 and asking for it anyway is refused in words, not only greyed out', typeof no === 'string' && w.state().agent !== 't:ann', String(no)) }
  { const w = await room({ events: [...built, ['t1', { kind: 'assigned', agent: 't:bob', by: 'lead' }], ['t1', { kind: 'held', agent: 't:bob', change: change(1), checks: [{ key: 'k', panelId: 'c', command: 'x', exitCode: 0, startedAt: 1, at: 2, tested: change(1), change: change(1) }], required: ['x'] }], ['t1', { kind: 'assigned', agent: 't:cat', by: 'lead' }], ['t1', { kind: 'read', agent: 't:cat', change: change(1), clean: true, said: 'fine' }]], busy: [] })
    const name = (a) => ({ 't:ann': 'Ann', 't:bob': 'Bob', 't:cat': 'Cat' })[a]
    const waits = M.waitingFor(w.get(), { requests: [], requestsOf: () => [] })
    ok('one-acts.show.1 the one who built it brings it, and the card says who tried to break it and who read it', M.bringerOf(w.get(), waits[0]) === 't:ann' && M.storyOf(w.get(), 't1', name) === 'Bob could not break it. Cat read it cold and would keep it.', JSON.stringify({ waits, s: M.storyOf(w.get(), 't1', name) }))
    const talk = M.talkOf(w.get())
    ok('one-acts.show.2 each line says who said it to whom, in their own words without the machine part', talk.map((l) => `${l.from}>${l.to}`).join() === 't:ann>t:bob,t:bob>t:cat,t:cat>you' && talk[0].text === 'Made it.', JSON.stringify(talk))
    const no = await M.sendBack(w.engine, 'r', 't1', 'Say hello as well')
    ok('one-acts.back.1 sending it back keeps your words on the task and puts it back to fixing', no === null && w.state().stage === 'fixing' && M.talkOf(w.get()).pop().text === 'Say hello as well', JSON.stringify(w.state())) }
  { const w = await room()
    const no = await M.drop(w.engine, 'r', 't1')
    ok('one-acts.drop.1 dropping work ends the turn of whoever had it', no === null && w.state().stage === 'dropped' && order.some((x) => x[0] === 'interrupt' && x[1] === 'ann'), JSON.stringify([order, w.state()])) }
  Date.now = at
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  process.exit(failed === 0 ? 0 : 1)
}
main().catch((e) => { console.error(e); process.exit(1) })
