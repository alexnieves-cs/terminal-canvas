import { BACKENDS, BACKEND_IDS } from '../agent-backends'
import { FRESH_WORKSPACE_NAME, type LayoutSnapshot, type PersistedPanel, type Workspace } from '../layout-schema'
import { agentIdOf, isAgentId, isRoomId, newRoom, ROOM_NAME_MAX, ROOM_TEAM_MAX, ROOM_YOURS_MAX, ROOMS_MAX, type AgentId } from '../rooms'
import type { PersistedWorkItem } from '../work-items'
import { groupsOf, isOpen, keysOf, mergeOf, split, tiesOf, type Agent, type Draft, type Movable, type Ties } from './group'
import { cwdOf, placeNames, placesIn } from './places'
import { kindOf, refTo, thingsIn, type Sort, type Thing } from './things'
import type { Fate, MoveChanges, MovePlan, Opening, PlannedAgent, PlannedRoom } from './types'
import { KIND_STAYS, oneLine, SORT_STAYS, STAYS, TOGETHER } from './words'

/**
 * M1300. THE PLAN OF A MOVE: what a saved canvas would become as rooms, before
 * any of it happens. It reads, and changes nothing.
 *
 * Every thing in the layout gets exactly one fate. A thing this file has no
 * rule for STAYS, so the worst a gap here can do is leave something where it
 * already works.
 *
 * The rooms are worked out first, from the layout alone, and the person's
 * changes are made to those: so a room's key means the same room whatever else
 * they change.
 */

/** A room the person made themselves, while they looked the plan over. */
export const OWN = 'own:'

/** A backend whose program the person names has no fixed one to look for. */
const AGENT_BINARIES = new Set(BACKEND_IDS.map((id) => BACKENDS[id].binary).filter((b) => !b.includes(' ')))

function isAgentPanel(p: PersistedPanel): boolean {
  if (p.kind === 'chat') return p.chat.supervisor !== true
  if (p.kind !== undefined && p.kind !== 'terminal') return false
  return runsAgent(p)
}

/** Whether a terminal was started as an agent. Any other one is the person's own. */
export const runsAgent = (p: { agent?: unknown; command?: string }): boolean =>
  p.agent !== undefined || (p.command !== undefined && AGENT_BINARIES.has(p.command.split('/').pop() ?? ''))

const openingOf = (t: Thing): Opening =>
  t.sort === 'panel' ? { panelId: t.id } : t.sort === 'task' ? { itemId: t.id } : t.on !== undefined ? { panelId: t.on } : { page: t.sort }

/** The layout's things by sort and id. The first one wins: a ref is not that, because a file can hold one id twice. */
type Find = (sort: Sort, id: string) => Thing | undefined

