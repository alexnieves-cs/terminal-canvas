/* Run with: node scripts/verify-one-moving.cjs   (add --kinds for the tally of what stays)
   M1300. The plan of a move: a saved canvas in, the rooms it would become and
   the reason for everything that stays out.

   Plain node. What goes wrong here is SILENT in the app: a thing in no list at
   all, a merged task that is built a second time, two rooms holding one agent.
   So the counts are plain sums made here, over the file itself where the app
   keeps all of it and over what the app reads where it does not, and never by
   asking the code that is being checked. Random layouts come last, with their
   seed printed. */
'use strict'
const { buildSync } = require('esbuild')
const { readFileSync, readdirSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-moving.cjs')
buildSync({
  stdin: {
    contents: "export * from './src/shared/moving'\nexport { KIND_STAYS, SORT_STAYS, STAYS, TOGETHER } from './src/shared/moving/words'\nexport { tiesOf } from './src/shared/moving/group'\nexport { parseLayout, serialiseLayout } from './src/shared/layout-schema'\nexport * as rooms from './src/shared/rooms'\nexport { sampleLayout } from './src/web/demo-layout'\nexport { WORK_ITEMS_MAX } from './src/shared/work-items'\nexport { taskMembership } from './src/renderer/canvas/task-members'",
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

function countOf(layout, ws) {
  const n = (list) => (Array.isArray(list) ? list.length : 0)
  const sum = (key) => ws.panels.reduce((all, p) => all + n(p[key]), 0)
  return {
    panel: ws.panels.length, link: sum('links'), connector: sum('connectors'), wire: sum('wires'),
    task: n(ws.workItems), receipt: n(ws.retainedOutcomes), group: n(ws.groups), run: n(ws.runs),
    pin: n(ws.annotations), bookmark: n(ws.bookmarks), command: n(layout.presets), workflow: n(layout.templates),
    prompt: n(layout.prompts), teammate: n(layout.teammates), routine: n(layout.routines), shelf: n(layout.shelf?.columns), folder: n(layout.worktrees)
  }
}
const fits = (plan, count) => {
  const got = {}
  for (const { thing } of plan.fates) got[thing.sort] = (got[thing.sort] ?? 0) + 1
  const off = Object.entries(count).find(([sort, n]) => (got[sort] ?? 0) !== n)
  return off === undefined ? null : `${off[1]} of ${off[0]} in the file, ${got[off[0]] ?? 0} in the plan`
}

/** Everything that must hold of any plan at all. Null when it does. */
function wrong(layout, ws, changes) {
  const plan = M.planMove(layout, ws.id, changes)
  if (plan === null) return 'no plan'
  const miscounted = fits(plan, countOf(layout, ws))
  if (miscounted !== null) return miscounted
  if (new Set(plan.fates.map((f) => f.thing.ref)).size !== plan.fates.length) return 'two things have one ref'
  const byKey = new Map(plan.rooms.map((r) => [r.key, r]))
  if (byKey.size !== plan.rooms.length) return 'two rooms have one key'
  if (plan.fates.some((f) => byKey.has(f.thing.ref))) return 'a room and a thing go by one name'
  for (const { thing, fate } of plan.fates) {
    if (fate.kind === 'stays') {
      if (fate.why.trim() === '') return `${thing.ref} stays and nobody says why`
      if (fate.why === M.STAYS.unknown) return `${thing.ref} stays and no rule said so`
      const theirs = thing.sort === 'teammate' && ((ws.workItems ?? []).some((i) => i.teammateId === thing.id) || ws.panels.some((p) => p.chat?.teammateId === thing.id))
      if (fate.why === M.STAYS.idle && theirs) return `${thing.ref} is said to have nothing here`
      if (thing.sort === 'task' && fate.open.itemId !== thing.id) return `${thing.ref} opens something else`
      const open = fate.open
      if (!('page' in open) && !('itemId' in open) && !ws.panels.some((p) => p.id === open.panelId) && thing.sort !== 'group') return `${thing.ref} opens on a panel that is not there`
    }
    if (fate.kind === 'already') {
      const r = (ws.rooms ?? []).find((x) => x.id === fate.roomId)
      const item = ws.panels.find((p) => p.id === thing.id)?.work?.itemId ?? thing.id
      const there = r !== undefined && (thing.sort === 'task' || thing.kind === 'work' ? r.plan.some((w) => w.itemId === item) : r.team.some((x) => x.from === undefined && (thing.sort === 'teammate' ? x.agentId === `t:${thing.id}` : x.panelId === thing.id)) || r.yours?.includes(thing.id) === true)
      if (!there) return `${thing.ref} is said to be in ${r?.name} already`
    }
    if (fate.kind !== 'room') continue
    const room = byKey.get(fate.room)
    if (room === undefined) return `${thing.ref} is in a room that is not in the plan`
    const inIt = fate.as === 'task' ? room.tasks.some((t) => t.itemId === thing.id)
      : fate.as === 'agent' ? room.agents.some((a) => (thing.sort === 'teammate' ? a.agentId === `t:${thing.id}` : a.panelId === thing.id))
        : fate.as === 'yours' ? room.yours.some((y) => y.panelId === thing.id) && thing.kind === 'terminal' && !M.runsAgent(ws.panels.find((p) => p.id === thing.id))
        : room.tasks.some((t) => t.itemId === ws.panels.find((p) => p.id === thing.id).work.itemId)
    if (!inIt) return `${thing.ref} is said to be in ${room.name} and is not`
  }
  /* The other way round: nobody is in a room that the list does not say. */
  const saidIn = (sort, id) => plan.fates.filter((f) => f.fate.kind === 'room' && f.thing.sort === sort && f.thing.id === id).length
  for (const r of plan.rooms) {
    if (r.name.trim() === '' || r.name.length > 80 || /^room \d+$/i.test(r.name)) return `a room called ${JSON.stringify(r.name)}`
    if (r.agents.length > R.ROOM_TEAM_MAX) return `${r.agents.length} agents in ${r.name}`
    if (r.yours.length > R.ROOM_YOURS_MAX) return `${r.yours.length} terminals in ${r.name}`
    for (const y of r.yours) if (saidIn('panel', y.panelId) !== 1) return `${y.panelId} is in ${r.name} and the list says otherwise`
    if (r.tasks.length + r.agents.length + r.yours.length === 0) return `${r.name} is empty`
    for (const t of r.tasks) if (saidIn('task', t.itemId) !== 1) return `${t.itemId} is in ${r.name} and the list says otherwise`
    for (const a of r.agents) if (a.panelId !== undefined && saidIn('panel', a.panelId) !== 1) return `${a.panelId} is in ${r.name} and the list says otherwise`
  }
  if (new Set(plan.rooms.map((r) => r.name.toLowerCase())).size !== plan.rooms.length) return 'two rooms have one name'
  /* And it can be done, saved and read back. */
  const had = ws.rooms ?? []
  if (plan.rooms.some((r) => had.some((h) => h.name.toLowerCase() === r.name.toLowerCase()) && !Object.keys(changes?.names ?? {}).includes(r.key))) return 'a name that was taken'
  /* What was asked was done, or is named as not done. */
  const where = (ref) => { const f = plan.fates.find((x) => x.thing.ref === ref)?.fate; return f?.kind === 'room' ? f.room : undefined }
  for (const x of changes?.without ?? []) if (!plan.unmet.includes(x) && (byKey.has(x) || where(x) !== undefined)) return `${x} was left out and moves`
  for (const x of plan.unmet) if ((changes.without ?? []).includes(x) && plan.fates.some((f) => f.thing.ref === x && f.fate.kind === 'stays')) return `${x} was left out and is said not to be`
  for (const r of plan.rooms) if (r.tasks.some((t, i) => i > 0 && ws.workItems.find((w) => w.id === t.itemId).createdAt < ws.workItems.find((w) => w.id === r.tasks[i - 1].itemId).createdAt)) return `${r.name} has a newer task before an older one`
  for (const [ref, to] of Object.entries(changes?.put ?? {})) if (!plan.unmet.includes(ref) && !(changes.without ?? []).includes(ref) && where(ref) !== to) return `${ref} was put in ${to} and is in ${where(ref)}`
  const made = M.makeRooms(plan, had, { id: 'm1', at: T })
  if (!made.ok) return made.reason
  if (!same(made.value.map((r) => [r.name, r.goal]), plan.rooms.map((r) => [r.name, r.goal]))) return 'a room says something else than the plan did'
  if (!same(made.value.map((r) => r.yours ?? []), plan.rooms.map((r) => r.yours.map((y) => y.panelId)))) return 'a terminal is not in the room the plan said'
  if (made.value.some((r) => r.reviewed !== false)) return 'a room arrived as if somebody had looked at it'
  if (JSON.stringify([plan, made.value]).includes('ghp_01')) return 'part of a key got into it'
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
    if (item.merged && !same(r.handovers.find((h) => h.itemId === w.itemId).events.map((e) => [e.at, e.merged]), [[item.merged.at, item.merged]])) return `${w.itemId} was merged otherwise`
    if (item.state === 'done' && item.merged === undefined) return `${w.itemId} was done, and would be done again`
  }
  return null
}

for (const [name, raw] of Object.entries(FIXTURES)) check(`moving.count.1 every thing has one fate: ${name}`, () => {
  const layout = parse(raw)
  const before = JSON.stringify(layout)
  const bad = layout.workspaces.map((ws) => wrong(layout, ws)).filter((x) => x !== null)
  // What the app reads whole is counted in the file as well: a thing the reader lost would be missing on both sides above.
  if (!/^(broken|newer|before)/.test(name)) { const file = JSON.parse(raw); file.workspaces.forEach((ws, i) => { const off = fits(M.planMove(layout, layout.workspaces[i].id), countOf(file, ws)); if (off !== null) bad.push(`in the file itself: ${off}`) }) }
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
check('moving.year.4 a room says what put it together and nothing that is not so, and a goal only when it has one task', () => {
  const by = (name) => yp.rooms.find((r) => r.name === name)
  const pay = parse(JSON.stringify(year())); pay.workspaces[0].workItems = pay.workspaces[0].workItems.filter((i) => i.id === 'pay')
  return eq([by('Checkout rewrite').why, by('shop').why, by('Search spike').why, by('Pick names for the plans').why, yp.rooms.map((r) => r.goal), M.planMove(pay, 'w1').rooms.find((r) => r.name === 'Checkout rewrite').goal, by('shop').tasks],
    [M.TOGETHER.group('Checkout rewrite'), M.TOGETHER.place('/Users/me/shop'), M.TOGETHER.run('Search spike'), M.TOGETHER.loose, ['Pick names for the plans', '', '', '', ''], 'Let a customer pay with a card they saved before.',
      [{ itemId: 'refunds', title: 'Refund part of an order', state: 'review' }, { itemId: 'stock', title: 'Show what is in stock', state: 'done', merged: y.workspaces[0].workItems.find((i) => i.id === 'stock').merged }]])
})
check('moving.year.5 the names and reasons a person reads, written out', () => eq(
  ['panel:c-pay', 'panel:t-run-b', 'panel:c-ada-old', 'panel:b-docs', 'link:c-pay>n-pay'].map((ref) => yp.fates.find((f) => f.thing.ref === ref).thing.name).concat(yp.rooms[2].agents[0].name, fate(yp, 'panel:c-ada-old').why, yp.rooms[1].why, yp.rooms[3].why, yp.rooms[4].why, yp.rooms[0].why),
  ['Payments', 'codex in home', 'Ada in shop', 'page: example.com', '“Payments” to “Ask about the refund window”', 'Ada', 'Ada brings one conversation to a room, and another one is in shop', 'Work and conversations for /Users/me/api',
    'Your group “Checkout rewrite” on the canvas, and what goes with it', 'Your run “Search spike”, and what goes with it', 'It is not tied to one folder']))
check('moving.year.2 what stays says why, and none of it by a rule for something else', () => {
  const why = (ref) => { const f = fate(yp, ref); return f?.kind === 'stays' ? f.why : f }
  return eq(['panel:c-ada-old', 'panel:n-pay', 'panel:c-boss', 'panel:k-gone', 'panel:k-old', 'task:old-done', 'teammate:cy', 'receipt:ro-1', 'command:my-claude'].map(why),
    [M.STAYS.seated('Ada', 'shop'), M.KIND_STAYS.note, M.STAYS.supervisor, M.STAYS.cardGone, M.STAYS.cardOf, M.STAYS.done, M.STAYS.idle, M.SORT_STAYS.receipt, M.SORT_STAYS.command])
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
check('moving.change.7 a name they give wins over one the app picks, and a blank one is not a name', () => {
  const p = planned({ names: { [keyOf('Checkout rewrite')]: 'shop', [keyOf('api')]: '   ' } })
  return eq([p.rooms.map((r) => r.name), p.unmet], [['Pick names for the plans', 'api', 'shop (2)', 'shop', 'Search spike'], [keyOf('api')]])
})
check('moving.change.8 the conversation they put somewhere is the one that goes', () => {
  const to = keyOf('Checkout rewrite')
  const p = planned({ put: { 'panel:c-ada-old': to, 'panel:c-ada': keyOf('api') } })
  return eq([fate(p, 'panel:c-ada-old').room, fate(p, 'panel:c-ada').kind, p.unmet, p.rooms.find((r) => r.key === to).why], [to, 'stays', ['panel:c-ada'], `${M.TOGETHER.group('Checkout rewrite')}. ${M.TOGETHER.added}`])
})
check('moving.change.11 a task leaves behind whoever they said stays, and a card can be left out alone', () => {
  const p = planned({ put: { 'panel:c-bo': keyOf('api'), 'task:keys': keyOf('shop') }, without: ['panel:k-pay'] })
  return eq([fate(p, 'task:keys').room, fate(p, 'panel:c-bo').room, fate(p, 'panel:k-pay').why, fate(p, 'task:pay').kind, p.unmet], [keyOf('shop'), keyOf('api'), M.STAYS.out, 'room', []])
})
check('moving.change.12 who comes along with a task, and who does not', () => {
  const both = planned({ put: { 'task:stock': keyOf('api') } })
  const alone = planned({ put: { 'task:keys': keyOf('shop'), 'panel:c-bo': 'by-group:gone' } })
  const raw = bare([...Array.from({ length: 24 }, (_, i) => chat(`c${i}`)), chat('far', { cwd: '/w/far' })], { workItems: [task('t', { panelId: 'far' })] })
  const layout = parse(JSON.stringify(raw)), changes = { put: { 'task:t': 'place:/w/app' } }
  const full = M.planMove(layout, 'w', changes)
  return eq([fate(both, 'teammate:ada').room, fate(alone, 'teammate:bo').room, alone.unmet, wrong(layout, layout.workspaces[0], changes), full.rooms.map((r) => [r.tasks.length, r.agents.length])],
    [keyOf('shop'), keyOf('shop'), ['panel:c-bo'], null, [[0, 1], [1, 24]]])
})
check('moving.change.15 a chat goes with its tasks when all of them are put in one room, and a room that was left out takes nothing', () => {
  const p = planOf(bare([chat('c')], { workItems: [task('a', { panelId: 'c' }), task('b', { panelId: 'c' })] }), { put: { 'task:a': 'own:z', 'task:b': 'own:z' } })
  const half = planOf(bare([chat('c')], { workItems: [task('a', { panelId: 'c' }), task('b', { panelId: 'c' })] }), { put: { 'task:a': 'own:z' } })
  // Her tasks start in two rooms, so which of them is put first must not matter.
  const two = { ...bare([chat('a1', { teammateId: 'ada' }), chat('b1', { teammateId: 'ada', cwd: '/w/web' })], { workItems: [task('a', { panelId: 'a1' }), task('b', { panelId: 'b1' })] }), teammates: [mate('ada')] }
  const orders = [['a', 'b'], ['b', 'a']].map((o) => planOf(two, { put: Object.fromEntries(o.map((t) => [`task:${t}`, 'own:z'])) }).rooms.map((r) => [r.key, r.tasks.length, r.agents.length]))
  const no = planOf(bare([chat('c')]), { without: ['own:z'], put: { 'panel:c': 'own:z' } })
  return eq([p.rooms.map((r) => [r.key, r.tasks.length, r.agents.length, r.why]), half.rooms.map((r) => [r.tasks.length, r.agents.length]).sort(), no.unmet.includes('panel:c'), no.rooms.map((r) => r.key), orders],
    [[['own:z', 2, 1, 'You put these together']], [[1, 0], [1, 1]], true, ['place:/w/app'], [[['own:z', 2, 1]], [['own:z', 2, 1]]]])
})
check('moving.change.13 of two chats of one teammate the first asked for goes, and a room of only what they put there says so', () => {
  const p = planned({ put: { 'panel:c-ada-old': keyOf('api'), 'panel:c-ada': keyOf('api') } })
  const q = planned({ put: { 'task:names': keyOf('Search spike') }, without: ['panel:t-run-a', 'panel:t-run-b'] })
  const some = planned({ put: { 'task:names': keyOf('Search spike') } })
  const why = (x) => x.rooms.find((r) => r.key === keyOf('Search spike')).why
  return eq([fate(p, 'panel:c-ada-old').kind, p.unmet, why(q), why(some)], ['room', ['panel:c-ada'], M.TOGETHER.own, `${M.TOGETHER.run('Search spike')}. ${M.TOGETHER.added}`])
})
check('moving.change.14 what counts as done is where it ended: left out by either name, or in a room past the fiftieth', () => {
  const both = planned({ without: ['teammate:ada', 'panel:c-ada'] })
  const layout = parse(JSON.stringify(bare(Array.from({ length: 51 }, (_, i) => chat(`c${i}`, { cwd: `/w/r${i}` })), { workItems: Array.from({ length: 50 }, (_, i) => task(`t${i}`, { panelId: `c${i}` })) })))
  const changes = { put: { 'panel:c50': 'own:a' } }, past = M.planMove(layout, 'w', changes)
  return eq([both.unmet, wrong(layout, layout.workspaces[0], changes), past.rooms.length, fate(past, 'panel:c50').kind, past.unmet.includes('panel:c50')], [[], null, 50, 'stays', true])
})
check('moving.change.9 a teammate whose chat and task both stay is not said to have none', () => {
  const p = planned({ without: ['panel:c-bo', 'task:keys'] })
  return eq([fate(p, 'teammate:bo').why, p.rooms.find((r) => r.name === 'Limit how often a client may ask')?.agents], [M.STAYS.notWith, []])
})
check('moving.change.16 whoever leaves a full room makes a place in it, and who comes along never hangs on which task was put first', () => {
  const many = (k, n) => Array.from({ length: n }, (_, i) => chat(`${k}${i}`, { cwd: `/w/${k}` })), M24 = R.ROOM_TEAM_MAX
  const on = (panels, tasks, puts) => [puts, [...puts].reverse()].map((order) => { const p = M.planMove(parse(JSON.stringify(bare(panels, { workItems: tasks }))), 'w', { put: Object.fromEntries(order) }); return [p.rooms.map((r) => [r.key, r.agents.length, r.agents.map((a) => a.panelId).filter((x) => ['p0', 'q0', 'x', 'y'].includes(x)).sort()]).sort(), p.unmet] })
  const t = (id, panelId) => task(id, { panelId })
  const swap = on([...many('p', M24), ...many('q', M24)], [t('tp', 'p0'), t('tq', 'q0')], [['task:tp', 'place:/w/q'], ['task:tq', 'place:/w/p']])
  const last = on([...many('p', M24 - 1), chat('x', { cwd: '/w/a' }), chat('y', { cwd: '/w/b' })], [t('tx', 'x'), t('ty', 'y')], [['task:tx', 'place:/w/p'], ['task:ty', 'place:/w/p']])
  return eq([swap, last[0], last[0][0].map((r) => r[1]).sort()], [Array(2).fill([[['place:/w/p', M24, ['q0']], ['place:/w/q', M24, ['p0']]], []]), last[1], [1, M24]])
})
check('moving.change.10 a room keeps its key whatever else is left out, and one that is full takes nobody', () => {
  const layout = parse(JSON.stringify(bare(Array.from({ length: 50 }, (_, i) => chat(`c${i}`)))))
  const [one, two] = M.planMove(layout, 'w').rooms
  const p = M.planMove(layout, 'w', { without: [two.key, 'panel:c0'] })
  const full = M.planMove(layout, 'w', { put: { 'panel:c49': one.key, 'panel:c1': two.key } })
  return eq([p.fates.filter((f) => f.fate.why === M.STAYS.roomOut).map((f) => f.thing.id), fate(p, 'panel:c0').why, full.unmet.sort()], [two.agents.map((a) => a.panelId), M.STAYS.out, ['panel:c1', 'panel:c49']])
})
check('moving.change.6 a change to something that is gone is named, and does nothing', () => {
  const p = planned({ names: { 'place:/gone': 'x' }, without: ['task:gone'], put: { 'task:pay': 'by-group:gone', 'panel:gone': keyOf('shop') } })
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
  return eq([clean.ok && clean.value, refused.ok, refused.reason?.startsWith('Checkout rewrite has changed')], [[other], false, true])
})

check('moving.again.3 a room somebody used since is not undone, and one only looked over is', () => {
  const made = M.makeRooms(yp, [], { id: 'm1', at: T }).value
  const id = made.find((r) => r.name === 'Checkout rewrite').id
  const look = made.map((r) => (r.id === id ? R.reviewRoom(r) : r))
  const go = (rooms, e) => rooms.map((r) => { if (r.id !== id) return r; const x = R.recordHandover(r, 'pay', e, []); if (!x.ok) throw new Error(x.reason); return x.value })
  const given = go(look, { kind: 'assigned', agent: 'p:c-pay', at: T, by: 'you' })
  const noted = R.makeMove(look, { kind: 'remember', roomId: id, note: { id: 'n', text: 'Use the old key', by: 'you', at: T } }, { id: 'x1', at: T, by: 'you' })
  if (!noted.ok) return noted
  const states = { merged: go(given, { kind: 'accepted', by: 'outside', at: T, merged: { into: 'main', sha: 'abc', at: T } }), dropped: go(given, { kind: 'dropped', by: 'you', at: T, why: 'Not now' }), noted: noted.value, 'taken back': R.undoMove(look, `${id}-1`, { at: T, by: 'you' }).value }
  return eq([M.unmakeRooms(look, 'm1').ok, ...Object.values(states).map((r) => M.unmakeRooms(r, 'm1').ok)], [true, false, false, false, false])
})
check('moving.again.4 what older rooms hold: a loan, a seat with no screen, a task that left the plan, a name', () => {
  const room = (id, name) => R.newRoom({ id, name, goal: '', at: T }).value
  let rooms = [room('r1', 'Search'), room('r2', 'Other')], n = 0
  const go = (act) => { const x = R.makeMove(rooms, act, { id: `v${n += 1}`, at: T, by: 'you' }); if (!x.ok) throw new Error(x.reason); rooms = x.value }
  go({ kind: 'hire', roomId: 'r1', agentId: 'p:lent', panelId: 'lent' })
  go({ kind: 'lend', roomId: 'r1', agentId: 'p:lent', to: 'r2' })
  go({ kind: 'hire', roomId: 'r1', agentId: 't:ada' })
  go({ kind: 'plan', roomId: 'r1', work: [{ itemId: 'was' }] })
  for (const e of [{ kind: 'assigned', agent: 't:ada', at: T, by: 'you' }, { kind: 'dropped', by: 'you', at: T, why: 'No' }]) { const x = R.recordHandover(rooms[0], 'was', e, []); if (!x.ok) throw new Error(x.reason); rooms = [x.value, rooms[1]] }
  go({ kind: 'unplan', roomId: 'r1', itemId: 'was' })
  const raw = { ...bare([chat('lent'), chat('a', { teammateId: 'ada' }), chat('new')], { workItems: [task('was')], groups: [{ id: 'g', label: 'search', colour: 'blue', panelIds: ['new'] }] }), teammates: [mate('ada')] }
  const layout = parse(JSON.stringify(raw))
  layout.workspaces[0].rooms = rooms
  const bad = wrong(layout, layout.workspaces[0])
  const p = M.planMove(layout, 'w')
  return bad ?? eq([fate(p, 'panel:lent'), fate(p, 'panel:a').why, fate(p, 'teammate:ada').kind, fate(p, 'task:was').why, p.rooms.map((r) => r.name)],
    [{ kind: 'already', roomId: 'r1' }, M.STAYS.noSeat('ada', 'Search'), 'already', M.STAYS.worked('Search'), ['search (2)']])
})
check('moving.again.5 a move that was done is not done again, and never over a room that holds its work', () => {
  const made = M.makeRooms(yp, [], { id: 'm1', at: T }).value
  return eq([M.makeRooms(yp, made, { id: 'm1', at: T }).reason, M.makeRooms(yp, made, { id: 'm2', at: T }).ok, M.makeRooms(yp, [], { id: 'a b', at: T }).ok], ['That was already done', false, false])
})

/* ── Caps ─────────────────────────────────────────────────────────────────── */
function planOf(raw, changes) { const layout = parse(JSON.stringify(raw)); const bad = layout.workspaces.map((ws) => wrong(layout, ws, changes)).find((x) => x !== null); if (bad) throw new Error(bad); return M.planMove(layout, layout.workspaces[0].id, changes) }
check('moving.caps.1 more agents than a room seats make a second room, and a task keeps its own', () => {
  const p = planOf(bare(Array.from({ length: 60 }, (_, i) => chat(`c${i}`)), { workItems: Array.from({ length: 60 }, (_, i) => task(`t${i}`, { panelId: `c${i}`, createdAt: 100 - i })) }))
  return eq([p.rooms.map((r) => r.name), p.rooms.every((r) => r.tasks.every((t) => r.agents.some((a) => a.panelId === `c${t.itemId.slice(1)}`)))], [['app', 'app (2)', 'app (3)'], true])
})
check('moving.caps.5 a later task goes to the part its agent is in', () => {
  const p = planOf(bare(Array.from({ length: 30 }, (_, i) => chat(`c${i}`)), { workItems: [...Array.from({ length: 30 }, (_, i) => task(`t${i}`, { panelId: `c${i}`, createdAt: i })), task('late', { panelId: 'c0', createdAt: 99 })] }))
  return p.rooms.find((r) => r.tasks.some((t) => t.itemId === 'late')).agents.some((a) => a.panelId === 'c0')
})
check('moving.caps.6 a task that comes late seats its own agent beside it while there is a chair', () => {
  const n = 25
  const p = planOf(bare([...Array.from({ length: n }, (_, i) => chat(`c${i}`)), chat('x')], { workItems: [
    ...Array.from({ length: 23 }, (_, i) => task(`t${i}`, { panelId: `c${i}`, createdAt: i })), task('pair', { panelId: 'c23', createdAt: 50, plan: { steps: [{ id: 's', title: 'Half', owner: 'c24', dependsOn: [] }], createdAt: 1 } }),
    task('late', { panelId: 'c0', createdAt: 99, plan: { steps: [{ id: 's', title: 'Half', owner: 'x', dependsOn: [] }], createdAt: 1 } })] }))
  return p.rooms.find((r) => r.tasks.some((t) => t.itemId === 'late')).agents.some((a) => a.panelId === 'x') || p.rooms
})
check('moving.caps.2 past fifty rooms, the ones with work to do go first', () => {
  const p = planOf(bare(Array.from({ length: 70 }, (_, i) => chat(`c${i}`, { cwd: `/w/r${i}` })), { workItems: [task('last', { panelId: 'c69' })] }))
  return eq([p.rooms.length, fate(p, 'task:last').kind, p.fates.filter((f) => f.fate.why === M.STAYS.tooMany(50)).length], [50, 'room', 20])
})
check('moving.caps.4 the rooms that are there count towards the fifty, and a room can plan all the tasks a workspace holds', () => {
  const layout = parse(JSON.stringify(bare(Array.from({ length: 5 }, (_, i) => chat(`c${i}`, { cwd: `/w/r${i}` })))))
  layout.workspaces[0].rooms = Array.from({ length: 48 }, (_, i) => R.newRoom({ id: `r${i}`, name: `Old ${i}`, goal: '', at: T }).value)
  return eq([wrong(layout, layout.workspaces[0]), M.planMove(layout, 'w').rooms.length, M.WORK_ITEMS_MAX <= R.ROOM_PLAN_MAX], [null, 2, true])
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
check('moving.ties.3 who it belongs with when there is less to go on', () => {
  const inGroup = { groups: [{ id: 'g', label: 'Search', colour: 'blue', panelIds: ['talk'] }], workItems: [task('t', { panelId: 'talk' }), task('m', { teammateId: 'bo' }), task('n', { teammateId: 'cy' })] }
  const p = planOf({ ...bare([chat('talk', {}, { links: [{ to: 'linked' }] }), chat('linked', { cwd: '/w/x' }), chat('b', { cwd: '/w/y', teammateId: 'bo' })], inGroup), teammates: [mate('bo'), mate('cy', { places: ['/w/z'] })] })
  const runs = planOf(bare(['a', 'b', 'c'].map((id) => chat(id)), { runs: [['old', 1, ['a', 'b']], ['new', 2, ['b', 'c']]].map(([name, startedAt, panelIds]) => ({ id: name, name, panelIds, edges: [], startedAt, entries: [] })) }))
  const seat = planOf({ ...bare([chat('one', { teammateId: 'bo' }), chat('two', { teammateId: 'bo' })], { workItems: [task('t', { panelId: 'one', createdAt: 5 }), task('d', { panelId: 'two', state: 'done', merged: { into: 'main', sha: 'a', at: 1 } })] }), teammates: [mate('bo', { chats: ['one', 'two'] })] })
  return eq([p.rooms.map((r) => [r.name, r.tasks.map((t) => t.itemId), r.agents.map((a) => a.agentId)]), runs.rooms.map((r) => [r.name, r.agents.map((a) => a.panelId)]), seat.rooms[0].agents[0].panelId],
    [[['Search', ['t'], ['p:talk', 'p:linked']], ['Task m', ['m'], ['t:bo']], ['Task n', ['n'], ['t:cy']]], [['old', ['a']], ['new', ['b', 'c']]], 'one'])
})
check('moving.ties.5 where all their conversations are is a place, who ran beside a task goes with it, and a pin opens on its panel', () => {
  const chats = planOf({ ...bare([chat('a', { teammateId: 'bo' }), chat('b', { teammateId: 'bo' })], { workItems: [task('t', { teammateId: 'bo' }), task('u')] }), teammates: [mate('bo')] })
  const ran = planOf(bare([chat('talk'), chat('side', { cwd: '/w/x' })], { groups: [{ id: 'g', label: 'Search', colour: 'blue', panelIds: ['talk'] }], workItems: [task('t', { panelId: 'talk' })], runs: [{ id: 'r', name: 'R', panelIds: ['talk', 'side'], edges: [], startedAt: 1, entries: [] }] }))
  return eq([chats.rooms.map((r) => [r.name, r.why]), ran.rooms.map((r) => r.agents.map((a) => a.panelId)), fate(yp, 'pin:pin-1').open, fate(yp, 'link:c-pay>n-pay').open, fate(yp, 'prompt:pr-1').open],
    [[['Task t', M.TOGETHER.place('/w/app')], ['Task u', M.TOGETHER.loose]], [['talk', 'side']], { panelId: 'c-pay' }, { panelId: 'c-pay' }, { page: 'prompt' }])
})
check('moving.ties.6 a task with no folder of its own goes to the one its teammate is in, and then to the one of whoever worked on it', () => {
  const step = { plan: { steps: [{ id: 's', title: 'Half', owner: 'x', dependsOn: [] }], createdAt: 1 } }
  const at = (p, id) => p.rooms.find((r) => r.tasks.some((t) => t.itemId === id)).key
  const p = planOf({ ...bare([chat('a', { teammateId: 'bo' }), chat('x', { cwd: '/w/x' })], { workItems: [task('hers', { teammateId: 'bo', ...step }), task('none', step)] }), teammates: [mate('bo')] })
  return eq([at(p, 'hers'), at(p, 'none')], ['place:/w/app', 'place:/w/x'])
})
check('moving.ties.4 one open task outweighs two that ended, one agent is no run, and a folder it was given is one', () => {
  const done = { state: 'done', merged: { into: 'main', sha: 'a', at: 1 } }
  const groups = ['old', 'new'].map((id) => ({ id, label: id, colour: 'blue', panelIds: [`${id}-card`] }))
  const card = (id, itemId) => ({ ...term(id), kind: 'work', work: { itemId } })
  const votes = planOf({ ...bare([card('old-card', 'a'), card('new-card', 'c'), chat('bo', { teammateId: 'bo' })], { groups, workItems: [task('a', { ...done, teammateId: 'bo' }), task('c', { teammateId: 'bo' })] }), teammates: [mate('bo')] })
  const two = planOf({ ...bare([{ ...card('old-card', 'a') }, card('old-2', 'b'), card('new-card', 'c'), chat('bo', { teammateId: 'bo' })], { groups: [{ ...groups[0], panelIds: ['old-card', 'old-2'] }, groups[1]], workItems: [task('a', { ...done, teammateId: 'bo' }), task('b', { ...done, teammateId: 'bo' }), task('c', { teammateId: 'bo' })] }), teammates: [mate('bo')] })
  const home = planOf({ ...bare([chat('x', { cwd: '~', teammateId: 'cy' }), term('sh')], { runs: [{ id: 'r', name: 'Alone', panelIds: ['x', 'sh'], edges: [], startedAt: 1, entries: [] }] }), teammates: [mate('cy', { places: ['/w/z'] })] })
  return eq([votes, two].map((p) => p.rooms.find((r) => r.agents.length > 0).name).concat(home.rooms[0].name), ['new', 'new', 'z'])
})
check('moving.names.3 a key in a title is taken out before the title is cut', () => {
  const title = 'Rotate the deploy token that leaked in the CI log on Tuesday: ghp_0123456789abcdefghijklmnopqrstuvwxyz'
  const p = planOf(bare([], { workItems: [task('t', { title, brief: `${'Look at it. '.repeat(165)}${title}` })] }))
  const long = M.planMove(parse(JSON.stringify(bare([chat('a')]))), 'w', { names: { 'place:/w/app': title } })
  const jwt = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${'eyJzdWIiOiIxMjM0NTY3ODkw'.repeat(9)}.${'dozjgNryP4J3jVmN'.repeat(5)}`
  const notes = planOf(bare(['note', 'shape'].map((kind) => ({ ...term(kind), kind, [kind]: { form: kind === 'note' ? 'sticky' : 'process', text: jwt } }))))
  if (JSON.stringify(notes).includes('eyJ')) return notes.fates
  return [p.rooms[0], long.rooms[0]].every((r) => !JSON.stringify(r).includes('ghp_')) || [p.rooms, long.rooms]
})
check('moving.names.4 a repository in another, a lane cut from a lane, two homes, and a folder named like a part', () => {
  const layout = { ...bare([chat('outer', { cwd: '/w/app/docs' }), chat('inner', { cwd: '/w/app/lib/src' }), chat('deep', { cwd: '/l/two/src' }), chat('h', { cwd: '/Users/me' }), chat('s', { cwd: '/Users/Shared/kit' }), chat('t', { cwd: '~/x' }), chat('u', { cwd: '/Users/me/x' })]),
    worktrees: [['one', '/w/app', '/l/one'], ['two', '/l/one', '/l/two'], ['three', '/w/app/lib', '/l/three']].map(([id, root, path]) => ({ id, root, path, branch: id, createdAt: 1, panelId: 'gone' })) }
  const two = planOf(bare([chat('a', { cwd: '/Users/me/x' }), chat('b', { cwd: '/Users/you/x' }), chat('c', { cwd: '~/x' })]))
  const parts = parse(JSON.stringify(bare([...Array.from({ length: 30 }, (_, i) => chat(`c${i}`)), chat('odd', { cwd: '/w/app+2' }), chat('bar', { cwd: '2|place:/w/app' })])))
  return wrong(parts, parts.workspaces[0]) ?? eq([planOf(layout).rooms.map((r) => r.agents.map((a) => a.panelId)), two.rooms.length], [[['outer', 'deep'], ['inner'], ['h'], ['s'], ['t', 'u']], 3])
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
  const ids = Array.from({ length: int(seed % 10 === 0 ? 120 : 40) }, (_, i) => pick([`p${i}`, `p${int(12)}`, `odd#${int(3)}`, ' ', 'x'.repeat(250)]))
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
/** Some of an earlier move, used for a while: agents let go and lent, tasks taken out and dropped. */
function olderRooms(layout, ws, r) {
  const made = M.makeRooms(M.planMove(layout, ws.id), [], { id: 'm0', at: T })
  if (!made.ok) throw new Error(made.reason)
  let rooms = made.value.filter(() => r() < 0.6).map((x) => R.reviewRoom(x))
  const pick = (xs) => xs[Math.floor(r() * xs.length)]
  for (let i = 0; i < 12 && rooms.length > 0; i += 1) {
    const room = pick(rooms), seat = pick(room.team), work = pick(room.plan)
    if (work !== undefined && r() < 0.3) {
      let next = room
      for (const e of [{ kind: 'assigned', agent: seat?.agentId, at: T, by: 'you' }, { kind: 'dropped', by: 'you', at: T, why: 'No' }]) { const x = seat && R.recordHandover(next, work.itemId, e, []); if (x?.ok) next = x.value }
      rooms = rooms.map((x) => (x === room ? next : x))
    }
    const act = pick([seat && { kind: 'release', roomId: room.id, agentId: seat.agentId }, seat && { kind: 'lend', roomId: room.id, agentId: seat.agentId, to: pick(rooms).id }, work && { kind: 'unplan', roomId: room.id, itemId: work.itemId }].filter(Boolean))
    const x = act && R.makeMove(rooms, act, { id: `o${i}`, at: T, by: 'you' })
    if (x?.ok) rooms = x.value
  }
  return rooms.length === 0 ? undefined : R.saveRooms([], { rooms }).rooms
}
check('moving.any.1 1,500 layouts nobody would draw, with changes nobody would make, a third of them moved before', () => {
  for (let seed = 1; seed <= 1500; seed += 1) {
    const layout = parse(JSON.stringify(anyLayout(seed)))
    for (const ws of layout.workspaces) {
      // A merge with no branch or an impossible time is not proof of one, and `wrong` would call it proof.
      for (const i of ws.workItems ?? []) if (i.merged && (i.merged.into.trim() === '' || i.merged.at < 0)) delete i.merged
      const r = rnd(seed), pick = (xs) => xs[Math.floor(r() * xs.length)]
      if (seed % 3 === 0) ws.rooms = olderRooms(layout, ws, r)
      const plan = M.planMove(layout, ws.id)
      const keys = [...plan.rooms.map((x) => x.key), 'own:1', 'nowhere'], refs = plan.fates.map((f) => f.thing.ref)
      const changes = { without: [pick(keys), pick(refs) ?? 'x'], put: { [pick(refs) ?? 'x']: pick(keys), [pick(refs) ?? 'x']: pick(keys) }, names: { [pick(keys)]: pick(['', 'app', 'Same (2)', 'Mine']) } }
      for (const c of [undefined, changes]) { const bad = wrong(layout, ws, c); if (bad !== null) return { seed, changes: c, bad } }
      if (!same(M.planMove(layout, ws.id), plan)) return { seed, bad: 'two answers to one question' }
    }
  }
  return true
})
/* ── M1303. The person's own terminals ────────────────────────────────────── */
const ofYours = (p) => Object.fromEntries(p.rooms.map((r) => [r.name, r.yours.map((x) => x.panelId)]))
check('moving.yours.1 a terminal of yours goes with its frame, then with its folder, and never makes a room', () => {
  const p = planOf(bare([chat('a'), chat('b', { cwd: '/w/web' }), term('near'), term('sub', { cwd: '/w/web/src', command: '/bin/zsh' }), term('framed'), term('far', { cwd: '/w/else' }), term('home', { cwd: '~' })],
    { groups: [{ id: 'g', label: 'Payments', colour: 'blue', panelIds: ['b', 'framed'] }] }))
  return eq([ofYours(p), ['near', 'sub', 'framed', 'far', 'home'].map((id) => { const f = fate(p, `panel:${id}`); return f.as ?? f.why })],
    [{ app: ['near'], Payments: ['framed'] }, ['yours', M.KIND_STAYS.terminal, 'yours', M.KIND_STAYS.terminal, M.KIND_STAYS.terminal]])
})
check('moving.yours.2 it goes where you say, into a room of its own too, and past the most a room keeps it is named', () => {
  const base = bare([chat('a'), ...Array.from({ length: R.ROOM_YOURS_MAX + 1 }, (_, i) => term(`s${i}`)), term('far', { cwd: '/w/else' })])
  const own = planOf(base, { put: { 'panel:far': 'own:1', 'panel:s0': 'own:1' }, without: ['panel:s1'] })
  const full = planOf(base), last = `panel:s${R.ROOM_YOURS_MAX}`
  const key = full.rooms[0].key, over = planOf(base, { put: Object.fromEntries(Array.from({ length: R.ROOM_YOURS_MAX + 1 }, (_, i) => [`panel:s${i}`, key])) })
  const alone = planOf(base, { without: [key] })
  return eq([own.rooms.map((r) => [r.name, r.agents.length, r.yours.length]), own.unmet, fate(own, 'panel:s1').why, full.rooms[0].yours.length, fate(full, last).why, over.unmet, alone.rooms.length, fate(alone, 'panel:s0').why],
    [[['app', 1, R.ROOM_YOURS_MAX - 1], [own.rooms[1].name, 0, 2]], [], M.STAYS.out, R.ROOM_YOURS_MAX, M.STAYS.yoursFull(R.ROOM_YOURS_MAX), [last], 0, M.STAYS.roomOut])
})
check('moving.yours.4 one a room hired somebody in is where it is, and does not stop the move', () => {
  const base = bare([chat('a'), term('sh')])
  const room = R.newRoom({ id: 'old', name: 'Old', goal: 'x', at: 1 }).value
  base.workspaces[0].rooms = R.makeMove([room], { kind: 'hire', roomId: 'old', agentId: 'p:sh', panelId: 'sh' }, { id: 'h', at: 2, by: 'you' }).value
  const p = planOf(base), f = fate(p, 'panel:sh')
  return eq([f.kind, f.roomId, p.rooms.every((r) => r.yours.length === 0)], ['already', 'old', true])
})
check('moving.yours.3 it is in the room the move makes, a second move leaves it there, and undo lets go of it', () => {
  const layout = parse(JSON.stringify(bare([chat('a'), term('s')]))), ws = layout.workspaces[0]
  const made = M.makeRooms(M.planMove(layout, 'w'), [], { id: 'm', at: T }).value
  ws.rooms = made
  const again = M.planMove(layout, 'w'), undone = M.unmakeRooms(made, 'm')
  return eq([made[0].yours, made[0].team.map((x) => x.panelId), again.rooms.length, fate(again, 'panel:s').kind, undone.value], [['s'], ['a'], 0, 'already', []])
})
check('moving.cloud.1 what a cloud agent was sent is not fresh work, whatever its card says', () => eq([M.startedOf(task('t'), true).state, M.startedOf(task('t')).state, M.startedOf(task('t', { state: 'review' }), true).state], ['working', 'todo', 'review']))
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
