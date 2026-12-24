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
    export const subscribeChat = () => () => {}, touchChat = () => {}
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
  /** How each agent takes being stopped: `ms` it needs, `deaf` to a request (Codex, Copilot), `never` ends. */
  const ways = new Map()
  const end = (p, status) => { const w = ways.get(p) ?? {}; if (w.never) return; setTimeout(() => { const c = chats.get(p); order.push(['ended', p]); chats.set(p, { ...c, snapshot: { ...c.snapshot, status, pending: [] } }) }, w.ms ?? 0) }
  globalThis.window = { canvas: { worktree: { list: async () => { if (globalThis.__blind) throw new Error('no git'); return [{ id: 'wt1', path: '/w/one' }] } }, agentSession: {
    interrupt: async (p) => { order.push(['interrupt', p]); if (ways.get(p)?.deaf) return false; end(p, 'ready'); return true },
    terminate: async (p) => { order.push(['terminate', p]); end(p, 'exited'); return true },
    cancelQueued: async (p) => { order.push(['cancel', p]); const c = chats.get(p); chats.set(p, { ...c, snapshot: { ...c.snapshot, queued: 0 } }); return 1 }
  } } }

  /** Ann builds t1, Bob and Cat are free, t2 has not begun. */
  async function room(o = {}) {
    chats.clear(); ways.clear(); order.length = 0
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
    return { engine: { rooms, workItems: [], workItemsRef: { current: [{ id: 't1', worktreeId: 'wt1' }, { id: 't2' }] }, panelsRef: { current: (o.panels ?? []).map(([id, cwd, teammateId]) => ({ kind: 'chat', rect: { id }, chat: { cwd, teammateId } })) }, teammates: [{ id: 'ann', name: 'Ann' }, { id: 'bob', name: 'Bob' }] }, move: async (item, e) => { const t = tick(); await rooms.change((rs) => { const r = M.recordHandover(rs[0], item, { at: t, ...e }, []); return r.ok ? { ok: true, value: [r.value, ...rs.slice(1)] } : r }) }, get: () => stored[0], all: () => stored, state: (i = 't1') => M.handoverState(stored[0].handovers.find((h) => h.itemId === i)), kinds: (i = 't1') => (stored[0].handovers.find((h) => h.itemId === i)?.events ?? []).map((e) => e.kind).join(' ') }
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
    ok('one-acts.give.1 the one who had it stops before somebody else is given it', no === null && order.map((x) => x[0]).join() === 'cancel,interrupt,ended,save' && w.state().agent === 't:bob', JSON.stringify(order)) }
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
  { const w = await room(); ways.set('ann', { ms: 300 })
    const no = await M.giveTo(w.engine, 'r', 't1', 't:bob')
    ok('one-acts.give.4 an agent that takes a while to stop is waited for: two never write in one folder', no === null && order.map((x) => x[0]).join() === 'cancel,interrupt,ended,save', JSON.stringify(order)) }
  { const w = await room({ events: [['t1', { kind: 'assigned', agent: 't:ann', by: 'lead' }], ['t1', { kind: 'blocked', why: 'Ann has written nothing for half an hour' }]] })
    const no = await M.giveTo(w.engine, 'r', 't1', 't:bob')
    ok('one-acts.give.5 one that went quiet has the work no more and may still be at it, so it is stopped as well', no === null && order.map((x) => x[0]).join() === 'cancel,interrupt,ended,save', JSON.stringify(order)) }
  { const w = await room({ events: [...built, ['t1', { kind: 'assigned', agent: 't:bob', by: 'lead' }]], busy: ['bob'] })
    const no = await M.giveTo(w.engine, 'r', 't1', 't:ann')
    ok('one-acts.give.6 a refusal costs nobody their turn', typeof no === 'string' && order.length === 0, JSON.stringify([no, order])) }
  { const w = await room({ busy: ['ann', 'bob', 'cat'] }); ways.set('ann', { deaf: true }); chats.get('bob').snapshot.status = 'starting'; ways.set('bob', { deaf: true }); chats.get('cat').snapshot = { ...chats.get('cat').snapshot, status: 'ready', queued: 2 }
    const no = await M.stopRoom(w.engine, 'r'), idle = ['ann', 'bob', 'cat'].every((p) => { const s = chats.get(p).snapshot; return s.status !== 'streaming' && s.status !== 'starting' && s.queued === 0 })
    ok('one-acts.stop.5 an agent that cannot be asked to stop, one that is only starting and one with a message waiting all stop', no === null && idle && order.filter((x) => x[0] === 'terminate').map((x) => x[1]).sort().join() === 'ann,bob', JSON.stringify(order))
    const seats = M.seatsOf(w.get(), [])
    ok('one-acts.stop.6 and then nobody is shown as working', seats.find((s) => s.agentId === 't:ann').job === 'stopped' && seats.every((s) => s.tone === 'idle'), JSON.stringify(seats)) }
  { const w = await room(); ways.set('ann', { deaf: true, never: true })
    const no = await M.stopRoom(w.engine, 'r')
    ok('one-acts.stop.7 one that will not stop is named and still shown at work, not passed over', /^Ann has not stopped yet/.test(String(no)) && M.seatsOf(w.get(), [], () => true)[0].job === 'building', String(no)) }
  { const w = await room(); const before = w.kinds(); await M.goOnRoom(w.engine, 'r')
    ok('one-acts.stop.8 going on in a room that is not stopped tells nobody anything again', w.kinds() === before, w.kinds()) }
  // Ann went quiet on t1 and was given t2, so her seat is another conversation; her first one still writes in t1's folder.
  const quiet = { panels: [['old', '/w/one', 'ann'], ['ann', '/w/two', 'ann'], ['else', '/w/one-more', 'ann']], events: [['t1', { kind: 'assigned', agent: 't:ann', by: 'lead' }], ['t1', { kind: 'blocked', why: 'Ann has written nothing for half an hour' }], ['t2', { kind: 'assigned', agent: 't:ann', by: 'you' }]], busy: ['ann'] }
  const busyOld = () => { for (const p of ['old', 'else']) chats.set(p, { snapshot: { id: p, status: 'streaming', pending: [], queued: 0 }, turns: [], live: null, refusal: null }) }
  { const w = await room(quiet); busyOld()
    const no = await M.giveTo(w.engine, 'r', 't1', 't:bob')
    ok('one-acts.give.7 an agent that went quiet and got other work is stopped where it still writes, and not in its other work', no === null && order.filter((x) => x[0] === 'interrupt').map((x) => x[1]).join() === 'old' && order.at(-1)[0] === 'save', JSON.stringify([no, order])) }
  { const w = await room(); ways.set('ann', { ms: 250 })
    const giving = M.giveTo(w.engine, 'r', 't1', 't:cat'); await new Promise((r) => setTimeout(r, 60))
    await w.move('t1', { kind: 'built', agent: 't:ann', change: change(1), said: 'done' }); await w.move('t1', { kind: 'assigned', agent: 't:bob', by: 'lead' })
    const no = await giving
    ok('one-acts.give.8 when it was finished and handed on while this waited, nobody else is put beside whoever has it now', /moved on/.test(String(no)) && w.state().agent === 't:bob', JSON.stringify([no, w.kinds()])) }
  { const w = await room(); globalThis.__blind = true
    const no = await M.giveTo(w.engine, 'r', 't1', 't:bob'), kinds = w.kinds(), untouched = !order.some((x) => x[0] === 'interrupt'); const no2 = await M.stopRoom(w.engine, 'r'); globalThis.__blind = false
    ok('one-acts.give.9 when the app cannot see who is at work there it stops nobody, gives it to nobody and says so', /cannot tell who is at work/.test(String(no)) && untouched && kinds === 'assigned' && /Everybody the app could see/.test(String(no2)) && order.some((x) => x[0] === 'interrupt'), JSON.stringify([no, no2, kinds])) }
  { const w = await room(); globalThis.__blind = true
    const no = await M.drop(w.engine, 'r', 't1'); globalThis.__blind = false
    ok('one-acts.drop.2 dropped while the app cannot list the folders, whoever it can see is stopped all the same', /could see has stopped/.test(String(no)) && w.state().stage === 'dropped' && order.some((x) => x[0] === 'interrupt' && x[1] === 'ann'), JSON.stringify([no, order])) }
  { const w = await room(quiet); busyOld()
    const no = await M.stopRoom(w.engine, 'r')
    ok('one-acts.stop.9 stopping everybody ends that one as well, and no conversation of another folder', no === null && order.filter((x) => x[0] === 'interrupt').map((x) => x[1]).sort().join() === 'ann,old', JSON.stringify([no, order])) }
  { const w = await room(); ways.set('ann', { ms: 250 })
    const stopping = M.stopRoom(w.engine, 'r'); await new Promise((r) => setTimeout(r, 60))
    const no = await M.goOnRoom(w.engine, 'r'); await stopping
    const last = order.map((x) => x[0])
    ok('one-acts.stop.10 going on while they are still stopping waits, so no new message is ended with the old turn', no === null && last.lastIndexOf('save') > last.lastIndexOf('ended') && !last.includes('terminate') && w.state().agent === 't:ann', JSON.stringify(order)) }
  { const ready = [...built, ['t1', { kind: 'assigned', agent: 't:bob', by: 'lead' }], ['t1', { kind: 'held', agent: 't:bob', change: change(1), checks: [{ key: 'k', panelId: 'c', command: 'x', exitCode: 0, startedAt: 1, at: 2, tested: change(1), change: change(1) }], required: ['x'] }], ['t1', { kind: 'assigned', agent: 't:cat', by: 'lead' }], ['t1', { kind: 'read', agent: 't:cat', change: change(1), clean: true, said: 'fine' }], ['t1', { kind: 'blocked', why: 'It is behind' }]]
    const w = await room({ events: ready, busy: [] })
    const no = await M.unblock(w.engine, 'r', 't1'), s = w.state(), kinds = w.kinds(); await M.unblock(w.engine, 'r', 't1')
    ok('one-acts.unblock.1 finished work that could not land is tried again on your word, and a second press takes nothing else back', no === null && s.stage === 'deciding' && s.blocked === undefined && w.kinds() === kinds, JSON.stringify([no, s, w.kinds()])) }
  { const w = await room({ events: [...built, ['t1', { kind: 'assigned', agent: 't:bob', by: 'lead' }], ['t1', { kind: 'found', agent: 't:bob', change: change(1), findings: ['x'] }], ['t1', { kind: 'assigned', agent: 't:ann', by: 'lead' }], ['t1', { kind: 'fixed', agent: 't:ann', change: change(2) }], ['t1', { kind: 'assigned', agent: 't:cat', by: 'lead' }], ['t1', { kind: 'found', agent: 't:cat', change: change(2), findings: ['y'] }]], busy: [] })
    const story = M.storyOf(w.get(), 't1', (a) => a.slice(2))
    ok('one-acts.show.3 the story names everybody who broke it, and claims no fix that has not come', story === 'bob and cat broke it twice.', story)
    ok('one-acts.show.4 only marks go: what an agent wrote about code is not changed, and words that are all code still show', M.plainly('**No**: `a > b` in add_two_numbers, _really_') === 'No: a > b in add_two_numbers, really' && M.plainly('```js\nadd(1)\n```') === 'add(1)', JSON.stringify([M.plainly('**No**: `a > b` in add_two_numbers, _really_'), M.plainly('```js\nadd(1)\n```')])) }
  { const w = await room()
    const no = await M.drop(w.engine, 'r', 't1')
    ok('one-acts.drop.1 dropping work ends the turn of whoever had it', no === null && w.state().stage === 'dropped' && order.some((x) => x[0] === 'interrupt' && x[1] === 'ann'), JSON.stringify([order, w.state()])) }
  Date.now = at
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} checks passed`)
  process.exit(failed === 0 ? 0 : 1)
}
main().catch((e) => { console.error(e); process.exit(1) })
