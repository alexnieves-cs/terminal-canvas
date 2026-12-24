import { BACKENDS, BACKEND_IDS } from '../agent-backends'
import type { LayoutSnapshot, PersistedPanel, Workspace } from '../layout-schema'
import { agentIdOf, isAgentId, isRoomId, ROOM_GOAL_MAX, ROOM_NAME_MAX, ROOMS_MAX, type AgentId } from '../rooms'
import type { PersistedWorkItem } from '../work-items'
import { isOpen, keysOf, mergeOf, split, tiesOf, type Agent, type Draft, type Movable } from './group'
import { placeNames } from './places'
import { kindOf, refTo, thingsIn, type Thing } from './things'
import type { Fate, MoveChanges, MovePlan, Opening, PlannedAgent, PlannedRoom } from './types'
import { KIND_STAYS, SORT_STAYS, STAYS } from './words'

/**
 * M1300. THE PLAN OF A MOVE: what a saved canvas would become as rooms, before
 * any of it happens. It reads, and changes nothing.
 *
 * Every thing in the layout gets exactly one fate. A thing this file has no
 * rule for STAYS and says so, so the worst a gap here can do is leave something
 * where it already works.
 */

/** A room the person made themselves, while they looked the plan over. */
export const OWN = 'own:'

/** A backend whose program the person names has no fixed one to look for. */
const AGENT_BINARIES = new Set(BACKEND_IDS.map((id) => BACKENDS[id].binary).filter((b) => !b.includes(' ')))

function isAgentPanel(p: PersistedPanel): boolean {
  if (p.kind === 'chat') return p.chat.supervisor !== true
  if (p.kind !== undefined && p.kind !== 'terminal') return false
  return p.agent !== undefined || (p.command !== undefined && AGENT_BINARIES.has(p.command.split('/').pop() ?? ''))
}

const openingOf = (t: Thing): Opening =>
  t.sort === 'panel' ? { panelId: t.id } : t.sort === 'task' ? { itemId: t.id } : t.on !== undefined ? { panelId: t.on } : { page: t.sort }

