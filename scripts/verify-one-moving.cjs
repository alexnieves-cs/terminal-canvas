/* Run with: node scripts/verify-one-moving.cjs   (add --kinds for the tally of what stays)
   M1300. The plan of a move: a saved canvas in, the rooms it would become and
   the reason for everything that stays out.

   Plain node. What goes wrong here is SILENT in the app: a thing in no list at
   all, a merged task that is built a second time, two rooms holding one agent.
   So the counts are made here, from the raw file, and never by asking the code
   that is being checked; and random layouts come last, with their seed printed. */
'use strict'
const { buildSync } = require('esbuild')
const { readFileSync, readdirSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-moving.cjs')
buildSync({
  stdin: {
    contents: "export * from './src/shared/moving'\nexport { KIND_STAYS, SORT_STAYS, STAYS } from './src/shared/moving/words'\nexport { tiesOf } from './src/shared/moving/group'\nexport { parseLayout, serialiseLayout } from './src/shared/layout-schema'\nexport * as rooms from './src/shared/rooms'\nexport { sampleLayout } from './src/web/demo-layout'\nexport { taskMembership } from './src/renderer/canvas/task-members'",
    resolveDir: ROOT, loader: 'ts'
  },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, logLevel: 'silent'
})
const M = require(out)
const R = M.rooms

const check = (id, test) => {
  try { const r = test(); ok(id, r === true, r === true ? '' : JSON.stringify(r)?.slice(0, 1500)) } catch (error) { ok(id, false, error.stack) }
}
const same = require('node:util').isDeepStrictEqual
const eq = (a, b) => same(a, b) || { got: a, want: b }
const T = 1_770_000_000_000

/* ── Every shape of layout there has been ─────────────────────────────────── */
const read = (...p) => readFileSync(join(ROOT, ...p), 'utf8')
const year = () => JSON.parse(read('scripts/fixtures/moving/v7.0.0.layout.json'))
const cast = JSON.parse(read('scripts/fixtures/rd-sample/workspace.json'))
const bare = (panels, extra = {}) => ({ version: 1, activeWorkspaceId: 'w', workspaces: [{ id: 'w', name: 'Workspace', panels, groups: [], camera: { x: 0, y: 0, scale: 1 }, selectedId: null, focusedId: null, bookmarks: [], runs: [], ...extra }] })
const term = (id, extra = {}) => ({ id, x: 0, y: 0, w: 400, h: 300, z: 1, cwd: '/w/app', args: [], ...extra })
const chat = (id, extra = {}, more = {}) => ({ id, x: 0, y: 0, w: 400, h: 300, z: 1, kind: 'chat', chat: { cwd: '/w/app', sessionId: `s-${id}`, ...extra }, ...more })
const task = (id, extra = {}) => ({ id, source: 'typed', title: `Task ${id}`, state: 'todo', createdAt: 1, updatedAt: 1, ...extra })
const mate = (id, extra = {}) => ({ id, name: id, brief: '', places: [], services: [], memory: id, chats: [], messaging: false, scheduling: false, ...extra })

const FIXTURES = {
  ...Object.fromEntries(readdirSync(join(ROOT, 'scripts/fixtures/upgrade')).filter((f) => f.endsWith('.json')).map((f) => [f.replace('.layout.json', ''), read('scripts/fixtures/upgrade', f)])),
  'v7.0.0, a year of work': JSON.stringify(year()),
  'the redesign sample': JSON.stringify(require('./fixtures/rd-sample/load.cjs').sampleLayout(cast, '/w')),
  'the web demo': JSON.stringify(M.sampleLayout(cast, '/w')),
  'before workspaces': JSON.stringify({ version: 1, panels: [term('a')], camera: { x: 0, y: 0, scale: 1 } }),
  'nothing optional': JSON.stringify(bare([term('a', { command: 'claude' })])),
  'an empty canvas': JSON.stringify(bare([])),
  'broken: not JSON': '{"version":1,"workspa',
  'broken: a list': '[]',
  'broken: half of it is wrong': JSON.stringify(bare([term('a'), null, { id: 'b' }, chat('c'), { ...chat('d'), chat: 7 }], { workItems: [task('t'), { id: 'u' }, null, task('v', { merged: { into: 'main' }, state: 'done' })], groups: 'none', runs: [null] })),
  'broken: one id twice': JSON.stringify({ ...bare([chat('a'), chat('a'), term('b')], { workItems: [task('t'), task('t', { title: 'Another' })] }), teammates: [mate('m'), mate('m')] }),
  'newer than this app': JSON.stringify({ ...bare([chat('a')]), version: 99 })
}
const parse = (raw) => M.parseLayout(raw).snapshot

/** Counted from the file as it was read, one plain sum at a time. */
function countOf(layout, ws) {
  const sum = (key) => ws.panels.reduce((n, p) => n + (p[key] ?? []).length, 0)
  return {
    panel: ws.panels.length, link: sum('links'), connector: sum('connectors'), wire: sum('wires'),
    task: (ws.workItems ?? []).length, receipt: (ws.retainedOutcomes ?? []).length, group: ws.groups.length, run: ws.runs.length,
    pin: (ws.annotations ?? []).length, bookmark: ws.bookmarks.length, command: layout.presets.length, workflow: layout.templates.length,
    prompt: layout.prompts.length, teammate: layout.teammates.length, routine: layout.routines.length, shelf: layout.shelf.columns.length, folder: layout.worktrees.length
  }
}

/** Everything that must hold of any plan at all. Null when it does. */
function wrong(layout, ws, changes) {
  const plan = M.planMove(layout, ws.id, changes)
  if (plan === null) return 'no plan'
  const counted = {}
  for (const { thing } of plan.fates) counted[thing.sort] = (counted[thing.sort] ?? 0) + 1
  for (const [sort, n] of Object.entries(countOf(layout, ws))) if ((counted[sort] ?? 0) !== n) return `${n} of ${sort} in the file, ${counted[sort] ?? 0} in the plan`
  if (new Set(plan.fates.map((f) => f.thing.ref)).size !== plan.fates.length) return 'two things have one ref'
  const byKey = new Map(plan.rooms.map((r) => [r.key, r]))
  if (byKey.size !== plan.rooms.length) return 'two rooms have one key'
  for (const { thing, fate } of plan.fates) {
    if (fate.kind === 'stays') {
      if (fate.why.trim() === '') return `${thing.ref} stays and nobody says why`
      const open = fate.open
      if (!('page' in open) && !('itemId' in open) && !ws.panels.some((p) => p.id === open.panelId) && thing.sort !== 'group') return `${thing.ref} opens on a panel that is not there`
    }
    if (fate.kind !== 'room') continue
    const room = byKey.get(fate.room)
    if (room === undefined) return `${thing.ref} is in a room that is not in the plan`
    const inIt = fate.as === 'task' ? room.tasks.some((t) => t.itemId === thing.id)
      : fate.as === 'agent' ? room.agents.some((a) => (thing.sort === 'teammate' ? a.agentId === `t:${thing.id}` : a.panelId === thing.id))
        : room.tasks.some((t) => t.itemId === ws.panels.find((p) => p.id === thing.id).work.itemId)
    if (!inIt) return `${thing.ref} is said to be in ${room.name} and is not`
  }
  /* The other way round: nobody is in a room that the list does not say. */
  const saidIn = (sort, id) => plan.fates.filter((f) => f.fate.kind === 'room' && f.thing.sort === sort && f.thing.id === id).length
  for (const r of plan.rooms) {
    if (r.name.trim() === '' || r.name.length > 80 || /^room \d+$/i.test(r.name)) return `a room called ${JSON.stringify(r.name)}`
    if (r.agents.length > R.ROOM_TEAM_MAX) return `${r.agents.length} agents in ${r.name}`
    if (r.tasks.length + r.agents.length === 0) return `${r.name} is empty`
    for (const t of r.tasks) if (saidIn('task', t.itemId) !== 1) return `${t.itemId} is in ${r.name} and the list says otherwise`
    for (const a of r.agents) if (a.panelId !== undefined && saidIn('panel', a.panelId) !== 1) return `${a.panelId} is in ${r.name} and the list says otherwise`
  }
  if (new Set(plan.rooms.map((r) => r.name.toLowerCase())).size !== plan.rooms.length && changes?.names === undefined) return 'two rooms have one name'
  /* And it can be done, saved and read back. */
  const had = ws.rooms ?? []
  const made = M.makeRooms(plan, had, { id: 'm1', at: T })
  if (!made.ok) return made.reason
  if (made.value.some((r) => r.reviewed !== false)) return 'a room arrived as if somebody had looked at it'
  const saved = R.saveRooms(had, { rooms: made.value })
  if (saved.kind !== 'saved') return `${saved.kind}: ${saved.reason ?? ''}`
  const warnings = []
  const back = R.parseRooms(JSON.parse(JSON.stringify(saved.rooms)), warnings)
  if (warnings.length > 0 || !same(back, saved.rooms)) return `read back differently: ${warnings.join('; ')}`
  const undone = M.unmakeRooms(saved.rooms, 'm1')
  if (!undone.ok || !same(undone.value, had)) return `undoing it leaves ${undone.ok ? undone.value.length : undone.reason}`
  /* What Git has is accepted, and nothing else is. */
  for (const r of made.value) for (const w of r.plan) {
    const stage = R.handoverState(r.handovers.find((h) => h.itemId === w.itemId)).stage
    const item = ws.workItems.find((i) => i.id === w.itemId)
    if ((stage === 'accepted') !== (item.merged !== undefined)) return `${w.itemId} is ${stage}`
    if (item.state === 'done' && item.merged === undefined) return `${w.itemId} was done, and would be done again`
  }
  return null
}

for (const [name, raw] of Object.entries(FIXTURES)) check(`moving.count.1 every thing has one fate: ${name}`, () => {
  const layout = parse(raw)
  const before = JSON.stringify(layout)
  const bad = layout.workspaces.map((ws) => wrong(layout, ws)).filter((x) => x !== null)
  return bad.length === 0 && JSON.stringify(layout) === before ? true : { bad, changed: JSON.stringify(layout) !== before }
})

/* ── A year of work, by name ──────────────────────────────────────────────── */
const y = parse(JSON.stringify(year()))
const yp = M.planMove(y, 'w1')
const shape = (plan) => plan.rooms.map((r) => [r.name, r.tasks.map((t) => t.itemId), r.agents.map((a) => (a.panelId === undefined ? a.agentId : `${a.agentId} in ${a.panelId}`))])
const fate = (plan, ref) => plan.fates.find((f) => f.thing.ref === ref)?.fate
check('moving.year.1 its work comes together under names from the canvas', () => eq(shape(yp), [
  // The board keeps its newest work first, and so does this.
  ['Pick names for the plans', ['names'], []],
  ['api', ['limits', 'keys'], ['t:bo in c-bo']],
  ['shop', ['refunds', 'stock'], ['t:ada in c-ada']],
  ['Checkout rewrite', ['pay', 'pay-errors'], ['p:c-pay in c-pay', 'p:t-codex in t-codex']],
  ['Search spike', [], ['p:t-run-a in t-run-a', 'p:t-run-b in t-run-b']]
]))
check('moving.year.2 what stays says why, and none of it by a rule for something else', () => {
  const why = (ref) => { const f = fate(yp, ref); return f?.kind === 'stays' ? f.why : f }
  return eq(['panel:c-ada-old', 'panel:n-pay', 'panel:t-shell', 'panel:c-boss', 'panel:k-gone', 'panel:k-old', 'task:old-done', 'teammate:cy', 'receipt:ro-1', 'command:my-claude'].map(why),
    [M.STAYS.seated('Ada', 'shop'), M.KIND_STAYS.note, M.KIND_STAYS.terminal, M.STAYS.supervisor, M.STAYS.cardGone, M.STAYS.cardOf, M.STAYS.done, M.STAYS.idle, M.SORT_STAYS.receipt, M.SORT_STAYS.command])
})
check('moving.year.3 the ones that ended are not work to do again', () => eq(yp.rooms.flatMap((r) => r.tasks.filter((t) => t.merged).map((t) => t.itemId)), ['stock']))
check('moving.ties.1 every agent the canvas frames a task with is one the plan knows of', () => {
  /* The current app's own answer to "what belongs to this task", asked of the same layout. */
  const ws = y.workspaces[0]
  const agents = new Map(yp.rooms.flatMap((r) => r.agents.filter((a) => a.panelId).map((a) => [a.panelId, a.agentId])))
  const movable = { layout: y, ws, tasks: new Map(ws.workItems.map((i) => [i.id, i])), agents: new Map([...agents.values()].map((id) => [id, {}])), agentOfPanel: agents }
  const missed = ws.workItems.flatMap((item) => {
    const lane = y.worktrees.find((w) => w.id === item.worktreeId)
    const canvas = M.taskMembership({ item, panels: ws.panels.map((p) => ({ ...p, kind: p.kind ?? 'terminal', rect: { id: p.id } })), lane, runs: ws.runs, cwdOf: (id) => { const p = ws.panels.find((q) => q.id === id); return p.chat?.cwd ?? p.cwd } })
    const ties = M.tiesOf(movable, item)
    return canvas.members.filter((m) => agents.has(m.panelId) && ![...ties.sure, ...ties.near].includes(agents.get(m.panelId))).map((m) => `${item.id}: ${m.panelId} (${m.reason})`)
  })
  return eq(missed, [])
})

/* ── What the person changes first ────────────────────────────────────────── */
const planned = (changes) => { const bad = wrong(y, y.workspaces[0], changes); if (bad !== null) throw new Error(bad); return M.planMove(y, 'w1', changes) }
const keyOf = (name) => yp.rooms.find((r) => r.name === name).key
check('moving.change.1 a name they give is the name', () => planned({ names: { [keyOf('shop')]: '  The shop ' } }).rooms.find((r) => r.key === keyOf('shop')).name === 'The shop')
check('moving.change.2 a room left out stays, all of it, with the reason', () => {
  const p = planned({ without: [keyOf('Checkout rewrite')] })
  return eq([p.rooms.length, ...['task:pay', 'task:pay-errors', 'panel:c-pay', 'panel:t-codex'].map((r) => fate(p, r).why), fate(p, 'panel:k-pay').why], [4, ...Array(4).fill(M.STAYS.roomOut), M.STAYS.cardOf])
})
check('moving.change.3 one thing left out stays, and the rest goes on', () => {
  const p = planned({ without: ['task:refunds', 'teammate:bo'] })
  return eq([fate(p, 'task:refunds').why, fate(p, 'panel:r-refunds').kind, fate(p, 'teammate:bo').why, fate(p, 'panel:c-bo').why, p.unmet], [M.STAYS.out, 'stays', M.STAYS.out, M.STAYS.out, []])
})
check('moving.change.4 a task put in another room goes there, with who worked on nothing else', () => {
  const p = planned({ put: { 'task:keys': keyOf('shop'), 'task:names': keyOf('shop') } })
  return eq([fate(p, 'task:keys').room, fate(p, 'teammate:bo').room, p.rooms.some((r) => r.name.startsWith('Pick'))], [keyOf('shop'), keyOf('shop'), false])
})
check('moving.change.5 a room of their own', () => {
  const p = planned({ put: { 'panel:t-run-a': 'own:1', 'task:names': 'own:1' }, names: { 'own:1': 'Naming' } })
  return eq(shape(p).find((r) => r[0] === 'Naming'), ['Naming', ['names'], ['p:t-run-a in t-run-a']])
})
check('moving.change.6 a change to something that is gone is named, and does nothing', () => {
  const p = planned({ names: { 'place:/gone': 'x' }, without: ['task:gone'], put: { 'task:pay': 'group:gone', 'panel:gone': keyOf('shop') } })
  return eq([p.unmet.sort(), shape(p)], [['panel:gone', 'place:/gone', 'task:gone', 'task:pay'], shape(yp)])
})

/* ── Rooms that are there already ─────────────────────────────────────────── */
check('moving.again.1 moving twice moves nothing twice', () => {
  const made = M.makeRooms(yp, [], { id: 'm0', at: T }).value
  const ws = { ...y.workspaces[0], rooms: R.saveRooms([], { rooms: made }).rooms }
  const layout = { ...y, workspaces: [ws] }
  const bad = wrong(layout, ws)
  const p = M.planMove(layout, 'w1')
  return bad === null ? eq([p.rooms, fate(p, 'task:pay'), fate(p, 'panel:k-pay').kind, fate(p, 'panel:c-ada-old').why], [[], { kind: 'already', roomId: made.find((r) => r.name === 'Checkout rewrite').id }, 'already', M.STAYS.seated('Ada', 'shop')]) : bad
})
check('moving.again.2 undoing leaves other rooms alone, and refuses where work has started', () => {
  const made = M.makeRooms(yp, [], { id: 'm1', at: T }).value
  const other = R.newRoom({ id: 'moved-m1-1-mine', name: 'Mine', goal: '', at: T }).value
  const clean = M.unmakeRooms([other, ...made], 'm1')
  const pay = made.find((r) => r.name === 'Checkout rewrite')
  const looked = R.reviewRoom(pay)
  const begun = R.recordHandover(looked, 'pay', { kind: 'assigned', agent: 'p:c-pay', at: T, by: 'you' }, [])
  if (!begun.ok) return begun
  const refused = M.unmakeRooms([other, ...made.map((r) => (r === pay ? begun.value : r))], 'm1')
  return eq([clean.ok && clean.value, refused.ok, refused.reason?.startsWith('Checkout rewrite: ')], [[other], false, true])
})

/* ── Caps ─────────────────────────────────────────────────────────────────── */
const planOf = (raw) => { const layout = parse(JSON.stringify(raw)); const bad = layout.workspaces.map((ws) => wrong(layout, ws)).find((x) => x !== null); if (bad) throw new Error(bad); return M.planMove(layout, layout.workspaces[0].id) }
check('moving.caps.1 more agents than a room seats make a second room, and a task keeps its own', () => {
  const p = planOf(bare(Array.from({ length: 60 }, (_, i) => chat(`c${i}`)), { workItems: Array.from({ length: 60 }, (_, i) => task(`t${i}`, { panelId: `c${i}`, createdAt: 100 - i })) }))
  return eq([p.rooms.map((r) => r.name), p.rooms.every((r) => r.tasks.every((t) => r.agents.some((a) => a.panelId === `c${t.itemId.slice(1)}`)))], [['app', 'app (2)', 'app (3)'], true])
})
check('moving.caps.2 past fifty rooms, the ones with work to do go first', () => {
  const p = planOf(bare(Array.from({ length: 70 }, (_, i) => chat(`c${i}`, { cwd: `/w/r${i}` })), { workItems: [task('last', { panelId: 'c69' })] }))
  return eq([p.rooms.length, fate(p, 'task:last').kind, p.fates.filter((f) => f.fate.why === M.STAYS.tooMany(50)).length], [50, 'room', 20])
})
check('moving.caps.3 a task more agents worked on than a room seats loses none of them', () => {
  const raw = bare(Array.from({ length: 30 }, (_, i) => chat(`c${i}`, { cwd: '/w/lane' })), { workItems: [task('t', { panelId: 'c29', worktreeId: 'wt' })] })
  const p = planOf({ ...raw, worktrees: [{ id: 'wt', root: '/w/app', path: '/w/lane', branch: 'b', createdAt: 1, panelId: 'c0' }] })
  return eq([p.rooms.map((r) => r.agents.length), p.rooms[0].agents[0].panelId], [[24, 6], 'c29'])
})
check('moving.ties.2 whoever worked in its lane, opened it or owns a step of it goes where the task goes', () => {
  const at = { cwd: '/w/elsewhere' }
  const raw = bare([chat('talk'), chat('opened', at), chat('inside', { cwd: '/w/lane/src' }), chat('step', at), chat('nobody', at)], {
    groups: [{ id: 'g', label: 'Search', colour: 'blue', panelIds: ['talk'] }],
    workItems: [task('t', { panelId: 'talk', worktreeId: 'wt', plan: { steps: [{ id: 's', title: 'Half', owner: 'step', dependsOn: [] }], createdAt: 1 } })]
  })
  const p = planOf({ ...raw, worktrees: [{ id: 'wt', root: '/w/app', path: '/w/lane', branch: 'b', createdAt: 1, panelId: 'opened' }] })
  return eq(p.rooms.map((r) => [r.name, r.agents.map((a) => a.panelId)]), [['Search', ['talk', 'opened', 'step', 'inside']], ['elsewhere', ['nobody']]])
})
check('moving.names.1 folders with one name are told apart, and long names are cut before their number', () => {
  const two = planOf(bare([chat('a', { cwd: '/x/one/api' }), chat('b', { cwd: '/x/two/api' })]))
  const long = 'A very long name '.repeat(9)
  const groups = planOf(bare([chat('a'), chat('b')], { groups: ['a', 'b'].map((id) => ({ id: `g${id}`, label: long, colour: 'blue', panelIds: [id] })) }))
  return eq([two.rooms.map((r) => r.name), groups.rooms.map((r) => [r.name.length <= 80, r.name.slice(-3)])], [['one/api', 'two/api'], [[true, groups.rooms[0].name.slice(-3)], [true, '(2)']]])
})
check('moving.names.2 the home folder and nowhere at all are not a place', () => {
  const p = planOf(bare([chat('a', { cwd: '~' }), chat('b', { cwd: '/Users/me' }), chat('c', { cwd: '/' }), term('d', { command: 'claude', cwd: '~/app' }), chat('e', { cwd: '/Users/me/app' })]))
  return eq(p.rooms.map((r) => r.agents.map((a) => a.panelId)), [['a', 'b', 'c'], ['d', 'e']])
})

/* ── Anything at all ──────────────────────────────────────────────────────── */
const rnd = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
function anyLayout(seed) {
  const r = rnd(seed), int = (n) => Math.floor(r() * n), pick = (xs) => xs[int(xs.length)], maybe = (p, v) => (r() < p ? v : {})
  const ids = Array.from({ length: int(40) }, (_, i) => pick([`p${i}`, `p${int(12)}`, `odd#${int(3)}`, ' ', 'x'.repeat(250)]))
  const cwd = () => pick(['~', '/', '/Users/me', '/Users/me/app', '~/app', '/Users/me/app/sub', '/w/lane-1/src', '/w/other/app', 'rel/ative', ''])
  const some = () => pick([...ids, 'gone'])
  const panels = ids.map((id) => pick([
    () => chat(id, { cwd: cwd(), ...maybe(0.4, { teammateId: pick(['ada', 'bo', 'left']) }), ...maybe(0.05, { supervisor: true }), ...maybe(0.1, { sandbox: true }) }),
    () => chat(id, { cwd: cwd() }), () => term(id, { cwd: cwd(), ...maybe(0.5, { command: pick(['claude', '/bin/codex', 'zsh']) }), ...maybe(0.3, { agent: 'codex' }) }),
    () => ({ ...term(id), kind: 'work', work: { itemId: `t${int(20)}` } }), () => ({ ...term(id), kind: 'note', note: { form: 'sticky', text: pick(['', 'hello']) } })
  ])()).map((p) => ({ ...p, ...maybe(0.3, { links: [{ to: some() }] }) }))
  const items = Array.from({ length: int(25) }, () => task(pick([`t${int(20)}`, ' ', 'y'.repeat(250), 't1#2']), {
    title: pick(['Fix it', 'Fix it', 'z'.repeat(200), ' ', 'ghp_0123456789abcdefghijklmnopqrstuvwxyz']), state: pick(['todo', 'working', 'review', 'done']), createdAt: int(99), ...maybe(0.5, { panelId: some() }), ...maybe(0.3, { teammateId: pick(['ada', 'bo', 'left']) }),
    ...maybe(0.3, { worktreeId: pick(['wt', 'nope']) }), ...maybe(0.3, { merged: { into: pick(['main', ' ']), sha: 'abc', at: pick([5, -1]) } })
  }))
  return {
    ...bare(panels, {
      name: pick(['Workspace', 'Mine']), workItems: items,
      groups: Array.from({ length: int(4) }, (_, i) => ({ id: `g${i}`, label: pick(['', 'Same', 'same', 'Other']), colour: 'blue', panelIds: [some(), some(), some()] })),
      runs: Array.from({ length: int(4) }, (_, i) => ({ id: `r${i}`, name: pick(['Spike', 'same']), panelIds: [some(), some()], edges: [], startedAt: int(9), entries: [] }))
    }),
    teammates: [mate('ada', { chats: [some(), some()], places: [cwd()] }), mate('bo', { places: ['/w/other/app'] })],
    worktrees: [{ id: 'wt', root: '/Users/me/app', path: '/w/lane-1', branch: 'b', createdAt: 1, panelId: some() }]
  }
}
check('moving.any.1 1,500 layouts nobody would draw, with changes nobody would make', () => {
  for (let seed = 1; seed <= 1500; seed += 1) {
    const layout = parse(JSON.stringify(anyLayout(seed)))
    for (const ws of layout.workspaces) {
      // A merge with no branch or an impossible time is not proof of one, and `wrong` would call it proof.
      for (const i of ws.workItems ?? []) if (i.merged && (i.merged.into.trim() === '' || i.merged.at < 0)) delete i.merged
      const plan = M.planMove(layout, ws.id)
      const r = rnd(seed), pick = (xs) => xs[Math.floor(r() * xs.length)]
      const keys = [...plan.rooms.map((x) => x.key), 'own:1', 'nowhere'], refs = plan.fates.map((f) => f.thing.ref)
      const changes = { without: [pick(keys), pick(refs) ?? 'x'], put: { [pick(refs) ?? 'x']: pick(keys), [pick(refs) ?? 'x']: pick(keys) } }
      for (const c of [undefined, changes]) { const bad = wrong(layout, ws, c); if (bad !== null) return { seed, changes: c, bad } }
      if (!same(M.planMove(layout, ws.id), plan)) return { seed, bad: 'two answers to one question' }
    }
  }
  return true
})
check('moving.quick.1 200 panels and 200 tasks are planned and made in well under a second', () => {
  const layout = parse(JSON.stringify(bare(Array.from({ length: 200 }, (_, i) => chat(`c${i}`, { cwd: `/w/r${i % 12}` }, { links: [{ to: `c${(i + 1) % 200}` }] })), { workItems: Array.from({ length: 200 }, (_, i) => task(`t${i}`, { panelId: `c${i}` })) })))
  const from = process.hrtime.bigint()
  const made = M.makeRooms(M.planMove(layout, 'w'), [], { id: 'm', at: T })
  const ms = Number(process.hrtime.bigint() - from) / 1e6
  if (process.argv.includes('--kinds')) console.log(`200 panels: ${ms.toFixed(0)} ms`)
  return made.ok && ms < 1000 ? true : { ms, made: made.ok || made.reason }
})

/* ── For the wave after this one: what people have that a room cannot hold ── */
if (process.argv.includes('--kinds')) {
  const kinds = new Map()
  for (const [name, raw] of Object.entries(FIXTURES)) {
    const layout = parse(raw)
    for (const ws of layout.workspaces) for (const { thing, fate: f } of M.planMove(layout, ws.id).fates) if (f.kind === 'stays' && f.why === M.KIND_STAYS[thing.kind]) {
      const k = kinds.get(thing.kind) ?? { panels: 0, files: new Set() }
      k.panels += 1; k.files.add(name); kinds.set(thing.kind, k)
    }
  }
  console.log(`\nWhat a room has no place for, in ${Object.keys(FIXTURES).length} layouts:`)
  for (const [kind, k] of [...kinds].sort((a, b) => b[1].files.size - a[1].files.size || b[1].panels - a[1].panels)) console.log(`  ${kind.padEnd(9)} in ${k.files.size} layouts, ${k.panels} panels`)
}

const failed = results.filter((r) => !r.pass).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed === 0 ? 0 : 1)