/** Null when the layout has no such workspace. */
export function planMove(layout: LayoutSnapshot, workspaceId: string, changes: MoveChanges = {}): MovePlan | null {
  const ws = layout.workspaces.find((w) => w.id === workspaceId)
  if (ws === undefined) return null
  const things = thingsIn(layout, ws)
  const first = new Map<string, Thing>()
  for (const t of things) if (!first.has(refTo(t.sort, t.id))) first.set(refTo(t.sort, t.id), t)
  const find: Find = (sort, id) => first.get(refTo(sort, id))
  const fates = new Map<string, Fate>()
  const stay = (thing: Thing | undefined, why: string): void => { if (thing !== undefined) fates.set(thing.ref, { kind: 'stays', why, open: openingOf(thing) }) }

  const m = sortOut(layout, ws, things, stay, (thing, roomId) => { fates.set(thing.ref, { kind: 'already', roomId }) })
  const ties = new Map([...m.tasks].map(([id, item]) => [id, tiesOf(m, item)]))
  const keys = keysOf(m, ties)
  /* The rooms, newest work first, because that is how a layout keeps its tasks. In a room the oldest comes first: that is the order to do them in. */
  const drafts = [...new Set([...keys.task.values(), ...keys.agent.values()])].flatMap((key) =>
    split(key, [...keys.task].flatMap(([id, k]) => (k === key ? [id] : [])).sort((a, b) => taskOf(m, a).createdAt - taskOf(m, b).createdAt), [...keys.agent].flatMap(([id, k]) => (k === key ? [id] : [])), ties))

  const { met, seats, out } = change(m, drafts, ties, changes, find, stay)
  placeOwn(m, drafts, changes, { met, out }, find, stay)
  const leave = (d: Draft, why: string): void => {
    for (const id of d.tasks) stay(find('task', id), why)
    for (const id of d.yours) stay(find('panel', id), why)
    for (const id of d.agents) {
      const a = agentOf(m, id)
      if (a.mate !== undefined) stay(find('teammate', a.mate.id), why)
      for (const p of a.panels) stay(find('panel', p.id), why)
    }
  }
  const wanted = drafts.filter((d) => {
    if (d.tasks.length + d.agents.length + d.yours.length === 0) return false
    if (!out.has(d.key)) return true
    leave(d, STAYS.roomOut)
    return false
  })
  // Past the most a workspace holds, the rooms with work still to do go first.
  const weight = (d: Draft): number => d.tasks.filter((id) => isOpen(taskOf(m, id))).length * 1e6 + d.tasks.length * 1e3 + d.agents.length
  const over = new Set([...wanted].sort((a, b) => weight(b) - weight(a)).slice(Math.max(0, ROOMS_MAX - (ws.rooms ?? []).length)))
  for (const d of over) leave(d, STAYS.tooMany(ROOMS_MAX))
  const kept = wanted.filter((d) => !over.has(d))

  /* Theirs first: a name the app picks gives way to one they gave. */
  const given = new Map<string, string>()
  for (const [key, name] of Object.entries(changes.names ?? {})) {
    if (oneLine(name, ROOM_NAME_MAX) === '' || !kept.some((d) => d.key === key)) continue
    given.set(key, oneLine(name, ROOM_NAME_MAX))
    met.add(key)
  }
  const words = wordsOf(ws, m, kept, (id) => find('panel', id)?.name ?? '')
  const taken = new Set([...(ws.rooms ?? []).map((r) => r.name), ...given.values()].map((n) => n.toLowerCase()))
  const rooms = kept.map((d): PlannedRoom => {
    const only = d.tasks.length === 1 ? taskOf(m, d.tasks[0] as string) : undefined
    const wish = given.get(d.key) ?? unlike(words.name(d), taken)
    // Asked of the room itself, so what is shown is what it will say. It refuses only a name with nothing in it.
    const room = newRoom({ id: 'plan', name: wish, goal: only === undefined ? '' : only.brief ?? only.description ?? only.title, at: 0 })
    const name = room.ok ? room.value.name : wish
    taken.add(name.toLowerCase())
    for (const id of d.tasks) fates.set((find('task', id) as Thing).ref, { kind: 'room', room: d.key, as: 'task' })
    const agents = d.agents.map((id): PlannedAgent => {
      const a = agentOf(m, id)
      const seat = a.panels.find((p) => p.id === seats.get(id)) ?? seatOf(a, d, ties, m)
      const mate = a.mate === undefined ? undefined : find('teammate', a.mate.id)
      if (mate !== undefined) fates.set(mate.ref, { kind: 'room', room: d.key, as: 'agent' })
      for (const p of a.panels) {
        const thing = find('panel', p.id) as Thing
        if (p === seat) fates.set(thing.ref, { kind: 'room', room: d.key, as: 'agent' })
        else stay(thing, STAYS.seated(oneLine(a.name, 60), name))
      }
      return { agentId: id, ...(seat === undefined ? {} : { panelId: seat.id }), name: oneLine(a.name, 60) }
    })
    for (const id of d.yours) fates.set((find('panel', id) as Thing).ref, { kind: 'room', room: d.key, as: 'yours' })
    return {
      key: d.key, name, goal: room.ok ? room.value.goal : '', why: words.why(d), agents,
      yours: d.yours.map((panelId) => ({ panelId, name: (find('panel', panelId) as Thing).name })),
      tasks: d.tasks.map((itemId) => {
        const item = taskOf(m, itemId), merged = mergeOf(item)
        return { itemId, title: (find('task', itemId) as Thing).name, state: item.state, ...(merged === undefined ? {} : { merged }) }
      })
    }
  })

  /* A card is its task's: it goes where the task went. */
  things.filter((t) => t.sort === 'panel').forEach((thing, i) => {
    const p = ws.panels[i]
    if (p?.kind !== 'work' || fates.has(thing.ref)) return
    const fate = fates.get(find('task', p.work.itemId)?.ref ?? '')
    if (fate === undefined) stay(thing, STAYS.cardGone)
    else if (fate.kind === 'stays') stay(thing, STAYS.cardOf)
    else if (out.has(thing.ref)) { met.add(thing.ref); stay(thing, STAYS.out) }
    else fates.set(thing.ref, fate.kind === 'room' ? { ...fate, as: 'card' } : fate)
  })
  const mates = new Set([...(ws.workItems ?? []).map((i) => i.teammateId), ...ws.panels.map((p) => mateIn(layout, p)?.id)])
  const rest = (t: Thing): Fate => ({
    kind: 'stays', open: openingOf(t),
    why: t.sort === 'teammate' ? (mates.has(t.id) ? STAYS.notWith : STAYS.idle) : t.sort === 'panel' || t.sort === 'task' ? STAYS.unknown : SORT_STAYS[t.sort]
  })
  const said = things.map((thing) => ({ thing, fate: fates.get(thing.ref) ?? rest(thing) }))
  // Whatever was done on the way, what counts as done is where it ended.
  for (const { thing, fate } of said) {
    if (out.has(thing.ref) && fate.kind === 'stays') met.add(thing.ref)
    const to = changes.put?.[thing.ref]
    if (to !== undefined && !out.has(thing.ref) && (fate.kind !== 'room' || fate.room !== to)) met.delete(thing.ref)
  }
  const asked = [...out, ...Object.keys(changes.put ?? {}), ...Object.keys(changes.names ?? {})]
  return { workspaceId, rooms, fates: said, unmet: [...new Set(asked)].filter((x) => !met.has(x)) }
}