/** Null when the layout has no such workspace. */
export function planMove(layout: LayoutSnapshot, workspaceId: string, changes: MoveChanges = {}): MovePlan | null {
  const ws = layout.workspaces.find((w) => w.id === workspaceId)
  if (ws === undefined) return null
  const things = thingsIn(layout, ws)
  const fates = new Map<string, Fate>()
  const met = new Set<string>()
  const stay = (thing: Thing, why: string): void => { fates.set(thing.ref, { kind: 'stays', why, open: openingOf(thing) }) }
  const out = new Set(changes.without ?? [])
  const left = (ref: string): boolean => { if (!out.has(ref)) return false; met.add(ref); return true }

  const found = sortOut(layout, ws, things, { stay, left, already: (thing, roomId) => { fates.set(thing.ref, { kind: 'already', roomId }) } })
  const { movable, thingOf } = found
  const ties = new Map([...movable.tasks].map(([id, item]) => [id, tiesOf(movable, item)]))

  /* What the person moved, once it is known which rooms there are to move things to. */
  const before = keysOf(movable, ties, { task: new Map(), agent: new Map() })
  const real = new Set([...before.task.values(), ...before.agent.values()])
  const put = { task: new Map<string, string>(), agent: new Map<AgentId, string>() }
  for (const [ref, to] of Object.entries(changes.put ?? {})) {
    const base = real.has(to) || to.startsWith(OWN) ? to : to.replace(/\+\d+$/, '')
    const task = [...movable.tasks.keys()].find((id) => thingOf.get(refTo('task', id))?.ref === ref)
    const agent = [...movable.agents.values()].find((a) => (a.mate !== undefined && thingOf.get(refTo('teammate', a.mate.id))?.ref === ref) || a.panels.some((p) => thingOf.get(refTo('panel', p.id))?.ref === ref))
    if (!(real.has(base) || base.startsWith(OWN)) || (task === undefined && agent === undefined)) continue
    met.add(ref)
    if (task !== undefined) put.task.set(task, base)
    if (agent !== undefined) put.agent.set(agent.id, base)
  }
  const keys = put.task.size + put.agent.size === 0 ? before : keysOf(movable, ties, put)

  /* The rooms, newest work first, because that is how a layout keeps its tasks. In a room the oldest comes first: that is the order to do them in. */
  const drafts = [...new Set([...keys.task.values(), ...keys.agent.values()])].flatMap((key) =>
    split(key, [...keys.task].flatMap(([id, k]) => (k === key ? [id] : [])).sort((a, b) => taskOf(movable, a).createdAt - taskOf(movable, b).createdAt), [...keys.agent].flatMap(([id, k]) => (k === key ? [id] : [])), ties))
  const leave = (d: Draft, why: string): void => {
    for (const id of d.tasks) stay(thingOf.get(refTo('task', id)) as Thing, why)
    for (const id of d.agents) {
      const a = movable.agents.get(id) as Agent
      const mate = a.mate === undefined ? undefined : thingOf.get(refTo('teammate', a.mate.id))
      if (mate !== undefined) stay(mate, why)
      for (const p of a.panels) stay(thingOf.get(refTo('panel', p.id)) as Thing, why)
    }
  }
  const wanted = drafts.filter((d) => { if (!left(d.key)) return true; leave(d, STAYS.roomOut); return false })
  // Past the most a workspace holds, the rooms with work still to do go first.
  const weight = (d: Draft): number => d.tasks.filter((id) => isOpen(taskOf(movable, id))).length * 1e6 + d.tasks.length * 1e3 + d.agents.length
  const over = new Set([...wanted].sort((a, b) => weight(b) - weight(a)).slice(Math.max(0, ROOMS_MAX - (ws.rooms ?? []).length)))
  for (const d of over) leave(d, STAYS.tooMany(ROOMS_MAX))

  const kept = wanted.filter((d) => !over.has(d))
  const words = wordsOf(layout, ws, movable, kept)
  const taken = new Set((ws.rooms ?? []).map((r) => r.name.toLowerCase()))
  const rooms = kept.map((d): PlannedRoom => {
    const own = changes.names?.[d.key]
    if (own !== undefined) met.add(d.key)
    const name = own !== undefined && own.trim() !== '' ? own.trim().slice(0, ROOM_NAME_MAX) : unlike(words.name(d), taken)
    taken.add(name.toLowerCase())
    for (const id of d.tasks) fates.set((thingOf.get(refTo('task', id)) as Thing).ref, { kind: 'room', room: d.key, as: 'task' })
    const agents = d.agents.map((id): PlannedAgent => {
      const a = movable.agents.get(id) as Agent
      const seat = seatOf(a, d, ties, movable)
      const mate = a.mate === undefined ? undefined : thingOf.get(refTo('teammate', a.mate.id))
      if (mate !== undefined) fates.set(mate.ref, { kind: 'room', room: d.key, as: 'agent' })
      for (const p of a.panels) {
        const thing = thingOf.get(refTo('panel', p.id)) as Thing
        if (p === seat) fates.set(thing.ref, { kind: 'room', room: d.key, as: 'agent' })
        else stay(thing, STAYS.seated(a.name, name))
      }
      return { agentId: id, ...(seat === undefined ? {} : { panelId: seat.id }), name: a.name }
    })
    const only = d.tasks.length === 1 ? taskOf(movable, d.tasks[0] as string) : undefined
    return {
      key: d.key, name, why: words.why(d), agents,
      goal: only === undefined ? '' : (only.brief ?? only.description ?? only.title).slice(0, ROOM_GOAL_MAX),
      tasks: d.tasks.map((itemId) => { const item = taskOf(movable, itemId), merged = mergeOf(item); return { itemId, title: item.title, ...(merged === undefined ? {} : { merged }) } })
    }
  })

  /* A card is its task's: it goes where the task went. */
  things.filter((t) => t.sort === 'panel').forEach((thing, i) => {
    const p = ws.panels[i]
    if (p?.kind !== 'work' || fates.has(thing.ref)) return
    const fate = fates.get(thingOf.get(refTo('task', p.work.itemId))?.ref ?? '')
    if (fate === undefined) stay(thing, STAYS.cardGone)
    else if (left(thing.ref)) stay(thing, STAYS.out)
    else if (fate.kind === 'stays') stay(thing, STAYS.cardOf)
    else fates.set(thing.ref, fate.kind === 'room' ? { ...fate, as: 'card' } : fate)
  })
  const rest = (t: Thing): Fate => ({ kind: 'stays', open: openingOf(t), why: t.sort === 'panel' || t.sort === 'task' || t.sort === 'teammate' ? STAYS.idle : SORT_STAYS[t.sort] })
  const asked = [...out, ...Object.keys(changes.put ?? {}), ...Object.keys(changes.names ?? {})]
  return { workspaceId, rooms, fates: things.map((thing) => ({ thing, fate: fates.get(thing.ref) ?? rest(thing) })), unmet: [...new Set(asked)].filter((x) => !met.has(x)) }
}

