/* Run with: node scripts/verify-one-lead-desk.cjs
   M1131. The lead's desk: what carries out what the lead decides.

   Plain node, over the rooms' real client and a store in memory. What these
   guard is SILENT in a running app: a plan that starts in a room that asks,
   tasks left on the board for a room that never opened, a second team hired
   because the first one was saved and the window closed. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const eq = require('node:util').isDeepStrictEqual
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-lead-desk.cjs')
buildSync({
  stdin: { contents: "export * from './src/renderer/one/lead/desk'\nexport * from './src/renderer/one/lead/unsent'\nexport { likelyRepository, repositoryOf } from './src/renderer/one/lead/folder'\nexport { nowLine, planStep, stepOf } from './src/renderer/one/lead/words'\nexport * as R from './src/shared/rooms'\nexport * as L from './src/shared/lead'\nexport { createRoomsClient } from './src/renderer/rooms/rooms-client'\nexport { upsertWorkItem, removeWorkItem } from './src/shared/work-items'", resolveDir: ROOT, loader: 'ts' },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], tsconfig: join(ROOT, 'tsconfig.web.json')
})
const M = require(out)
const { R, L } = M
const tests = []
const check = (id, test) => tests.push({ id, test })

const CHECKS = { always: ['npm test'], more: [], notes: [], scripts: { test: 'jest' } }
const T = (id, after = []) => ({ id, title: `Do ${id}`, detail: `How to do ${id}`, done: '', after, checks: [] })
const planOf = (tasks, checks = CHECKS, costUsd) => { const r = L.readPlan({ why: 'Because', tasks }, checks); return { kind: 'plan', plan: { ...r.plan, ...(costUsd === undefined ? {} : { costUsd }) } } }
const tick = () => new Promise((r) => setTimeout(r, 2))

/** The world under a desk. `make()` again over the same world is the window opened again. */
function world(answers = [planOf([T('a'), T('b', ['a'])])]) {
  const w = { open: true, lose: 0, stored: [], team: [], items: [], text: null, asked: [], failSave: 0, n: 0, clock: 100 }
  const door = w.door = {
    list: async () => structuredClone(w.stored),
    save: async (_id, s) => { if (w.failSave > 0) { w.failSave -= 1; return { kind: 'refused', reason: 'The disk is full' } } const r = R.saveRooms(w.stored, s); if (r.kind === 'saved') w.stored = r.rooms; if (w.lose > 0) { w.lose -= 1; throw new Error('gone') } return structuredClone(r) }
  }
  w.saveMate = async (t) => { w.team = [...w.team.filter((x) => x.id !== t.id), t] }
  w.list = async () => structuredClone(w.team)
  w.make = async () => {
    const rooms = M.createRoomsClient(door, 'w')
    await rooms.load()
    w.rooms = rooms
    w.desk = M.createDesk({
      rooms, keptMs: 15, patience: 150, here: () => w.open, plan: async (req) => { w.asked.push(req); const a = answers[Math.min(w.asked.length - 1, answers.length - 1)]; return typeof a === 'function' ? a() : structuredClone(a) },
      teammates: { list: () => w.list(), save: (t) => w.saveMate(t) },
      repositoryOf: async (f) => { if (w.copies === undefined) throw new Error('no list'); return M.repositoryOf(f, w.copies) },
      engines: async () => { w.probed = (w.probed ?? 0) + 1; if (w.engines === undefined) throw new Error('no such door'); return { facts: typeof w.engines === 'function' ? await w.engines() : w.engines, optIn: false } },
      addTask: (t) => { w.items = M.upsertWorkItem(w.items, { ...t, state: 'todo' }, 1) },
      removeTask: (id) => { const r = M.removeWorkItem(w.items, id, { starting: false, onCanvas: false, inCloud: false }); if (r.kind === 'refused') return r; w.items = r.items; return { kind: 'ran' } },
      titleOf: (id) => w.items.find((i) => i.id === id)?.title, limit: () => 0,
      giveTo: (r, i, a) => w.giveTo(r, i, a), unblock: (r, i) => w.unblock(r, i),
      store: { read: () => w.text, write: (t) => { w.text = t } }, now: () => ++w.clock, newId: () => `n${++w.n}`
    })
    return w
  }
  w.told = []; w.wait = 0; w.refuse = null
  const tell = async (roomId, itemId, event) => { w.told.push(event.kind); if (w.wait > 0) await new Promise((r) => setTimeout(r, w.wait)); if (w.refuse !== null) return w.refuse
    const r = await w.rooms.change((all) => { const n = R.recordHandover(all.find((x) => x.id === roomId), itemId, event, []); return n.ok ? { ok: true, value: all.map((x) => (x.id === roomId ? n.value : x)) } : n }); return r.ok ? null : r.reason }
  w.giveTo = (r, i, agent) => tell(r, i, { kind: 'assigned', at: ++w.clock, agent, by: 'you' })
  w.unblock = (r, i) => tell(r, i, { kind: 'undone', at: ++w.clock, by: 'you' })
  w.tell = tell
  w.settle = async () => { for (let i = 0; i < 6; i += 1) { await tick(); await w.desk.idle() } }
  w.room = (id) => w.rooms.get().find((r) => r.id === id)
  return w
}
const facts = (w, more = {}) => (team) => ({
  waiting: () => [], task: (id) => { const i = w.items.find((x) => x.id === id); return i === undefined ? undefined : { title: i.title, checks: i.checks ?? [] } },
  roster: (room) => team.map((t) => M.handOf(t, M.folderOf(room, team))), folder: (room) => M.folderOf(room, team), takes: (a) => M.L.takesWork(a, (id) => team.some((t) => t.id === id)), working: () => false, nameOf: (a) => a, limit: 0, ...more
})
const ask = async (w, more = {}) => { const r = await w.desk.ask({ goal: 'Make it good.\nAll of it', folder: '/repo', ...more }); await w.settle(); return r.value }
const bare = (r) => { const { moves: _m, rev: _r, ...rest } = r; return rest }

