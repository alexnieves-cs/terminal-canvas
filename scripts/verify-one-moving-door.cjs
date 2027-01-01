/* Run with: node scripts/verify-one-moving-door.cjs
   M1301. The move itself, over the app's own layout file in a folder that is
   thrown away: what main writes, what it keeps, what comes back, that nothing
   starts, and that 7.0.0 still opens the canvas afterwards.

   Plain node. Each of these fails without a word in the app: a copy that was
   never written, a room made from a plan nobody saw, an undo that leaves a
   trace, an agent that is woken by a move. So the file is compared whole. */
'use strict'
const { buildSync } = require('esbuild')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-moving-door.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/moving'
    export * as rooms from './src/shared/rooms'
    export { changesFrom, createMoving } from './src/main/moving'
    export { createLayoutStore } from './src/main/layout-store'
    export { createRunner } from './src/renderer/one/room/run'
    export { folderOf, handOf } from './src/renderer/one/lead/desk'
    export { look } from './src/shared/lead/look'
    export { createRoomsClient } from './src/renderer/rooms/rooms-client'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, logLevel: 'silent'
})
const M = require(out)
const R = M.rooms
const old = require('./fixtures/moving/v7.0.0.reader.cjs')
const YEAR = fs.readFileSync(join(__dirname, 'fixtures/moving/v7.0.0.layout.json'), 'utf8')
const base = fs.mkdtempSync(join(tmpdir(), 'tc-move-'))
const same = require('node:util').isDeepStrictEqual
const eq = (a, b) => same(a, b) || { got: a, want: b }
const check = async (id, test) => {
  try { const r = await test(); ok(id, r === true, r === true ? '' : JSON.stringify(r)?.slice(0, 1500)) } catch (error) { ok(id, false, error.stack) }
}
let n = 0, clock = 1_790_000_000_000
/** The app as it is after a launch: its own store over a real file, and the move beside it. */
function app(raw = YEAR, dir = join(base, `${(n += 1)}`)) {
  fs.mkdirSync(dir, { recursive: true })
  const file = join(dir, 'layout.json')
  if (raw !== null) fs.writeFileSync(file, raw)
  const warnings = []
  const store = M.createLayoutStore({ filePath: file, onWarning: (m) => warnings.push(m), schedule: () => () => {} })
  store.load()
  // What this app writes for that file, so that later it is compared with itself.
  store.setPreference('restore.camera', true); store.flushSync()
  const kept = join(dir, 'before-rooms')
  const moving = M.createMoving({ dir: kept, store, now: () => (clock += 1000) })
  const ws = store.activeWorkspaceId()
  return { dir, file, kept, store, moving, ws, warnings, disk: () => { store.setPreference('restore.camera', true); store.flushSync(); return fs.readFileSync(file, 'utf8') }, again: () => app(null, dir) }
}
const moved = (a, changes = {}) => { const s = a.moving.look(a.ws, changes); return { ...a.moving.make(a.ws, changes, s.seal), look: s } }
const without = (raw) => { const l = JSON.parse(raw); for (const w of l.workspaces) delete w.rooms; return l }