const taskOf = (m: Movable, id: string): PersistedWorkItem => m.tasks.get(id) as PersistedWorkItem

/** What each task, panel and teammate is, and which of them can go to a room at all. */
function sortOut(layout: LayoutSnapshot, ws: Workspace, things: readonly Thing[], say: { stay: (t: Thing, why: string) => void; left: (ref: string) => boolean; already: (t: Thing, roomId: string) => void }): { movable: Movable; thingOf: Map<string, Thing> } {
  const rooms = ws.rooms ?? []
  // An inventory keeps the layout's own order, so the two are walked together: ids alone would mix up two things that share one.
  const of = <T>(sort: Thing['sort'], list: readonly T[]): [Thing, T][] => things.filter((t) => t.sort === sort).slice(0, list.length).map((t, i) => [t, list[i] as T])
  const panelThings = things.filter((t) => t.sort === 'panel')
  // By sort and id, and the first one wins: a ref is not that, because one id can be held twice.
  const thingOf = new Map<string, Thing>()
  for (const t of things) if (!thingOf.has(refTo(t.sort, t.id))) thingOf.set(refTo(t.sort, t.id), t)
  const tasks = new Map<string, PersistedWorkItem>()
  const agents = new Map<AgentId, Agent>()
  const agentOfPanel = new Map<string, AgentId>()

  const seen = new Set<string>()
  for (const [thing, item] of of('task', ws.workItems ?? [])) {
    const twice = seen.has(item.id)
    seen.add(item.id)
    const room = rooms.find((r) => r.plan.some((w) => w.itemId === item.id) || r.handovers.some((h) => h.itemId === item.id))
    if (twice) say.stay(thing, STAYS.twice)
    else if (room !== undefined) say.already(thing, room.id)
    else if (!isRoomId(item.id)) say.stay(thing, STAYS.badId)
    else if (item.state === 'done' && isOpen(item)) say.stay(thing, STAYS.done)
    else if (say.left(thing.ref)) say.stay(thing, STAYS.out)
    else tasks.set(item.id, item)
  }

  const seats = rooms.flatMap((r) => r.team.filter((s) => s.from === undefined).map((s) => ({ ...s, room: r })))
  const panels = new Set<string>()
  ws.panels.forEach((p, i) => {
    const thing = panelThings[i] as Thing
    const kind = kindOf(p)
    if (panels.has(p.id)) { say.stay(thing, STAYS.twice); return }
    panels.add(p.id)
    if (kind === 'work') return
    if (!isAgentPanel(p)) { say.stay(thing, kind === 'chat' ? STAYS.supervisor : KIND_STAYS[kind]); return }
    const says = p.kind === 'chat' ? p.chat.teammateId : undefined
    // The window reads it the same way (`whose`): a chat says whose it is, and an older one is only on its teammate's list.
    const mate = p.kind !== 'chat' ? undefined : layout.teammates.find((t) => (says === undefined ? t.chats.includes(p.id) : t.id === says))
    const id = agentIdOf({ teammateId: says ?? mate?.id, panelId: p.id })
    if (id === undefined || !isAgentId(id) || !isRoomId(p.id)) { say.stay(thing, STAYS.badId); return }
    const seat = seats.find((s) => s.panelId === p.id) ?? seats.find((s) => s.agentId === id)
    if (seat !== undefined) {
      if (seat.panelId === undefined || seat.panelId === p.id) say.already(thing, seat.room.id)
      else say.stay(thing, STAYS.seated(mate?.name ?? 'This agent', seat.room.name))
      return
    }
    const mateOut = mate !== undefined && say.left(refTo('teammate', mate.id))
    if (say.left(thing.ref) || mateOut) { say.stay(thing, STAYS.out); return }
    const agent = agents.get(id) ?? { id, ...(mate === undefined ? {} : { mate }), name: mate?.name ?? thing.name, panels: [] }
    agent.panels.push(p)
    agents.set(id, agent)
    agentOfPanel.set(p.id, id)
  })

  const mates = new Set<string>()
  for (const [thing, mate] of of('teammate', layout.teammates)) {
    if (mates.has(mate.id)) { say.stay(thing, STAYS.twice); continue }
    mates.add(mate.id)
    const id = agentIdOf({ teammateId: mate.id })
    if (id === undefined || !isAgentId(id)) { say.stay(thing, STAYS.badId); continue }
    const seat = seats.find((s) => s.agentId === id)
    if (seat !== undefined) say.already(thing, seat.room.id)
    else if (say.left(thing.ref)) say.stay(thing, STAYS.out)
    // Somebody with a task and no conversation is hired too, with no screen yet.
    else if (!agents.has(id) && [...tasks.values()].some((t) => t.teammateId === mate.id)) agents.set(id, { id, mate, name: mate.name, panels: [] })
  }
  return { movable: { layout, ws, tasks, agents, agentOfPanel }, thingOf }
}