check('desk.ask.1 in a room that asks nothing is made until Start: no task, no agent, no plan in the room', async () => {
  const w = await world().make(), { roomId, draftId } = await ask(w)
  const before = [w.room(roomId).name, w.room(roomId).rule, w.room(roomId).plan.length, w.room(roomId).team.length, w.items.length, w.team.length, w.desk.get().drafts[0].state]
  await w.desk.look(facts(w))
  const still = w.room(roomId).team.length
  const r = await w.desk.begin(draftId), room = w.room(roomId)
  return eq(before, ['Make it good', 'ask', 0, 0, 0, 0, 'ready']) && still === 0 && r.ok && room.plan.length === 2 && room.team.length === 3 && w.team.length === 3 && w.team.every((t) => eq(t.places, ['/repo'])) && w.items.length === 2 && w.desk.get().drafts.length === 0 || [before, r, room]
})
check('desk.ask.2 in a room that may go ahead it starts by itself, unless a task has no check', async () => {
  const w = await world().make(), a = await ask(w, { rule: 'go' })
  const n = await world([planOf([T('a')], { ...CHECKS, always: [] })]).make(), b = await ask(n, { rule: 'go' })
  const held = n.room(b.roomId).plan.length
  const bad = n.desk.setCheck(b.draftId, 'true'), good = n.desk.setCheck(b.draftId, 'make test')
  const go = await n.desk.begin(b.draftId)
  return w.room(a.roomId).plan.length === 2 && w.room(a.roomId).moves[0].by === 'you' && held === 0 && !bad.ok && good.ok && go.ok && eq(n.items[0].checks, ['make test']) || [held, bad, good, go]
})
check('desk.ask.3 the rule is read when the plan is back, so changing your mind while it thinks is heard', async () => {
  let give
  const w = await world([() => new Promise((r) => { give = () => r(planOf([T('a')])) })]).make()
  const { roomId } = await ask(w, { rule: 'go' })
  await w.rooms.change((rs) => R.makeMove(rs, { kind: 'rule', roomId, rule: 'ask' }, { id: 'mind', at: 5, by: 'you' }))
  give(); await w.settle()
  return w.room(roomId).plan.length === 0 && w.desk.get().drafts[0].state === 'ready' || w.room(roomId)
})
check('desk.ask.4 nothing to say, or too much, makes no room', async () => {
  const w = await world().make()
  const rs = [await w.desk.ask({ goal: ' ', folder: '/r' }), await w.desk.ask({ goal: 'x'.repeat(2001), folder: '/r' }), await w.desk.ask({ goal: 'x', folder: '/r', roomId: 'nowhere' })]
  return rs.every((r) => !r.ok) && w.stored.length === 0 && w.asked.length === 0 || rs
})
check('desk.more.1 a second sentence adds to the room: the planner is told what is planned, and the new tasks wait for it', async () => {
  const w = await world([planOf([T('a')]), planOf([T('a'), T('b', ['a'])]), planOf([T('c')])]).make(), { roomId } = await ask(w, { rule: 'go' })
  const first = w.room(roomId).plan[0].itemId
  await w.desk.ask({ goal: 'And make it dark', folder: '/repo', roomId }); await w.settle()
  const p = w.room(roomId).plan
  await w.rooms.change((rs) => R.makeMove(rs, { kind: 'rule', roomId, rule: 'ask' }, { id: 'mind', at: 5, by: 'you' }))
  const { value } = await w.desk.ask({ goal: 'And a sound', folder: '/repo', roomId }); await w.settle()
  w.desk.setWait(value.draftId, false); await w.desk.begin(value.draftId)
  return p.length === 3 && eq(p[1].after, [first]) && eq(p[2].after, [p[1].itemId]) && /Do a/.test(w.asked[1].about) && w.asked[0].about === undefined && w.room(roomId).goal.startsWith('Make it good') && w.room(roomId).plan[3].after === undefined && w.room(roomId).team.length === 3 || [p, w.asked]
})
/** A program as it says it is, signed in. */
const E = (backend, more = {}) => ({ backend, installed: true, signedIn: true, models: { kind: 'none', why: 'x' }, plan: { kind: 'silent', why: 'x' }, ...more })
const LIGHT = { models: { kind: 'list', at: 1, models: [{ value: 'std', name: 'Std', says: 'The usual', standard: true }, { value: 'lite', name: 'Lite', says: 'Best for simple tasks' }] } }
const SMALL = (id) => ({ ...T(id), small: true })
const madeBy = (w) => w.team.map((t) => t.engine?.backend ?? null)
check('desk.staff.1 as a room opens the last of three runs on another maker, and the move and the agent both say why', async () => {
  const w = world(); w.engines = [E('claude'), E('codex')]; await w.make()
  const { roomId, draftId } = await ask(w), r = await w.desk.begin(draftId), hires = w.room(roomId).moves.filter((m) => m.kind === 'hire')
  return r.ok && eq(madeBy(w), [null, null, 'codex']) && w.team[2].engine.by === 'lead' && hires.filter((m) => /another maker/.test(m.why)).length === 1 && hires.every((m) => m.why.length > 20 && !m.why.endsWith('…')) && /another maker/.test(w.team[2].engine.why) || [r, w.team, hires]
})
check('desk.staff.2 a room with only small work gives one the lighter model, and a plan of ordinary work gives nobody one', async () => {
  const run = async (tasks) => { const w = world([planOf(tasks)]); w.engines = [E('claude', LIGHT)]; await w.make(); const { draftId } = await ask(w); await w.desk.begin(draftId); return w.team.map((t) => t.engine?.model ?? null) }
  const got = [await run([SMALL('a')]), await run([T('a')])]
  return eq(got, [['lite', null, null], [null, null, null]]) || got
})
check('desk.staff.3 whoever you chose for is left alone, and one you never chose for is saved with the rest of its profile as it was', async () => {
  const w = world(); w.engines = [E('claude'), E('codex')]
  const mate = (id, more) => ({ id, name: id, brief: `I am ${id}`, places: ['/repo'], services: ['gh'], memory: id, chats: ['c1'], messaging: false, scheduling: false, ...more })
  const yours = { backend: 'claude', by: 'you', at: 1, fixed: true }
  w.team = [mate('a'), mate('b'), mate('c', { engine: yours })]; await w.make()
  const { draftId } = await ask(w), r = await w.desk.begin(draftId), of = (id) => w.team.find((t) => t.id === id), { engine, ...rest } = of('b')
  return r.ok && w.team.length === 3 && eq(of('c').engine, yours) && engine?.backend === 'codex' && eq(rest, mate('b')) && of('a').engine === undefined || [r, w.team]
})
check('desk.staff.4 programs that fail, or never answer, hold nothing up: the room opens as it always did', async () => {
  const w = await world().make(), a = await ask(w), r = await w.desk.begin(a.draftId)
  const n = world(); n.engines = () => new Promise(() => undefined); await n.make(); const b = await ask(n), s = await n.desk.begin(b.draftId)
  return r.ok && s.ok && w.probed >= 1 && eq(madeBy(w), [null, null, null]) && eq(madeBy(n), [null, null, null]) && n.room(b.roomId).team.length === 3 || [r, s]
})
/** A room of three that the third left again, where nobody can be given work: the lead brings in another. */
const short = async (w) => {
  await w.make(); const { roomId, draftId } = await ask(w); await w.desk.begin(draftId)
  const out = w.team[2].id
  await w.rooms.change((rs) => R.makeMove(rs, { kind: 'release', roomId, agentId: `t:${out}` }, { id: 'out', at: 9, by: 'you' })); w.team = w.team.filter((t) => t.id !== out)
  const old = w.team.map((t) => `t:${t.id}`)
  return { roomId, old, look: () => w.desk.look(facts(w, { takes: (a) => !old.includes(a) })) }
}
const BOTH = () => [E('claude'), E('codex')]
const mateOf = (id, more) => ({ id, name: id, brief: `I am ${id}`, places: ['/repo'], services: ['gh'], memory: id, chats: ['c1'], messaging: false, scheduling: false, ...more })
check('desk.staff.5 somebody the lead brings in later gets the other maker, and the move says so', async () => {
  const w = world([planOf([T('a')])]), { roomId, look } = await short(w); w.engines = BOTH()
  await look()
  const move = w.room(roomId).moves.at(-1)
  return eq(madeBy(w), [null, null, 'codex']) && move.kind === 'hire' && /another maker/.test(move.why) && w.room(roomId).team.length === 3 || [w.team, move]
})
check('desk.staff.6 what you did while the programs answered is seen: a room you stopped is left, and after your own hire nobody else comes', async () => {
  const run = async (act) => { const w = world([planOf([T('a')])]), s = await short(w); w.engines = async () => { await act(w, s.roomId); return BOTH() }; await s.look(); return [w.room(s.roomId).team.length, w.room(s.roomId).moves.at(-1).by] }
  const got = [await run((w, roomId) => w.rooms.change((rs) => ({ ok: true, value: rs.map((r) => (r.id === roomId ? { ...r, stopped: 10 } : r)) }))),
    await run(async (w, roomId) => { w.team.push(mateOf('mine')); await w.rooms.change((rs) => R.makeMove(rs, { kind: 'hire', roomId, agentId: 't:mine' }, { id: 'hire', at: 10, by: 'you' })) })]
  return eq(got, [[2, 'you'], [3, 'you']]) || got
})
check('desk.staff.7 those in the room stay on what they are on: a second plan with a small task changes nobody who has ordinary work', async () => {
  const w = world([planOf([T('a')]), planOf([SMALL('b')])]); await w.make()
  const { roomId, draftId } = await ask(w); await w.desk.begin(draftId)
  const out = w.team[2].id
  await w.rooms.change((rs) => R.makeMove(rs, { kind: 'release', roomId, agentId: `t:${out}` }, { id: 'out', at: 9, by: 'you' })); w.team = [...w.team.filter((t) => t.id !== out), mateOf('c', { engine: { backend: 'claude', by: 'you', at: 1, fixed: true } })]
  w.engines = [E('claude', LIGHT), E('codex')]
  const b = await ask(w, { roomId }), r = await w.desk.begin(b.draftId)
  return r.ok && w.room(roomId).team.length === 3 && eq(w.team.map((t) => t.engine?.by ?? null), [null, null, 'you']) && w.team.every((t) => t.engine?.model === undefined) || [r, w.team]
})
check('desk.staff.8 when the room refuses, a profile of yours has no choice left on it, and it has when it joins', async () => {
  const w = world([planOf([T('a')])]); w.engines = BOTH(); w.team = [mateOf('a'), mateOf('b'), mateOf('c')]; await w.make()
  const { draftId } = await ask(w); w.failSave = 1
  const bad = await w.desk.begin(draftId), then = madeBy(w), good = await w.desk.begin(draftId)
  return !bad.ok && eq(then, [null, null, null]) && good.ok && eq(madeBy(w), [null, null, 'codex']) || [bad, then, good, w.team]
})
check('desk.staff.9 what you changed in a profile while it was being staffed stays, and your choice comes before the lead’s', async () => {
  const run = async (more) => {
    const w = world([planOf([T('a')])]); w.engines = BOTH(); w.team = [mateOf('a'), mateOf('b'), mateOf('c')]; await w.make()
    const { draftId } = await ask(w), list = w.list; let n = 0
    w.list = async () => { if (++n === 2) w.team = w.team.map((t) => (t.id === 'c' ? { ...t, brief: 'Mine', ...more } : t)); return list() }
    const r = await w.desk.begin(draftId), c = w.team.find((t) => t.id === 'c'); return [r.ok, c.brief, c.engine?.by, c.engine?.backend, w.rooms.get()[0].moves.some((m) => /Codex/.test(m.why ?? ''))]
  }
  const got = [await run({}), await run({ engine: { backend: 'claude', by: 'you', at: 1 } })]
  return eq(got, [[true, 'Mine', 'lead', 'codex', true], [true, 'Mine', 'you', 'claude', false]]) || got
})
check('desk.staff.10 a room you told to ask, or stopped, while the programs answered does not start by itself', async () => {
  const run = async (how) => {
    const w = world([planOf([T('a')])]); let n = 0, roomId
    w.engines = async () => { if (++n === 2) await w.rooms.change((rs) => ({ ok: true, value: rs.map((r) => ({ ...r, ...how })) })); return BOTH() }
    await w.make(); ({ roomId } = await ask(w, { rule: 'go' })); return [n, w.room(roomId).plan.length, w.room(roomId).team.length, w.desk.get().drafts[0]?.state]
  }
  const got = [await run({ rule: 'ask' }), await run({ stopped: 9 }), await run({})]
  return eq(got, [[2, 0, 0, 'ready'], [2, 0, 0, 'ready'], [2, 1, 3, undefined]]) || got
})
check('desk.staff.11 a profile that could not be saved leaves no choice on another that does not join', async () => {
  const w = world([planOf([T('a')])]); w.engines = [E('claude', { installed: false }), E('codex')]; w.team = [mateOf('a'), mateOf('b'), mateOf('c')]; await w.make()
  const { draftId } = await ask(w), save = w.saveMate; let n = 0
  w.saveMate = async (t) => { if (++n === 2) throw new Error('The disk is full'); return save(t) }
  const r = await w.desk.begin(draftId)
  return !r.ok && /disk is full/.test(r.reason) && eq(madeBy(w), [null, null, null]) && w.rooms.get()[0].team.length === 0 || [r, w.team]
})
check('desk.folder.1 an agent’s own copy is never the repository a goal starts in: it counts for the one it was made from', async () => {
  const copies = [{ path: '/app/worktrees/r/a', root: '/repo' }, { path: '/app/worktrees/r/b', root: '/repo' }, { path: '/app/worktrees/r/c', root: '/app/worktrees/r/a' }, { path: '/private/w/d', root: '/repo' }]
  const git = async (d) => (d === '/tmp' ? null : d === '/link/d' ? '/private/w/d' : d.startsWith('/other') ? '/other' : d), list = async () => copies
  const of = (dirs, l = list) => M.likelyRepository(dirs, git, l)
  const got = [await of(['/app/worktrees/r/a', '/app/worktrees/r/b/src', '/other']), await of(['/app/worktrees/r/a', '/app/worktrees/r/b', '/app/worktrees/r/c', '/other', '/other']), await of(['/link/d']), await of(['/tmp', '/tmp', '/other/x']),
    await of(['/app/worktrees/r/a'], async () => { throw new Error('gone') }), await of([]), await of(['/app/worktrees/r/ab']), await M.likelyRepository(['/l'], git, async () => [{ path: '/l', root: '/m' }, { path: '/m', root: '/l' }]) !== undefined]
  return eq(got, ['/repo', '/repo', '/repo', '/other', undefined, undefined, '/app/worktrees/r/ab', true]) || got
})
check('desk.folder.2 a new room asked for in a copy works in its repository, also when the copy was kept from before, and a room already in one goes on there', async () => {
  const w = await world().make(), a = await ask(w, { folder: '/wt/a' }), before = [w.desk.get().folders[a.roomId], w.desk.get().folder]
  w.copies = [{ path: '/wt/a', root: '/repo' }]
  await ask(w, { folder: '/wt/a', roomId: a.roomId }); const more = [w.desk.get().folders[a.roomId], w.desk.get().folder, w.desk.get().drafts.at(-1).folder]
  const b = await ask(w, { folder: '/wt/a' })
  return eq(before, ['/wt/a', '/wt/a']) && eq(more, ['/wt/a', '/repo', '/wt/a']) && w.desk.get().folders[b.roomId] === '/repo' && w.desk.get().drafts.at(-1).folder === '/repo' && w.asked.at(-1).cwd === '/repo' || [before, more, w.desk.get()]
})
check('desk.undo.1 taking back every move leaves the room as it was, and the board without its tasks', async () => {
  const w = await world().make(), { roomId, draftId } = await ask(w), was = bare(w.room(roomId))
  await w.desk.begin(draftId)
  const all = []
  for (const m of [...w.room(roomId).moves].reverse()) all.push(await w.desk.undo(m.id))
  return all.length === 4 && all.every((r) => r.ok) && eq(bare(w.room(roomId)), was) && w.items.length === 0 || [all, w.room(roomId), w.items]
})
check('desk.undo.2 a task somebody has started stays on the board, and that is said', async () => {
  const w = await world([planOf([T('a')])]).make(), { roomId } = await ask(w, { rule: 'go' })
  w.items = w.items.map((i) => ({ ...i, panelId: 'c1', state: 'working' }))
  const r = await w.desk.undo(w.room(roomId).moves.find((m) => m.kind === 'plan').id)
  return !r.ok && /stays on the board/.test(r.reason) && w.items.length === 1 || r
})
check('desk.fail.1 when the room cannot be saved its tasks are taken off again, the draft stays, and Start works later with the same team', async () => {
  const w = await world().make(), { roomId, draftId } = await ask(w)
  w.failSave = 1
  const no = await w.desk.begin(draftId), left = w.items.length, draft = w.desk.get().drafts[0], team = w.team.map((t) => t.id)
  const yes = await w.desk.begin(draftId)
  return !no.ok && left === 0 && /disk is full/.test(draft.problem) && yes.ok && eq(w.team.map((t) => t.id), team) && w.room(roomId).team.length === 3 && w.items.length === 2 || [no, left, draft, yes, w.team]
})
check('desk.again.1 a window closed in the middle: a draft is kept, a finished one is not started twice, a plan that was still coming can be asked for again', async () => {
  const w = await world().make(), { roomId, draftId } = await ask(w), text = w.text
  await w.make()
  const kept = w.desk.get().drafts[0]
  await w.desk.begin(draftId)
  w.text = text; await w.make()
  const twice = await w.desk.begin(draftId)
  const s = await world([() => new Promise(() => {}), planOf([T('a')])]).make(), one = await ask(s)
  await s.make()
  const stopped = s.desk.get().drafts[0]
  s.desk.again(one.draftId); await s.settle()
  return kept.state === 'ready' && kept.plan.tasks.length === 2 && twice.ok && w.room(roomId).team.length === 3 && w.items.length === 2 && w.desk.get().drafts.length === 0 && stopped.state === 'stopped' && /closed/.test(stopped.problem) && s.desk.get().drafts[0].state === 'ready' || [kept, twice, stopped, s.desk.get()]
})
check('desk.again.2 what is kept is read field by field: nonsense is no draft, not a window that will not open', async () => {
  const got = []
  for (const text of ['{', '[]', 'null', '{"drafts":[null,4,{"id":"x"}],"costs":{"r":"1","q":-1,"ok":2}}']) { const w = world(); w.text = text; await w.make(); got.push([w.desk.get().drafts.length, w.desk.get().costs]) }
  return eq(got, [[0, {}], [0, {}], [0, {}], [0, { ok: 2 }]]) || got
})
check('desk.edit.1 a changed plan stays one that can start: nothing waits for a task that went or for a later one', async () => {
  const w = await world([planOf([T('a'), T('b', ['a']), T('c', ['b'])])]).make(), { roomId, draftId } = await ask(w)
  w.desk.edit(draftId, (p) => ({ ...p, tasks: [p.tasks[2], p.tasks[0]] }))
  const after = w.desk.get().drafts[0].plan.tasks.map((t) => t.after)
  w.desk.edit(draftId, (p) => ({ ...p, tasks: [] }))
  const none = await w.desk.begin(draftId)
  return eq(after, [[], []]) && !none.ok && w.room(roomId).plan.length === 0 || [after, none]
})
check('desk.look.1 the lead brings in who is missing, once, and what you take back it does not do again', async () => {
  const w = await world([planOf([T('a')])]).make(), { roomId } = await ask(w, { rule: 'go' })
  for (const s of w.room(roomId).team.slice(1)) await w.rooms.change((rs) => R.makeMove(rs, { kind: 'release', roomId, agentId: s.agentId }, { id: `x${s.agentId}`, at: 9, by: 'you' }))
  const id = w.items[0].id, agent = w.room(roomId).team[0].agentId, change = { base: 'abc', content: '1'.repeat(32) }
  await w.rooms.change((rs) => { let r = rs.find((x) => x.id === roomId); for (const e of [{ kind: 'assigned', agent, at: 10, by: 'lead' }, { kind: 'built', agent, at: 11, change }]) { const n = R.recordHandover(r, id, e, []); if (!n.ok) return n; r = n.value } return { ok: true, value: rs.map((x) => (x.id === roomId ? r : x)) } })
  await Promise.all([w.desk.look(facts(w)), w.desk.look(facts(w))])
  const hires = w.room(roomId).moves.filter((m) => m.id.startsWith('lead/hire/')), team = w.team.length
  const back = await w.desk.undo(hires[0]?.id)
  await w.desk.look(facts(w))
  return hires.length === 1 && w.room(roomId).team.length === 1 && back.ok && w.team.length === team && w.desk.get().asks.some((a) => a.kind === 'hands') || [hires, back, w.desk.get()]
})
check('desk.cost.1 what the planner cost is counted for its room, refused or not, and kept', async () => {
  const w = await world([planOf([T('a')], CHECKS, 0.25), { kind: 'refused', reason: 'no', costUsd: 0.5 }]).make(), { roomId, draftId } = await ask(w)
  w.desk.again(draftId); await w.settle()
  const said = w.desk.get().drafts[0]
  await w.make()
  return w.desk.get().costs[roomId] === 0.75 && said.state === 'stopped' && said.problem === 'no' || [w.desk.get(), said]
})
check('desk.where.1 a room keeps the folder it was given, and one that cannot be told is not guessed', async () => {
  const w = await world().make(), a = await ask(w, { folder: '/one' })
  w.desk.drop(a.draftId)
  const b = await ask(w, { folder: '/two' })
  await w.make()
  const f = w.desk.get().folders, seat = (id) => ({ agentId: `t:${id}` }), t = (id, places) => ({ id, places })
  const of = (places) => M.folderOf({ team: [seat('a'), seat('b')] }, places.map((p, i) => t('ab'[i], p)))
  return f[a.roomId] === '/one' && f[b.roomId] === '/two' && of([['/x', '/y'], ['/y']]) === '/y' && of([['/x', '/y'], ['/x', '/y']]) === undefined && of([['/x'], ['/y']]) === undefined || f
})
check('desk.away.1 with another workspace open nothing is added, hired or taken back, and the plan starts when this one is open again', async () => {
  const w = await world().make(); w.open = false
  const { roomId, draftId } = await ask(w, { rule: 'go' })
  const no = await w.desk.begin(draftId); await w.desk.look(facts(w))
  const away = [w.items.length, w.team.length, w.room(roomId).plan.length]
  await w.make(); w.open = true
  await w.desk.look(facts(w)); await w.settle()
  return !no.ok && eq(away, [0, 0, 0]) && w.items.length === 2 && w.room(roomId).plan.length === 2 && w.desk.get().drafts.length === 0 || [no, away, w.items, w.desk.get()]
})
check('desk.words.2 the plan says who waits for whom: an agent that asks you, and read work the rule takes or leaves to you', () => {
  const at = (kind, more) => ({ kind, at: more.n, ...more }), change = { base: 'abc', content: '1'.repeat(32) }
  const line = (events, waiting) => M.stepOf({ id: 'r', rule: 'go', team: [], plan: [{ itemId: 'x' }], handovers: [{ itemId: 'x', events }] }, { itemId: 'x' }, 'X', (a) => a.slice(2), () => 'X', waiting)
  const going = [at('assigned', { n: 1, agent: 't:a', by: 'lead' })]
  const read = [...going, at('built', { n: 2, agent: 't:a', change }), at('assigned', { n: 3, agent: 't:b', by: 'lead' }), at('held', { n: 5, agent: 't:b', change, required: ['npm test'], checks: [{ key: 'l:4', panelId: 'checks', command: 'npm test', exitCode: 0, startedAt: 4, at: 5, tested: change, change }] }), at('assigned', { n: 6, agent: 't:c', by: 'lead' }), at('read', { n: 7, agent: 't:c', change, clean: true, said: 'Fine' })]
  const ask = (agentId) => [{ kind: 'request', requestId: 'q', agentId, why: '' }]
  const got = [line(going, []), line(going, ask('t:a')), line(going, ask('t:b')), line(read, []), line(read, [{ kind: 'decide', itemId: 'x', since: 7, why: '' }])].map((s) => [s.line, s.mark])
  return eq(got, [['a is building it', 'build'], ['a is asking you something, and waits for the answer', 'need'], ['a is building it', 'build'], ['Read and ready. Your rule is accepting it', 'check'], ['Waiting for your answer', 'need']]) || got
})
check('desk.words.5 a task is under way only while somebody is at it: not in a stopped room, and not while it waits for somebody', () => {
  const change = { base: 'abc', content: '1'.repeat(32) }, a = { kind: 'assigned', at: 1, agent: 't:a', by: 'lead' }, built = { kind: 'built', at: 2, agent: 't:a', change }
  const is = (events, stopped, on) => M.planStep(M.stepOf({ id: 'r', rule: 'go', ...(stopped ? { stopped: 9 } : {}), team: [], plan: [{ itemId: 'x' }], handovers: events.length ? [{ itemId: 'x', events }] : [] }, { itemId: 'x' }, 'X', (w) => w, () => 'X', [], on)).is
  const got = [is([a]), is([a], true), is([a], true, () => true), is([a, built]), is([])]
  return eq(got, ['under way', 'to come', 'under way', 'to come', 'to come']) || got
})
check('desk.words.4 in a stopped room nobody is said to be at work, unless that one has not stopped yet, and what waits for you still does', () => {
  const at = (kind, n, more) => ({ kind, at: n, ...more }), change = { base: 'abc', content: '1'.repeat(32) }
  const line = (events, waiting = [], on) => M.stepOf({ id: 'r', rule: 'go', stopped: 9, team: [], plan: [{ itemId: 'x' }], handovers: [{ itemId: 'x', events }] }, { itemId: 'x' }, 'X', (a) => a.slice(2), () => 'X', waiting, on)
  const going = [at('assigned', 1, { agent: 't:a', by: 'lead' })]
  const breaking = [...going, at('built', 2, { agent: 't:a', change }), at('assigned', 3, { agent: 't:b', by: 'lead' })]
  const read = [...breaking, at('held', 5, { agent: 't:b', change, required: ['npm test'], checks: [{ key: 'l:4', panelId: 'checks', command: 'npm test', exitCode: 0, startedAt: 4, at: 5, tested: change, change }] }), at('assigned', 6, { agent: 't:c', by: 'lead' }), at('read', 7, { agent: 't:c', change, clean: true, said: 'Fine' })]
  const stuckOn = [1, 2, 3].reduce((all, n) => [...all, ...(n === 1 ? [] : [at('assigned', n * 10, { agent: 't:a', by: 'lead' }), at('fixed', n * 10 + 1, { agent: 't:a', change: { base: 'abc', content: String(n).repeat(32) } }), at('assigned', n * 10 + 2, { agent: 't:b', by: 'lead' })]), at('found', n * 10 + 3, { agent: 't:b', change: { base: 'abc', content: String(n).repeat(32) }, findings: ['x'] })], breaking)
  const got = [line(going), line(breaking), line(going, [], (a) => a === 't:a'), line(going, [{ kind: 'request', requestId: 'q', agentId: 't:a', why: '' }]), line(read), line(read, [{ kind: 'decide', itemId: 'x', since: 7, why: '' }]), line([...going, at('blocked', 2, { why: 'It is full' })]), line([...going, at('blocked', 2, { why: 'The merge clashed. Try again' })]), line(breaking.slice(0, 2)), line(stuckOn), line([...breaking, at('found', 4, { agent: 't:b', change, findings: ['x'] })])].map((s) => [s.line, s.mark])
  return eq(got, [['Stopped while a was building it', 'idle'], ['Stopped while b was trying to break it', 'idle'], ['a is building it', 'build'], ['a is asking you something, and waits for the answer', 'need'], ['Read and ready. Your rule accepts nothing while the room is stopped', 'idle'], ['Waiting for your answer', 'need'], ['It is full', 'need'], ['The merge clashed. Press Go on before you try again', 'need'], ['Waits for somebody to try to break it', 'idle'], ['Came back broken 3 times. Press Go on before you send it on', 'need'], ['It came back broken, and waits for somebody to fix it', 'idle']]) || got
})
check('desk.go.1 a press gives it on once however often it is pressed, does not hold up the lead, and says what went wrong', async () => {
  const w = await world([planOf([T('a')])]).make(), { roomId } = await ask(w, { rule: 'go' }), id = w.room(roomId).plan[0].itemId, [a, b] = w.room(roomId).team.map((s) => s.agentId)
  await w.tell(roomId, id, { kind: 'assigned', at: ++w.clock, agent: a, by: 'lead' }); await w.tell(roomId, id, { kind: 'blocked', at: ++w.clock, why: 'It stopped' })
  w.told = []
  const wrong = await w.desk.goOn(roomId, id, b), told = w.desk.get().problem
  w.refuse = 'Ann has not stopped yet'; const late = await w.desk.goOn(roomId, id, a), late2 = w.desk.get().problem; w.refuse = null
  const door = w.giveTo; w.giveTo = async () => { throw new Error('gone') }; const threw = await w.desk.goOn(roomId, id, a); w.giveTo = door
  w.open = false; const away = await w.desk.goOn(roomId, id, a); w.open = true
  w.told = []; w.wait = 60
  let over = false
  const one = w.desk.goOn(roomId, id, a), two = w.desk.goOn(roomId, id, a); void one.then(() => { over = true })
  await w.desk.look(facts(w)); const looked = !over
  const both = [await one, await two], after = await w.desk.goOn(roomId, id, a)
  return !wrong.ok && /moved on/.test(told) && !late.ok && late2 === '“Do a”: Ann has not stopped yet' && threw.reason === 'gone' && /Another workspace/.test(away.reason) && looked && both.every((r) => r.ok) && after.ok && eq(w.told, ['assigned']) && w.desk.get().problem === undefined || [wrong, told, late, late2, threw, away, looked, both, after, w.told, w.desk.get().problem]
})
check('desk.go.3 what went wrong with one task stays until that one is pressed again, whatever another does', async () => {
  const w = await world([planOf([T('a'), T('b')])]).make(), { roomId } = await ask(w, { rule: 'go' }), [x, y] = w.room(roomId).plan.map((p) => p.itemId), [a, b] = w.room(roomId).team.map((s) => s.agentId)
  for (const [i, who] of [[x, a], [y, b]]) { await w.tell(roomId, i, { kind: 'assigned', at: ++w.clock, agent: who, by: 'lead' }); await w.tell(roomId, i, { kind: 'blocked', at: ++w.clock, why: 'It stopped' }) }
  w.refuse = 'Not yet'; await w.desk.goOn(roomId, x, a); w.refuse = null
  const other = await w.desk.goOn(roomId, y, b), kept = w.desk.get().problem, same = await w.desk.goOn(roomId, x, a)
  return other.ok && /Not yet/.test(kept) && same.ok && w.desk.get().problem === undefined || [other, kept, same, w.desk.get().problem]
})
check('desk.go.5 main that never answers gives the button back and says so, a second press joins the first, and it goes once it has worked', async () => {
  const w = await world([planOf([T('a')])]).make(), { roomId } = await ask(w, { rule: 'go' }), x = w.room(roomId).plan[0].itemId, a = w.room(roomId).team[0].agentId
  await w.tell(roomId, x, { kind: 'assigned', at: ++w.clock, agent: a, by: 'lead' }); await w.tell(roomId, x, { kind: 'blocked', at: ++w.clock, why: 'It stopped' })
  w.told = []; const door = w.giveTo; let let_go; w.giveTo = async (...p) => { await new Promise((r) => { let_go = r }); return door(...p) }
  const first = await w.desk.goOn(roomId, x, a), said = w.desk.get().problem, second = await w.desk.goOn(roomId, x, a)
  let_go(); await new Promise((r) => setTimeout(r, 30))
  return !first.ok && /has not answered yet/.test(said) && !second.ok && eq(w.told, ['assigned']) && w.desk.get().problem === undefined || [first, said, second, w.told, w.desk.get().problem]
})
check('desk.go.4 trouble goes once the task has gone on another way, and asking for somebody else meanwhile is not the first press', async () => {
  const w = await world([planOf([T('a')])]).make(), { roomId } = await ask(w, { rule: 'go' }), x = w.room(roomId).plan[0].itemId, [a, b] = w.room(roomId).team.map((s) => s.agentId)
  await w.tell(roomId, x, { kind: 'assigned', at: ++w.clock, agent: a, by: 'lead' }); await w.tell(roomId, x, { kind: 'blocked', at: ++w.clock, why: 'It stopped' })
  w.refuse = 'Not yet'; await w.desk.goOn(roomId, x, a); w.refuse = null
  await w.desk.look(facts(w)); const kept = w.desk.get().problem
  await w.giveTo(roomId, x, b); await w.desk.look(facts(w)); const gone = w.desk.get().problem
  await w.tell(roomId, x, { kind: 'blocked', at: ++w.clock, why: 'It stopped' })
  w.wait = 40; const to = L.whoGoesOn(w.room(roomId), x), one = w.desk.goOn(roomId, x, to), two = await w.desk.goOn(roomId, x, to === a ? b : a), first = await one
  return /Not yet/.test(kept) && gone === undefined && first.ok && !two.ok || [kept, gone, to, first, two]
})
check('desk.go.2 finished work that is blocked is tried again once, and nobody is given it', async () => {
  const w = await world([planOf([T('a')])]).make(), { roomId } = await ask(w, { rule: 'go' }), id = w.room(roomId).plan[0].itemId, change = { base: 'abc', content: '1'.repeat(32) }
  const [a, b, c] = w.room(roomId).team.map((s) => s.agentId)
  const from = w.clock, all = [{ kind: 'assigned', agent: a, by: 'lead' }, { kind: 'built', agent: a, change }, { kind: 'assigned', agent: b, by: 'lead' }, { kind: 'held', agent: b, change, required: ['npm test'], checks: [{ key: 'l:4', panelId: 'checks', command: 'npm test', exitCode: 0, startedAt: from + 32, at: from + 33, tested: change, change }] }, { kind: 'assigned', agent: c, by: 'lead' }, { kind: 'read', agent: c, change, clean: true, said: 'Fine' }, { kind: 'blocked', why: 'The branch is not clean' }]
  const said = []
  for (const [i, e] of all.entries()) said.push(await w.tell(roomId, id, { ...e, at: from + 10 * (i + 1) }))
  w.clock = from + 100
  w.told = []; w.wait = 20
  const both = await Promise.all([w.desk.unblock(roomId, id), w.desk.unblock(roomId, id)]), s = R.handoverState(w.room(roomId).handovers[0])
  return said.every((x) => x === null) && both.every((r) => r.ok) && eq(w.told, ['undone']) && s.stage === 'deciding' && s.blocked === undefined && s.agent === undefined || [said, both, w.told, s]
})
check('desk.words.3 after a start the line above the bar tells of the plan, not of the last one who was brought in', async () => {
  const w = await world([planOf([T('a')])]).make(), { roomId } = await ask(w, { rule: 'go' })
  const moves = w.room(roomId).moves, now = M.nowLine(w.desk.get(), w.rooms.get(), roomId, w.clock, () => 'Ada')
  return moves.at(-1).kind === 'hire' && /^Planned one task/.test(now?.line) && now.undo === moves.find((m) => m.kind === 'plan').id || [moves.map((m) => m.kind), now]
})
check('desk.words.1 what you add to a room reaches the agents in your own words', async () => {
  const w = await world([planOf([T('a')])]).make(), { roomId } = await ask(w, { rule: 'go' })
  await w.desk.ask({ goal: 'Keep it under 2 seconds', folder: '/repo', roomId }); await w.settle()
  return w.items.length === 2 && w.items.every((i) => /Make it good/.test(i.description)) && w.items.filter((i) => /Keep it under 2 seconds/.test(i.description)).length === 1 || w.items
})
check('desk.fail.2 when the room was saved and only the answer was lost, its tasks stay on the board', async () => {
  const w = await world().make(), { roomId, draftId } = await ask(w); w.lose = 1
  const r = await w.desk.begin(draftId)
  return w.lose === 0 && r.ok && w.room(roomId).plan.length === 2 && w.items.length === 2 && w.team.length === 3 && w.desk.get().drafts.length === 0 || [r, w.items, w.desk.get()]
})
check('desk.again.3 a kept plan with a piece missing is asked for again, never drawn', async () => {
  const w = await world().make(); await ask(w)
  const kept = JSON.parse(w.text), got = []
  for (const bad of [{ tasks: [null, {}] }, { scripts: null }, { tasks: [] }, { notes: [1] }, { why: 3 }]) { w.text = JSON.stringify({ ...kept, drafts: [{ ...kept.drafts[0], plan: { ...kept.drafts[0].plan, ...bad } }] }); await w.make(); got.push(w.desk.get().drafts[0].state) }
  return got.every((s) => s === 'stopped') || got
})
check('desk.rule.2 a room changed to Ask me while its plan was coming in does not start', async () => {
  let give
  const w = await world([() => new Promise((r) => { give = () => r(planOf([T('a')])) })]).make(), { roomId } = await ask(w, { rule: 'go' })
  // Queued before the plan's own turn, as a look that is running would be.
  let on; const list = w.list; w.list = () => new Promise((r) => { on = () => { w.list = list; r([]) } })
  const looking = w.desk.look(facts(w)); await tick(); give(); await tick()
  await w.rooms.change((rs) => R.makeMove(rs, { kind: 'rule', roomId, rule: 'ask' }, { id: 'mind', at: 5, by: 'you' }))
  on(); await looking; await w.settle()
  const d = w.desk.get().drafts[0]
  return w.room(roomId).plan.length === 0 && w.items.length === 0 && d?.state === 'ready' && !d.starting && !d.problem || [w.room(roomId), w.desk.get()]
})
check('desk.fail.3 tasks lost between the rooms being kept and the board being kept are put back; one you delete is not', async () => {
  const w = await world().make(), { draftId } = await ask(w), before = w.text
  await w.desk.begin(draftId)
  const after = w.text, all = w.items, out = []
  for (const text of [before, after]) { w.text = text; w.items = []; await w.make(); await w.desk.look(facts(w)); await w.settle(); out.push(w.items.length, w.desk.get().drafts.length, w.team.length) }
  // Another workspace was opened before this one's board was kept.
  w.items = []; w.desk.back(); await w.desk.look(facts(w)); out.push(w.items.length)
  w.items = all.slice(1); w.clock += 60000; await w.desk.look(facts(w)); w.desk.back(); await w.desk.look(facts(w)); out.push(w.items.length)
  return eq(out, [2, 0, 3, 2, 0, 3, 2, 1]) || out
})
check('desk.fail.4 in a room where nothing happens, a task you delete long after does not come back either', async () => {
  const w = await world().make(), { draftId } = await ask(w); await w.desk.look(facts(w))
  await w.desk.begin(draftId); w.clock += 60000; await new Promise((r) => setTimeout(r, 40)); await w.desk.idle()
  w.items = w.items.slice(1); w.desk.back(); await w.desk.look(facts(w))
  return w.items.length === 1 && w.desk.get().begun.length === 0 || w.items
})
check('desk.fail.5 discarding a plan nobody could be sure of takes its tasks off the board', async () => {
  const w = await world().make(), { draftId } = await ask(w), list = w.door.list; w.failSave = 9; w.door.list = async () => { throw new Error('gone') }
  const r = await w.desk.begin(draftId), left = w.items.length
  // One is taken out of the plan in between: it was put on the board all the same.
  w.desk.edit(draftId, (p) => ({ ...p, tasks: p.tasks.slice(0, 1) }))
  w.failSave = 0; w.door.list = list; w.desk.drop(draftId); await w.settle()
  const gone = w.items.length, v = await world().make(), b = await ask(v), l2 = v.door.list; v.failSave = 9; v.door.list = async () => { throw new Error('gone') }
  await v.desk.begin(b.draftId); v.desk.edit(b.draftId, (p) => ({ ...p, tasks: p.tasks.slice(0, 1) })); await v.desk.begin(b.draftId); v.failSave = 0; v.door.list = l2
  const again = await v.desk.begin(b.draftId)
  return !r.ok && left === 2 && gone === 0 && again.ok && v.items.length === 1 && v.room(b.roomId).plan.length === 1 || [r, left, gone, again, v.items]
})
check('desk.away.2 every plan that waited for its workspace starts, also when the first one cannot', async () => {
  const w = await world([planOf([T('a')]), planOf([T('b')])]).make(); w.open = false
  const a = await ask(w, { rule: 'go' }), b = await ask(w, { rule: 'go' }), save = w.saveMate; let n = 0
  w.saveMate = async (t) => { if (n++ === 0) throw new Error('no'); return save(t) }
  w.open = true; await w.desk.look(facts(w)); await w.settle()
  return w.room(a.roomId).plan.length === 0 && w.room(b.roomId).plan.length === 1 || w.desk.get()
})
check('desk.lock.1 while it starts the plan cannot be changed or thrown away', async () => {
  const w = await world().make(), { roomId, draftId } = await ask(w), p = w.desk.begin(draftId)
  await Promise.resolve(); await Promise.resolve()
  const locked = w.desk.get().drafts[0].starting
  w.desk.edit(draftId, (x) => ({ ...x, tasks: x.tasks.slice(0, 1) })); w.desk.drop(draftId)
  const kept = w.desk.get().drafts[0]?.plan.tasks.length, c = w.desk.setCheck(draftId, 'make test')
  return locked && kept === 2 && !c.ok && (await p).ok && w.room(roomId).plan.length === 2 || [locked, kept, c]
})
check('desk.undo.9 when only the answer to an undo was lost, its tasks still leave the board', async () => {
  const w = await world().make(), { roomId, draftId } = await ask(w); await w.desk.begin(draftId); w.lose = 1
  const r = await w.desk.undo(`lead/${draftId}/plan`)
  return w.lose === 0 && r.ok && w.items.length === 0 && w.room(roomId).plan.length === 0 || [r, w.items]
})
check('desk.look.9 what went wrong with a look is not said any more once one has worked', async () => {
  const w = await world().make(); await ask(w, { rule: 'go' })
  await w.desk.look(() => { throw new Error('boom') }); const said = w.desk.get().problem
  await w.desk.look(facts(w))
  return /boom/.test(said) && w.desk.get().problem === undefined || w.desk.get()
})
check('unsent.1 what is written waits in its workspace, a send takes only what was there when it began, and Stop gives it back', async () => {
  let keep; const file = (name) => ({ name, type: 'image/png', arrayBuffer: async () => new ArrayBuffer(1) })
  global.window = { canvas: { file: { pathForFile: () => '' }, asset: { put: () => new Promise((r) => { keep = (keep ?? []).concat((path) => r({ kind: 'stored', path })) }) } } }
  const u = M.unsentOf('a'); u.write('Do it'); u.add([file('one.png')]); await tick()
  const going = u.ready(); u.add([file('two.png')]); u.write('Do it, and more'); await tick(); keep[0]('/k/one.png')
  const got = await going; u.sent('Do it', got)
  const left = [got.map((a) => a.path), u.get().text, u.get().files.map((a) => a.name), M.unsentOf('b').get().text, M.unsentOf('a') === u]
  u.back(['Do it'], ['/k/one.png'])
  delete global.window
  return eq(left, [['/k/one.png'], 'Do it, and more', ['two.png'], '', true]) && u.get().text === 'Do it\nDo it, and more' && eq(u.get().files.map((a) => [a.name, a.kind]), [['one.png', 'picture'], ['two.png', 'picture']]) || [left, u.get()]
})
check('desk.name.1 a room is named by the first line, cut at a word', () =>
  eq(['Fix it.\nNow', 'x'.repeat(60), 'Make the reports page export everything it shows as a file', 'Let a shopper use a discount code, and show the discount on the receipt', 'Give every page of the site a title and a description of it', 'Make it so that, when a payment fails, the order is kept', 'Update the U.S. site so prices show the tax', 'Fix the export. It loses the last row of every sheet'].map(M.roomNameFrom), ['Fix it', 'x'.repeat(40), 'Make the reports page export everything', 'Let a shopper use a discount code', 'Give every page of the site a title', 'Make it so that, when a payment fails', 'Update the U.S. site so prices show', 'Fix the export']) || M.roomNameFrom('Make it so that, when a payment fails, the order is kept'))

;(async () => {
  for (const { id, test } of tests) {
    try { const r = await test(); ok(id, r === true, r === true ? '' : JSON.stringify(r)?.slice(0, 1800)) } catch (error) { ok(id, false, error.stack) }
  }
  const passed = results.filter((r) => r.pass).length
  console.log(`\n${passed}/${results.length} passed`)
  process.exit(passed === results.length ? 0 : 1)
})()