const taskOf = (m: Movable, id: string): PersistedWorkItem => m.tasks.get(id) as PersistedWorkItem
const agentOf = (m: Movable, id: AgentId): Agent => m.agents.get(id) as Agent

/** The window reads it the same way (`whose`): a chat says whose it is, and an older one is only on its teammate's list. */
function mateIn(layout: LayoutSnapshot, p: PersistedPanel): LayoutSnapshot['teammates'][number] | undefined {
  if (p.kind !== 'chat') return undefined
  const says = p.chat.teammateId
  return layout.teammates.find((t) => (says === undefined ? t.chats.includes(p.id) : t.id === says))
}

/** What each task, panel and teammate is, and which of them can go to a room at all. */
function sortOut(layout: LayoutSnapshot, ws: Workspace, things: readonly Thing[], stay: (t: Thing, why: string) => void, already: (t: Thing, roomId: string) => void): Movable {
  const rooms = ws.rooms ?? []
  // An inventory keeps the layout's own order, so the two are walked together: ids alone would mix up two things that share one.
  const of = <T>(sort: Sort, list: readonly T[]): [Thing, T][] => things.filter((t) => t.sort === sort).slice(0, list.length).map((t, i) => [t, list[i] as T])
  const tasks = new Map<string, PersistedWorkItem>()
  const agents = new Map<AgentId, Agent>()
  const agentOfPanel = new Map<string, AgentId>()
  const own = new Map<string, PersistedPanel>()

  const seen = new Set<string>()
  const again = (thing: Thing): boolean => { const twice = seen.has(refTo(thing.sort, thing.id)); seen.add(refTo(thing.sort, thing.id)); if (twice) stay(thing, STAYS.twice); return twice }
  for (const [thing, item] of of('task', ws.workItems ?? [])) {
    if (again(thing)) continue
    const planned = rooms.find((r) => r.plan.some((w) => w.itemId === item.id))
    const worked = rooms.find((r) => r.handovers.some((h) => h.itemId === item.id))
    if (planned !== undefined) already(thing, planned.id)
    else if (worked !== undefined) stay(thing, STAYS.worked(worked.name))
    else if (!isRoomId(item.id)) stay(thing, STAYS.badId)
    else if (item.state === 'done' && isOpen(item)) stay(thing, STAYS.done)
    else tasks.set(item.id, item)
  }

  // Where each agent belongs. On loan it sits in a second room, and that is not its own.
  const seats = rooms.flatMap((r) => r.team.filter((s) => s.from === undefined).map((s) => ({ ...s, room: r })))
  for (const [thing, p] of of('panel', ws.panels)) {
    if (again(thing)) continue
    const kind = kindOf(p)
    if (kind === 'work') continue
    if (kind === 'terminal' && !runsAgent(p as { command?: string })) {
      // In a team as well: a room may have hired somebody in a plain terminal.
      const keeps = rooms.find((r) => r.yours?.includes(p.id)) ?? rooms.find((r) => r.team.some((s) => s.panelId === p.id))
      if (keeps !== undefined) already(thing, keeps.id)
      else if (!isRoomId(p.id)) stay(thing, STAYS.badId)
      else own.set(p.id, p)
      continue
    }
    if (!isAgentPanel(p)) { stay(thing, kind === 'chat' ? STAYS.supervisor : KIND_STAYS[kind]); continue }
    const mate = mateIn(layout, p)
    const id = agentIdOf({ teammateId: (p.kind === 'chat' ? p.chat.teammateId : undefined) ?? mate?.id, panelId: p.id })
    if (id === undefined || !isAgentId(id) || !isRoomId(p.id)) { stay(thing, STAYS.badId); continue }
    const seat = seats.find((s) => s.panelId === p.id) ?? seats.find((s) => s.agentId === id)
    if (seat !== undefined) {
      const name = mate === undefined ? 'This agent' : oneLine(mate.name, 60)
      if (seat.panelId === p.id) already(thing, seat.room.id)
      else stay(thing, seat.panelId === undefined ? STAYS.noSeat(name, seat.room.name) : STAYS.seated(name, seat.room.name))
      continue
    }
    const agent = agents.get(id) ?? { id, ...(mate === undefined ? {} : { mate }), name: mate?.name ?? thing.name, panels: [] }
    agent.panels.push(p)
    agents.set(id, agent)
    agentOfPanel.set(p.id, id)
  }

  for (const [thing, mate] of of('teammate', layout.teammates)) {
    if (again(thing)) continue
    const id = agentIdOf({ teammateId: mate.id })
    if (id === undefined || !isAgentId(id)) { stay(thing, STAYS.badId); continue }
    const seat = seats.find((s) => s.agentId === id)
    if (seat !== undefined) already(thing, seat.room.id)
    // Somebody with a task and no conversation is hired too, with no screen yet.
    else if (!agents.has(id) && [...tasks.values()].some((t) => t.teammateId === mate.id)) agents.set(id, { id, mate, name: mate.name, panels: [] })
  }
  return { layout, ws, tasks, agents, agentOfPanel, own }
}