;(async () => {
  await check('door.move.1 a move adds the rooms of the plan and changes nothing else in the file', () => {
    const a = app(), was = a.disk(), r = moved(a), now = a.disk()
    const names = JSON.parse(now).workspaces.find((w) => w.id === a.ws).rooms.map((x) => x.name)
    return eq([r.kind, r.roomIds.length, names, without(now)], ['moved', r.look.plan.rooms.length, r.look.plan.rooms.map((x) => x.name), JSON.parse(was)])
  })
  await check('door.move.2 it is still so after a relaunch, and no room has been looked over', () => {
    const a = app(), r = moved(a); a.disk()
    const rooms = a.again().store.rooms(a.ws)
    return rooms.length === r.roomIds.length && rooms.every((x) => x.reviewed === false && r.roomIds.includes(x.id)) || rooms
  })
  await check('door.seal.1 a yes to anything but what was shown is shown the plan again, and nothing is made', () => {
    const a = app(), s = a.moving.look(a.ws), was = a.disk()
    const other = a.moving.make(a.ws, { names: { [s.plan.rooms[0].key]: 'Not what was shown' } }, s.seal)
    const kept = fs.existsSync(a.kept)
    const none = a.moving.make(a.ws, {}, undefined)
    const yes = a.moving.make(a.ws, { names: { [s.plan.rooms[0].key]: 'Not what was shown' } }, other.seal)
    return eq([other.kind, other.plan.rooms[0].name, none.kind, a.disk() === was, kept, yes.kind], ['changed', 'Not what was shown', 'changed', false, false, 'moved'])
  })
  await check('door.seal.2 and so is one that is no longer the canvas they looked at, though they changed nothing', () => {
    const a = app(), s = a.moving.look(a.ws), l = structuredClone(a.store.current()), w = l.workspaces.find((x) => x.id === a.ws)
    const id = s.plan.rooms.flatMap((r) => r.tasks)[0].itemId
    w.workItems = w.workItems.filter((i) => i.id !== id)
    const moving = M.createMoving({ dir: a.kept, now: () => clock, store: { ...a.store, current: () => l } })
    const r = moving.make(a.ws, {}, s.seal)
    return eq([r.kind, r.plan?.rooms.flatMap((x) => x.tasks).some((t) => t.itemId === id), a.store.rooms(a.ws).length, fs.existsSync(a.kept)], ['changed', false, 0, false])
  })
  await check('door.kept.1 the canvas from before is kept whole, for this person only, and by a second move as well', () => {
    const l = JSON.parse(YEAR); l.workspaces.push({ ...l.workspaces[0], id: 'w9', name: 'Another', panels: [], workItems: [], groups: [], runs: [], selectedId: null, focusedId: null })
    const a = app(JSON.stringify(l)), was = JSON.parse(a.disk()), s = a.moving.look(a.ws)
    const changes = { without: [s.plan.rooms[0].key] }, one = moved(a, changes), two = moved(a)
    const files = fs.readdirSync(a.kept).sort(), at = (id) => join(a.kept, `${id}.json`)
    const first = JSON.parse(fs.readFileSync(at(one.moveId), 'utf8')), second = JSON.parse(fs.readFileSync(at(two.moveId), 'utf8'))
    return eq([files, first, second.workspaces.find((w) => w.id === a.ws).rooms.length, fs.statSync(at(one.moveId)).mode & 0o777],
      [[`${one.moveId}.json`, `${two.moveId}.json`].sort(), was, one.roomIds.length, 0o600])
  })
  await check('door.kept.2 no copy, no move', () => {
    const a = app(), was = a.disk()
    fs.writeFileSync(a.kept, 'a file where the folder goes')
    const r = moved(a)
    return r.kind === 'refused' && r.reason.includes('nothing was moved') && a.disk() === was || r
  })
  await check('door.kept.3 two workspaces moved in one instant each keep their own copy, and a move that could not be saved leaves none', () => {
    const l = JSON.parse(YEAR); l.workspaces.push({ ...l.workspaces[0], id: 'w9', name: 'Another', panels: l.workspaces[0].panels.map((p) => ({ ...p, id: `x${p.id}`, links: undefined, connectors: undefined, wires: undefined })), workItems: [], groups: [], runs: [], selectedId: null, focusedId: null })
    const a = app(JSON.stringify(l)), moving = M.createMoving({ dir: a.kept, store: a.store, now: () => clock })
    const both = [a.ws, 'w9'].map((ws) => moving.make(ws, {}, moving.look(ws).seal))
    const b = app(), stale = M.createMoving({ dir: b.kept, now: () => clock, store: { ...b.store, saveRooms: () => ({ kind: 'stale', rooms: [] }) } })
    return eq([both.map((r) => r.kind), new Set(both.map((r) => r.moveId)).size, fs.readdirSync(a.kept).length, stale.make(b.ws, {}, stale.look(b.ws).seal).kind, fs.readdirSync(b.kept)], [['moved', 'moved'], 2, 2, 'refused', []])
  })
  await check('door.undo.1 undone, the file is what it was to the last byte, and it can be done again', () => {
    const a = app(), was = a.disk(), r = moved(a)
    const u = a.moving.undo(a.ws, r.moveId), back = a.disk()
    return eq([u.kind, u.roomIds, back === was, moved(a).kind], ['undone', r.roomIds, true, 'moved'])
  })
  await check('door.undo.2 a room that was used since keeps every one of them, and says which', () => {
    const a = app(), r = moved(a), rooms = a.store.rooms(a.ws), used = rooms[0]
    const next = R.makeMove(rooms, { kind: 'remember', roomId: used.id, note: { id: 'n', text: 'Use the old API', at: 1, by: 'you' } }, { id: 'later', at: clock, by: 'you' })
    const made = next.ok ? next : R.makeMove(rooms, { kind: 'rule', roomId: used.id, rule: used.rule === 'ask' ? 'risky' : 'ask' }, { id: 'later', at: clock, by: 'you' })
    if (!made.ok) return made
    const saved = a.store.saveRooms(a.ws, { rooms: [made.value.find((x) => x.id === used.id)], removed: [] })
    const u = a.moving.undo(a.ws, r.moveId)
    return eq([saved.kind, u.kind, u.reason?.startsWith(used.name), a.store.rooms(a.ws).length], ['saved', 'refused', true, rooms.length])
  })
  await check('door.undo.3 looking a room over is no change, and a move that is not here is said to be not here', () => {
    const a = app(), r = moved(a), was = a.store.rooms(a.ws).length
    const no = [a.moving.undo(a.ws, 'other'), a.moving.undo(a.ws, '../layout'), a.moving.undo(a.ws, 7), a.moving.undo('nowhere', r.moveId), a.moving.undo(null, r.moveId)].map((x) => x.kind)
    const still = a.store.rooms(a.ws).length
    a.store.saveRooms(a.ws, { rooms: a.store.rooms(a.ws).map(R.reviewRoom), removed: [] })
    return eq([no, still, a.moving.undo(a.ws, r.moveId).kind, a.store.rooms(a.ws).length], [Array(5).fill('refused'), was, 'undone', 0])
  })
  await check('door.undo.4 an agent lent into a moved room goes home when the move is undone', () => {
    const a = app(), mine = R.newRoom({ id: 'mine', name: 'Mine', goal: 'Mine', at: clock }).value
    const had = R.makeMove([mine], { kind: 'hire', roomId: 'mine', agentId: 't:somebody-else' }, { id: 'h', at: clock, by: 'you' }).value
    a.store.saveRooms(a.ws, { rooms: had, removed: [] })
    const r = moved(a), rooms = a.store.rooms(a.ws)
    const lent = R.makeMove(rooms, { kind: 'lend', roomId: 'mine', agentId: 't:somebody-else', to: r.roomIds[0] }, { id: 'l', at: clock, by: 'you' })
    if (!lent.ok) return lent
    const saved = a.store.saveRooms(a.ws, { rooms: lent.value.filter((x) => x.id === 'mine' || x.id === r.roomIds[0]), removed: [] })
    const u = a.moving.undo(a.ws, r.moveId), left = a.store.rooms(a.ws)
    return eq([saved.kind, u.kind, left.map((x) => x.id), left[0].team.map((s) => s.lentTo ?? 'home')], ['saved', 'undone', ['mine'], ['home']])
  })
  await check('door.junk.1 what the window sends is read and not trusted', () => {
    const a = app(), clean = a.moving.look(a.ws)
    const junk = [undefined, null, 7, 'x', [], { names: [1], without: 'all', put: { 'task:t': 4 } }, { without: [null, {}], names: { a: {} } }]
    return eq([junk.map((c) => a.moving.look(a.ws, c).seal === clean.seal), a.moving.look('nowhere').kind, a.moving.look(undefined).kind, a.moving.look({}).kind], [junk.map(() => true), 'refused', 'refused', 'refused'])
  })
  await check('door.read.1 absent, broken and newer are three different answers', () => {
    const at = (raw) => { const a = app(raw), s = a.moving.look(a.ws); return { ...s, make: a.moving.make(a.ws, {}, s.seal), bak: fs.existsSync(`${a.file}.bak`), kept: fs.existsSync(a.kept) } }
    const none = at(null), broken = at(YEAR.slice(0, 900)), newer = at(JSON.stringify({ ...JSON.parse(YEAR), version: 99 }))
    return eq([none.plan.fates.length, none.make.reason, broken.make.kind, newer.kind, newer.reason?.startsWith('A newer Terminal Canvas'), newer.make.kind, newer.bak, [none, broken, newer].some((x) => x.kept)],
      [0, 'There is nothing to bring into a room', 'refused', 'refused', true, 'refused', true, false])
  })

  await check('door.read.2 with the layout not restored, the canvas in the file is not the one on screen, so it is not planned', () => {
    const a = app(); a.store.setPreference('restore.layout', false); a.store.flushSync()
    const s = a.moving.look(a.ws)
    // Off when the window opened and on since: what it shows is still not what the file holds.
    const b = a.again()
    b.store.setPreference('restore.layout', true)
    return eq([s.kind, s.reason?.includes('Restore panel layout'), a.moving.make(a.ws, {}, 'x').kind, b.moving.look(b.ws).kind], ['refused', true, 'refused', 'refused'])
  })
  await check('door.full.1 a workspace that holds all the rooms it can says so, and not that there is nothing to bring', () => {
    const l = JSON.parse(YEAR), w = l.workspaces[0], p = w.panels.find((x) => x.kind === 'chat')
    Object.assign(w, { panels: Array.from({ length: R.ROOMS_MAX + 5 }, (_, i) => ({ ...p, id: `n${i}`, links: undefined, chat: { ...p.chat, teammateId: undefined, sessionId: `s${i}`, cwd: `/w/${i}` } })), workItems: [], groups: [], runs: [] })
    const a = app(JSON.stringify(l)), one = moved(a), two = moved(a)
    return eq([one.roomIds.length, two.kind, two.reason], [R.ROOMS_MAX, 'refused', `A workspace holds at most ${R.ROOMS_MAX} rooms`])
  })

  /** Every hand the runner has, each one written down. What only reads answers for this canvas. */
  function watched(a) {
    const did = [], w = a.store.current().workspaces.find((x) => x.id === a.ws), mates = a.store.current().teammates
    const door = { list: async (id) => a.store.rooms(id), save: async (id, s) => a.store.saveRooms(id, s) }
    const rooms = M.createRoomsClient(door, a.ws)
    const read = {
      now: () => clock, rooms, item: (id) => w.workItems.find((i) => i.id === id), mate: (id) => mates.find((m) => m.id === id)?.name,
      ready: () => ({ kind: 'now' }), facts: () => ({ live: [], requests: [], went: [] }), lane: async () => null, held: () => false, behind: () => false,
      chats: () => w.panels.filter((p) => p.kind === 'chat').map((p) => ({ panelId: p.id, teammateId: p.chat.teammateId, cwd: p.chat.cwd })),
      chat: () => ({ snapshot: null, turns: [], live: null, refusal: null }), runs: async () => [], identity: async () => null, loose: async () => [], clashes: async () => null, head: async () => null
    }
    const hands = new Proxy(read, { get: (t, k) => t[k] ?? (async (...x) => { did.push(`${String(k)} ${x[0]}`); return { ok: false, reason: 'this is a check' } }) })
    return { did, rooms, runner: M.createRunner(hands) }
  }
  await check('door.still.1 the runner finds unfinished work in the moved rooms and starts none of it, and does once somebody has looked', async () => {
    const a = app(); moved(a)
    const open = a.store.rooms(a.ws).flatMap((r) => r.plan.filter((p) => !r.handovers.some((h) => h.itemId === p.itemId)))
    const w = watched(a); await w.rooms.load()
    const was = JSON.stringify(a.store.rooms(a.ws))
    for (let i = 0; i < 5; i += 1) { clock += 120_000; await w.runner.look() }
    const quiet = [w.did.length, JSON.stringify(a.store.rooms(a.ws)) === was]
    // Or the first half would pass over a runner that never starts anything.
    await w.rooms.change((rs) => ({ ok: true, value: rs.map(R.reviewRoom) }))
    for (let i = 0; i < 5; i += 1) { clock += 120_000; await w.runner.look() }
    return eq([open.length > 0, quiet, w.did.some((d) => d.startsWith('start '))], [true, [0, true], true])
  })
  await check('door.look.1 looked over, work that had begun waits for the person and says why, and it can still be undone', async () => {
    const a = app(), was = a.disk(); moved(a)
    const items = a.store.current().workspaces.find((x) => x.id === a.ws).workItems.map((i) => ({ itemId: i.id, state: i.state }))
    const rooms = a.store.rooms(a.ws), begun = rooms.flatMap((r) => M.startsIn(r, items).begun.map((b) => b.itemId))
    const looked = rooms.map((r) => M.lookOver(r, items, { start: new Set([begun[0]]), stop: false, at: clock }).value)
    a.store.saveRooms(a.ws, { rooms: looked, removed: [] })
    const kept = a.store.rooms(a.ws), blocked = kept.flatMap((r) => r.handovers.filter((h) => R.handoverState(h).blocked !== undefined).map((h) => h.itemId))
    const left = kept.flatMap((r) => M.startsIn(r, items).begun.map((b) => b.itemId))
    const last = M.lastMove(kept), undone = a.moving.undo(a.ws, last.moveId), back = a.disk()
    return eq([begun.length > 1, blocked.sort(), left, kept.every((r) => r.reviewed === undefined), undone.kind, back === was], [true, begun.slice(1).sort(), [begun[0]], true, 'undone', true])
  })
  await check('door.look.4 what the look over says will come of it is what the room does: in every moved room, whatever had begun and whatever they let start', async () => {
    const said = {}, wrong = []
    for (const state of ['todo', 'working', 'review', 'done', 'mixed', 'landed']) for (const let_ of ['none', 'one', 'all']) {
      const a = app(); moved(a)
      const ws = a.store.current().workspaces.find((x) => x.id === a.ws), mates = a.store.current().teammates
      const items = ws.workItems.map((i, n) => ({ itemId: i.id, ...(state === 'landed' ? (n % 3 === 0 ? { state: 'todo' } : { state: 'done', merged: true }) : { state: state === 'mixed' ? ['todo', 'working'][n % 2] : state }) }))
      const rooms = a.store.rooms(a.ws), chat = rooms.flatMap((r) => r.team).find((x) => x.agentId.startsWith('p:')) ?? { agentId: 'p:c-1', since: 1 }
      const plan = rooms.flatMap((r) => r.plan), mate = rooms.flatMap((r) => r.team).find((x) => x.agentId.startsWith('t:'))
      // The moved rooms, and one with all of the work and: a teammate, a conversation with no name, nobody.
      const all = { ...rooms[0], plan, handovers: rooms.flatMap((r) => r.handovers), moves: [] }
      const cases = [...rooms, { ...all, team: [mate] }, { ...all, team: [chat] }, { ...all, team: [] }]
      for (const room of cases) for (const known of room.team.length === 0 ? [undefined, '/Users/me/shop'] : [undefined]) {
        const begun = M.startsIn(room, items).begun.map((b) => b.itemId), start = new Set(let_ === 'none' ? [] : let_ === 'one' ? begun.slice(0, 1) : begun)
        const facts = { requests: [], requestsOf: () => null }
        // The lead as the app asks it, with the folder it can tell by itself or one from a plan.
        const placeOf = (r) => known ?? M.folderOf(r, mates)
        const takes = (x) => mates.some((t) => x === `t:${t.id}`)
        const lead = () => ({ waiting: (r) => R.waitingFor(r, facts), task: (id) => { const x = ws.workItems.find((i) => i.id === id); return x && { title: x.title, checks: ['npm test'] } },
          roster: (r) => mates.map((t) => M.handOf(t, placeOf(r))), folder: placeOf, takes, working: () => false, nameOf: (x) => x, limit: 0 })
        const { work, comes } = M.comesOf(room, items, start, facts, takes, M.leadBrings([room], lead(room)))
        const b = app(); const kept = b.store.saveRooms(b.ws, { rooms: [{ ...room, rev: 0 }], removed: [] })
        if (kept.kind !== 'saved') throw new Error(JSON.stringify([kept, room.team]))
        // Landed on the canvas since the move: the runner sees that on the task.
        if (state === 'landed') b.store.current().workspaces.find((x) => x.id === b.ws).workItems.forEach((i, n) => { if (n % 3 !== 0) i.merged = { into: 'main', sha: 'a'.repeat(40), at: clock - 600_000 } })
        const w = watched(b); await w.rooms.load()
        await w.rooms.change((rs) => ({ ok: true, value: rs.map((r) => M.lookOver(r, items, { start, stop: false, at: clock }).value) }))
        for (let i = 0; i < 3; i += 1) { clock += 120_000; await w.runner.look() }
        const given = w.rooms.get()[0].handovers.filter((h) => h.events.some((e) => e.kind === 'assigned')).map((h) => h.itemId)
        const kind = comes.kind === 'nobody' && comes.empty ? 'cannot' : comes.kind
        said[kind] = (said[kind] ?? 0) + 1
        if (!room.team.some((t) => takes(t.agentId)) && (kind === 'hires' || kind === 'cannot' || kind === 'nobody' || kind === 'paused')) {
          const move = M.look([M.lookOver(room, items, { start, stop: false, at: clock }).value], { ...lead(), waiting: () => [] }).move
          if ((move?.act.kind === 'hire') !== (kind === 'hires' || kind === 'paused')) wrong.push(['lead', state, let_, known, kind, move?.act])
        }
        if ((state === 'done' && let_ === 'none' && given.length > 0) || (given.length > 0) !== (comes.kind === 'starts') || given.some((x) => !work.includes(x))) wrong.push([state, let_, room.team.length, comes, given])
      }
    }
    return (wrong.length === 0 && ['nothing', 'starts', 'hires', 'cannot', 'nobody', 'paused'].every((k) => said[k] > 0)) || { said, wrong: wrong.slice(0, 5) }
  })
  await check('door.look.5 what comes after held work waits with it, whoever held it, and not after landed work; and a piece whose turn has not come is no sign that the lead brings somebody', () => {
    const a = app(); moved(a)
    const room = a.store.rooms(a.ws).find((r) => r.plan.length === 2 && r.handovers.length === 0), [x, y] = room.plan.map((p) => p.itemId)
    const after = { ...room, team: [], plan: [room.plan[0], { ...room.plan[1], after: [x] }] }
    const facts = { requests: [], requestsOf: () => null }, lead = { waiting: (r) => R.waitingFor(r, facts), task: () => ({ title: 'x', checks: ['npm test'] }), roster: () => [], folder: () => undefined, takes: () => true, working: () => false, nameOf: (n) => n, limit: 0 }
    const say = (state) => { const r = M.comesOf(after, [{ itemId: x, state }, { itemId: y, state: 'todo' }], new Set(), facts, () => true, M.leadBrings([after], lead)); return [r.work, r.comes] }
    const mates = a.store.current().teammates, able = { ...lead, roster: () => mates.map((t) => M.handOf(t, '/Users/me/shop')), folder: () => '/Users/me/shop' }
    // Landed since the move, it is accepted the first time the room looks, so what comes after it can start.
    const landed = M.comesOf(after, [{ itemId: x, state: 'done', merged: true }, { itemId: y, state: 'todo' }], new Set(), facts, () => true, M.leadBrings([after], able))
    // Waiting for the person already, before anybody looked the room over.
    const stuck = R.recordHandover(after, x, { kind: 'blocked', at: clock, why: 'It asked' }, [])
    if (!stuck.ok) throw new Error(stuck.reason)
    const waits = M.comesOf(stuck.value, [{ itemId: x, state: 'todo' }, { itemId: y, state: 'todo' }], new Set(), facts, () => true, M.leadBrings([stuck.value], able))
    // A team plan of the current app is at it: the room would not give it out, so it waits though they said it may start.
    const going = [M.startedOf({ id: x, state: 'todo', plan: { steps: [], run: { startedAt: 1 } } }), { itemId: y, state: 'todo' }], both = new Set([x, y])
    const plan = [M.startsIn(after, going).begun[0].running, M.comesOf(after, going, both, facts, () => true, M.leadBrings([after], able)).work, M.lookOver(after, going, { start: both, stop: false, at: clock }).value.handovers[0].events.at(-1).kind]
    // Its card says to do all the while. Ended or stopped, also while the sheet is open, that work had begun.
    const card = (steps, run) => M.startedOf({ id: x, state: 'todo', plan: { steps, ...(run && { run }) } }).state
    const cards = [card([], { startedAt: 1, doneAt: 2 }), card([{ id: 's', owner: 'p-1' }]), card([{ id: 's', startedAt: 1 }]), card([{ id: 's' }])]
    return eq([say('working'), say('todo'), landed, waits, plan, cards], [[[], { kind: 'nothing' }], [[x, y], { kind: 'nobody', empty: true }], { work: [y], comes: { kind: 'hires', empty: true } }, { work: [], comes: { kind: 'nothing' } }, [true, [], 'blocked'], ['review', 'working', 'working', 'todo']])
  })
  await check('door.look.2 opened with nothing started, the runner starts nothing; a room somebody else looked over first is left as it is', async () => {
    const a = app(); moved(a)
    const items = a.store.current().workspaces.find((x) => x.id === a.ws).workItems.map((i) => ({ itemId: i.id, state: i.state }))
    const w = watched(a); await w.rooms.load()
    await w.rooms.change((rs) => ({ ok: true, value: rs.map((r) => M.lookOver(r, items, { start: new Set(items.map((i) => i.itemId)), stop: true, at: clock }).value) }))
    for (let i = 0; i < 3; i += 1) { clock += 120_000; await w.runner.look() }
    const r = w.rooms.get()[0], twice = M.lookOver(r, items, { start: new Set(), stop: false, at: clock })
    return eq([w.did.filter((d) => d.startsWith('start ')), w.rooms.get().every((x) => x.stopped !== undefined), twice.value === r], [[], true, true])
  })
  await check('door.look.3 the last move is the one that can still be undone', () => {
    const a = app(), s = a.moving.look(a.ws), one = moved(a, { without: [s.plan.rooms[0].key] }), two = moved(a), rooms = a.store.rooms(a.ws)
    const used = rooms.map((r) => (two.roomIds.includes(r.id) ? { ...r, moves: [...r.moves, { ...r.moves[0], id: 'later' }] } : r))
    return eq([M.lastMove(rooms).moveId, M.lastMove(used).moveId, M.lastMove([])], [two.moveId, one.moveId, null])
  })
  await check('door.old.1 7.0.0 opens the moved canvas with nothing missing, and what it saves opens here', () => {
    const a = app(), was = old.parseLayout(a.disk()); moved(a)
    const there = old.parseLayout(a.disk())
    const { settings: _s, ...onDisk } = there.snapshot
    const back = app(old.serialiseLayout(onDisk))
    return eq([there.futureVersion ?? false, there.warnings, there.snapshot, back.warnings, back.store.rooms(a.ws), moved(back).kind], [was.futureVersion ?? false, was.warnings, was.snapshot, [], [], 'moved'])
  })
  await check('door.quick.1 a canvas of 200 panels and 200 tasks is looked at and moved in well under a second', () => {
    const l = JSON.parse(YEAR), w = l.workspaces[0], p = w.panels.find((x) => x.kind === 'chat'), t = w.workItems[0]
    w.panels = Array.from({ length: 200 }, (_, i) => ({ ...p, id: `n${i + 1000}`, chat: { ...p.chat, teammateId: undefined, sessionId: `s${i}`, cwd: `/w/${i % 20}` } }))
    w.workItems = Array.from({ length: 200 }, (_, i) => ({ ...t, id: `t${i}`, panelId: `n${i + 1000}`, merged: undefined, state: 'todo' }))
    for (const k of ['groups', 'runs']) w[k] = []
    const a = app(JSON.stringify(l)), at = performance.now(), r = moved(a), ms = Math.round(performance.now() - at)
    return r.kind === 'moved' && r.look.plan.rooms.flatMap((x) => x.tasks).length === 200 && ms < 900 || [r.kind, r.reason, ms]
  })

  fs.rmSync(base, { recursive: true, force: true })
  const bad = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - bad}/${results.length} passed`)
  process.exit(bad === 0 ? 0 : 1)
})()