/** The one conversation an agent brings: one that has work here, the newest of those, and otherwise its newest. */
function seatOf(a: Agent, d: Draft, ties: ReadonlyMap<string, { sure: AgentId[] }>, m: Movable): PersistedPanel | undefined {
  const mine = d.tasks.filter((id) => ties.get(id)?.sure.includes(a.id) === true).map((id) => taskOf(m, id))
  const worth = (p: PersistedPanel): number => Math.max(0, ...mine.filter((t) => t.panelId === p.id).map((t) => (isOpen(t) ? 2 : 1)))
  const age = (p: PersistedPanel): number => a.mate?.chats.indexOf(p.id) ?? -1
  return [...a.panels].map((p, i) => ({ p, i })).sort((x, y) => worth(y.p) - worth(x.p) || age(y.p) - age(x.p) || y.i - x.i)[0]?.p
}

const cut = (name: string, max: number): string => { const one = name.replace(/\s+/g, ' ').trim(); return one.length <= max ? one : `${one.slice(0, max - 1).trimEnd()}…` }

/** A name nothing else here has. The number goes on after the cut, or a long name would lose it. */
function unlike(name: string, taken: ReadonlySet<string>): string {
  for (let n = 1; ; n += 1) {
    const end = n === 1 ? '' : ` (${n})`
    const mine = `${cut(name, ROOM_NAME_MAX - end.length)}${end}`
    if (!taken.has(mine.toLowerCase())) return mine
  }
}

function wordsOf(layout: LayoutSnapshot, ws: Workspace, m: Movable, drafts: readonly Draft[]): { name: (d: Draft) => string; why: (d: Draft) => string } {
  const places = placeNames([...new Set(drafts.flatMap((d) => (d.base.startsWith('place:') ? [d.base.slice(6)] : [])))])
  const parts = (d: Draft): [string, string] => { const i = d.base.indexOf(':'); return i === -1 ? [d.base, ''] : [d.base.slice(0, i), d.base.slice(i + 1)] }
  const firstOf = (d: Draft): string => {
    const names = [...d.tasks.map((id) => taskOf(m, id).title), ...d.agents.map((id) => (m.agents.get(id) as Agent).name)].filter((n) => n.trim() !== '')
    const more = d.tasks.length + d.agents.length - 1
    return names[0] === undefined ? 'Work with no name' : more === 0 || d.tasks.length === 1 ? names[0] : `${cut(names[0], 60)} and ${more} more`
  }
  const alone = (d: Draft): boolean => d.tasks.length === 1 && d.part === 1 && !drafts.some((x) => x !== d && x.base === d.base)
  return {
    name: (d) => {
      const [sort, id] = parts(d)
      if (sort === 'group') return ws.groups.find((g) => g.id === id)?.label ?? firstOf(d)
      if (sort === 'run') return ws.runs.find((r) => r.id === id)?.name ?? firstOf(d)
      // One piece of work is a better name than the folder it was done in.
      if (alone(d)) return firstOf(d)
      if (sort === 'place') return places.get(id) ?? id
      // A name somebody gave the workspace says more than the first thing in it, and the two the app gives say nothing.
      return sort === 'loose' && layout.workspaces.length > 1 && ws.name.trim() !== '' && !['Canvas', 'Workspace'].includes(ws.name) ? ws.name : firstOf(d)
    },
    why: (d) => {
      const [sort, id] = parts(d)
      switch (sort) {
        case 'group': return 'You had these in one group on the canvas'
        case 'run': return 'These ran together'
        case 'place': return `This work was done in ${id}`
        case 'own': return 'You put these together'
        default: return 'Nothing says where this work was done'
      }
    }
  }
}