/**
 * What the person changed, made to the rooms. Whatever could not be done is not
 * in `met`, and nothing about it was half done.
 */
function change(m: Movable, drafts: Draft[], ties: ReadonlyMap<string, Ties>, changes: MoveChanges, find: Find, stay: (t: Thing | undefined, why: string) => void): { met: Set<string>; seats: Map<AgentId, string>; out: ReadonlySet<string> } {
  const met = new Set<string>()
  const out = new Set(changes.without ?? [])
  const refs = new Map<string, { task?: string; agent?: AgentId; panel?: string }>()
  for (const id of m.tasks.keys()) refs.set((find('task', id) as Thing).ref, { task: id })
  for (const a of m.agents.values()) {
    const mate = a.mate === undefined ? undefined : find('teammate', a.mate.id)
    if (mate !== undefined) refs.set(mate.ref, { agent: a.id })
    for (const p of a.panels) refs.set((find('panel', p.id) as Thing).ref, { agent: a.id, panel: p.id })
  }
  const withTask = (id: string): Draft | undefined => drafts.find((d) => d.tasks.includes(id))
  const withAgent = (id: AgentId): Draft | undefined => drafts.find((d) => d.agents.includes(id))
  const drop = (id: AgentId): void => { const d = withAgent(id); if (d !== undefined) d.agents = d.agents.filter((x) => x !== id) }

  for (const x of out) {
    if (drafts.some((d) => d.key === x)) { met.add(x); continue }
    const what = refs.get(x)
    if (what === undefined) continue
    met.add(x)
    refs.delete(x)
    if (what.task !== undefined) {
      const d = withTask(what.task) as Draft
      d.tasks = d.tasks.filter((id) => id !== what.task)
      stay(find('task', what.task), STAYS.out)
      continue
    }
    const a = agentOf(m, what.agent as AgentId)
    for (const p of a.panels) if (what.panel === undefined || what.panel === p.id) { stay(find('panel', p.id), STAYS.out); refs.delete((find('panel', p.id) as Thing).ref) }
    a.panels = what.panel === undefined ? [] : a.panels.filter((p) => p.id !== what.panel)
    if (what.panel === undefined) { stay(find('teammate', a.mate?.id ?? ''), STAYS.out); drop(a.id) }
  }
  // Nobody is hired for a conversation and a task that both stay.
  for (const a of m.agents.values()) {
    if (a.panels.length > 0 || drafts.some((d) => d.tasks.some((id) => a.mate !== undefined && taskOf(m, id).teammateId === a.mate.id))) continue
    drop(a.id)
    const mate = a.mate === undefined ? undefined : find('teammate', a.mate.id)
    if (mate !== undefined) refs.delete(mate.ref)
  }

  const put = Object.entries(changes.put ?? {})
  const seats = new Map<AgentId, string>()
  const real = (key: string): boolean => !out.has(key) && (key.startsWith(OWN) || drafts.some((d) => d.key === key))
  const placed = new Set(put.flatMap(([ref, key]) => (real(key) ? refs.get(ref)?.agent ?? [] : [])))
  const settled = new Set<AgentId>()
  const carried: string[] = []
  for (const [ref, key] of put) {
    const what = refs.get(ref)
    if (what === undefined || !real(key)) continue
    let to = drafts.find((d) => d.key === key)
    if (to === undefined) {
      to = { key, base: key, part: 1, tasks: [], agents: [], yours: [] }
      drafts.push(to)
    }
    if (what.task !== undefined) {
      const task = what.task
      const from = withTask(task) as Draft
      met.add(ref)
      if (from === to) continue
      from.tasks = from.tasks.filter((id) => id !== task)
      to.tasks.push(task)
      ;(to.added ??= new Set()).add(task)
      carried.push(task)
      continue
    }
    const id = what.agent as AgentId
    const from = withAgent(id) as Draft
    // One agent has one room and brings one conversation, so of two asks about it the first is done.
    if (settled.has(id) && (from !== to || (what.panel !== undefined && seats.has(id)))) continue
    if (from !== to) {
      if (to.agents.length >= ROOM_TEAM_MAX) continue
      drop(id)
      to.agents.push(id)
      ;(to.added ??= new Set()).add(id)
    }
    settled.add(id)
    if (what.panel !== undefined) seats.set(id, what.panel)
    met.add(ref)
  }
  // Whoever worked on what was put somewhere, and on nothing that is anywhere else, comes along, unless the person said
  // where they go. Asked once and last: task by task, it would hang on which of two was put first.
  const along = new Set(carried.flatMap((task) => ties.get(task)?.sure ?? []))
  let going = [...m.agents.keys()].flatMap((id) => {
    const theirs = drafts.filter((d) => d.tasks.some((t) => ties.get(t)?.sure.includes(id) === true))
    const from = withAgent(id), to = theirs[0]
    return !along.has(id) || theirs.length !== 1 || to === undefined || from === undefined || from === to || placed.has(id) ? [] : [{ id, from, to }]
  })
  // Everybody at once, so that whoever leaves a full room makes a place in it. Where it is still too many, the last to come stays where they were.
  const size = (d: Draft): number => d.agents.length + going.filter((g) => g.to === d).length - going.filter((g) => g.from === d).length
  for (;;) {
    const late = [...going].reverse().find((g) => size(g.to) > ROOM_TEAM_MAX)
    if (late === undefined) break
    going = going.filter((g) => g !== late)
  }
  for (const { id } of going) drop(id)
  for (const { id, to } of going) { to.agents.push(id); (to.added ??= new Set()).add(id) }
  for (const d of drafts) d.tasks.sort((a, b) => taskOf(m, a).createdAt - taskOf(m, b).createdAt)
  return { met, seats, out }
}

/**
 * M1303. Where the person's own terminals go: where they said, and otherwise
 * beside the work of their frame or their folder. A terminal never makes a room
 * by itself, because a shell that is open somewhere is not a piece of work.
 */
function placeOwn(m: Movable, drafts: Draft[], changes: MoveChanges, { met, out }: { met: Set<string>; out: ReadonlySet<string> }, find: Find, stay: (t: Thing | undefined, why: string) => void): void {
  const groups = groupsOf(m.ws), places = placesIn(m.layout, m.ws)
  const left = new Map([...m.own].map(([id, p]) => [(find('panel', id) as Thing).ref, p]))
  for (const ref of [...left.keys()]) if (out.has(ref)) { met.add(ref); stay(find('panel', left.get(ref)?.id ?? ''), STAYS.out); left.delete(ref) }
  for (const [ref, key] of Object.entries(changes.put ?? {})) {
    const p = left.get(ref)
    let to = drafts.find((d) => d.key === key)
    if (p === undefined || out.has(key) || (to === undefined && !key.startsWith(OWN)) || (to?.yours.length ?? 0) >= ROOM_YOURS_MAX) continue
    if (to === undefined) drafts.push(to = { key, base: key, part: 1, tasks: [], agents: [], yours: [] })
    to.yours.push(p.id)
    ;(to.added ??= new Set()).add(p.id)
    met.add(ref)
    left.delete(ref)
  }
  for (const p of left.values()) {
    const place = places.of(cwdOf(p))
    const to = [groups.get(p.id), place === undefined ? undefined : `place:${place}`]
      .flatMap((base) => drafts.find((d) => d.base === base && d.tasks.length + d.agents.length > 0) ?? [])[0]
    if (to === undefined) stay(find('panel', p.id), KIND_STAYS.terminal)
    else if (to.yours.length >= ROOM_YOURS_MAX) stay(find('panel', p.id), STAYS.yoursFull(ROOM_YOURS_MAX))
    else to.yours.push(p.id)
  }
}

/** The one conversation an agent brings: one that has work here, the newest of those, and otherwise its newest. */
function seatOf(a: Agent, d: Draft, ties: ReadonlyMap<string, Ties>, m: Movable): PersistedPanel | undefined {
  const mine = d.tasks.filter((id) => ties.get(id)?.sure.includes(a.id) === true).map((id) => taskOf(m, id))
  const worth = (p: PersistedPanel): number => Math.max(0, ...mine.filter((t) => t.panelId === p.id).map((t) => (isOpen(t) ? 2 : 1)))
  const age = (p: PersistedPanel): number => a.mate?.chats.indexOf(p.id) ?? -1
  return a.panels.map((p, i) => ({ p, i })).sort((x, y) => worth(y.p) - worth(x.p) || age(y.p) - age(x.p) || y.i - x.i)[0]?.p
}

/** A name nothing else here has. The number goes on after the cut, or a long name would lose it. */
function unlike(name: string, taken: ReadonlySet<string>): string {
  for (let n = 1; ; n += 1) {
    const end = n === 1 ? '' : ` (${n})`
    const mine = `${oneLine(name, ROOM_NAME_MAX - end.length)}${end}`
    if (!taken.has(mine.toLowerCase())) return mine
  }
}

function wordsOf(ws: Workspace, m: Movable, drafts: readonly Draft[], nameOf: (panelId: string) => string): { name: (d: Draft) => string; why: (d: Draft) => string } {
  const places = placeNames([...new Set(drafts.flatMap((d) => (d.base.startsWith('place:') ? [d.base.slice(6)] : [])))])
  const parts = (d: Draft): [string, string] => { const i = d.base.indexOf(':'); return i === -1 ? [d.base, ''] : [d.base.slice(0, i), d.base.slice(i + 1)] }
  const firstOf = (d: Draft): string => {
    const names = [...d.tasks.map((id) => taskOf(m, id).title), ...d.agents.map((id) => agentOf(m, id).name), ...d.yours.map((id) => nameOf(id))].filter((n) => n.trim() !== '')
    const more = d.tasks.length + d.agents.length + d.yours.length - 1
    return names[0] === undefined ? 'Work with no name' : more === 0 || d.tasks.length === 1 ? names[0] : `${oneLine(names[0], 60)} and ${more} more`
  }
  const alone = (d: Draft): boolean => d.tasks.length === 1 && d.part === 1 && !drafts.some((x) => x !== d && x.base === d.base)
  const label = (sort: string, id: string): string => (sort === 'by-group' ? ws.groups.find((g) => g.id === id)?.label : ws.runs.find((r) => r.id === id)?.name) ?? ''
  return {
    name: (d) => {
      const [sort, id] = parts(d)
      if (sort === 'by-group' || sort === 'by-run') return label(sort, id)
      // One piece of work is a better name than the folder it was done in.
      if (alone(d)) return firstOf(d)
      if (sort === 'place') return places.get(id) ?? id
      // A name somebody gave the workspace says more than the first thing in it, and the two the app gives say nothing.
      return sort === 'loose' && ws.name.trim() !== '' && !['Canvas', FRESH_WORKSPACE_NAME].includes(ws.name) ? ws.name : firstOf(d)
    },
    why: (d) => {
      const [sort, id] = parts(d)
      const base = sort === 'by-group' || sort === 'by-run' ? TOGETHER[sort === 'by-group' ? 'group' : 'run'](oneLine(label(sort, id), 60)) : sort === 'place' ? TOGETHER.place(oneLine(id, 100)) : sort === 'loose' ? TOGETHER.loose : TOGETHER.own
      if (d.added === undefined || base === TOGETHER.own) return base
      return d.added.size === d.tasks.length + d.agents.length + d.yours.length ? TOGETHER.own : `${base}. ${TOGETHER.added}`
    }
  }
}
