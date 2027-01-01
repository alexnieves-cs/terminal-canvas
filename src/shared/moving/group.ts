import type { LayoutSnapshot, PersistedPanel, Workspace, WorktreeRecord } from '../layout-schema'
import { agentIdOf, isTime, ROOM_TEAM_MAX, type AgentId } from '../rooms'
import type { PersistedTeammate } from '../teammates'
import { insideDirectory } from '../work-scope'
import type { PersistedWorkItem } from '../work-items'
import { cwdOf, placesIn } from './places'
import type { PlannedTask } from './types'

/**
 * M1300. WHAT BELONGS TOGETHER, from facts somebody wrote down: a frame the
 * person drew and named, agents that ran together, the repository. Never from
 * where two panels happen to sit, or from words in a title.
 */

/** One agent, whichever panels it is in. */
export interface Agent { id: AgentId; mate?: PersistedTeammate; name: string; panels: PersistedPanel[] }

export interface Movable {
  layout: LayoutSnapshot
  ws: Workspace
  tasks: ReadonlyMap<string, PersistedWorkItem>
  agents: ReadonlyMap<AgentId, Agent>
  agentOfPanel: ReadonlyMap<string, AgentId>
  /** M1303. Terminals nobody started as an agent: the person's own. */
  own: ReadonlyMap<string, PersistedPanel>
}

/** Which agents worked on a task: `sure` by a record of the work itself, `near` by a link or a run beside it. */
export interface Ties { sure: AgentId[]; near: AgentId[] }

/** Merged in a form a room can keep. Anything less is not proof, and is not made into it. */
export function mergeOf(item: PersistedWorkItem): PlannedTask['merged'] {
  const m = item.merged
  return m !== undefined && isTime(m.at) && m.into.trim() !== '' && m.sha.trim() !== '' ? { into: m.into, sha: m.sha, at: m.at } : undefined
}
export const isOpen = (item: PersistedWorkItem): boolean => mergeOf(item) === undefined

const LOOSE = 'loose'

const laneOf = (m: Movable, item: PersistedWorkItem): WorktreeRecord | undefined =>
  item.worktreeId === undefined ? undefined : m.layout.worktrees.find((w) => w.id === item.worktreeId)
const cardsOf = (ws: Workspace, itemId: string): string[] =>
  ws.panels.flatMap((p) => (p.kind === 'work' && p.work.itemId === itemId ? [p.id] : []))

/** The facts `taskMembership` frames a task by, read for the agents among them. */
export function tiesOf(m: Movable, item: PersistedWorkItem): Ties {
  const { ws } = m
  const lane = laneOf(m, item)
  const core = new Set([...cardsOf(ws, item.id), ...(item.panelId === undefined ? [] : [item.panelId])])
  const mate = item.teammateId === undefined ? undefined : agentIdOf({ teammateId: item.teammateId })
  const inLane = lane === undefined ? [] : ws.panels.flatMap((p) => { const at = cwdOf(p); return at !== undefined && insideDirectory(lane.path, at) ? [p.id] : [] })
  const linked = ws.panels.flatMap((p) => (core.has(p.id) ? (p.links ?? []).map((l) => l.to) : (p.links ?? []).some((l) => core.has(l.to)) ? [p.id] : []))
  const anchors = [item.panelId, lane?.panelId]
  const ran = ws.runs.filter((r) => r.panelIds.some((id) => anchors.includes(id))).flatMap((r) => r.panelIds)
  const known = (ids: readonly (string | undefined)[]): AgentId[] => ids.flatMap((id) => (id === undefined ? [] : m.agentOfPanel.get(id) ?? []))
  const sure = [...new Set([
    ...known([item.panelId]), ...(mate !== undefined && m.agents.has(mate) ? [mate] : []),
    ...known([lane?.panelId, ...(item.plan?.steps.map((s) => s.owner) ?? []), ...inLane])
  ])]
  return { sure, near: [...new Set(known([...linked, ...ran]))].filter((id) => !sure.includes(id)) }
}

/** Each panel's named frame, as the key of the room it would be. */
export function groupsOf(ws: Workspace): Map<string, string> {
  const of = new Map<string, string>()
  for (const g of ws.groups) if (g.label.trim() !== '') for (const id of g.panelIds) if (!of.has(id)) of.set(id, `by-group:${g.id}`)
  return of
}

export interface Keys { task: Map<string, string>; agent: Map<AgentId, string> }

/** Which room each task and each agent goes to, before anybody changes it. */
export function keysOf(m: Movable, ties: ReadonlyMap<string, Ties>): Keys {
  const { ws, layout } = m
  const places = placesIn(layout, ws)
  const at = (path: string | undefined): string | undefined => { const p = places.of(path); return p === undefined ? undefined : `place:${p}` }
  const only = (paths: readonly (string | undefined)[]): string | undefined => {
    const own = [...new Set(paths.flatMap((p) => at(p) ?? []))]
    return own.length === 1 ? own[0] : undefined
  }
  /** The one repository somebody works in: the one they were given, or the one all their conversations are in. */
  const homeOf = (mate: PersistedTeammate | undefined): string | undefined =>
    mate === undefined ? undefined : only(mate.places) ?? only((m.agents.get(`t:${mate.id}`)?.panels ?? []).map(cwdOf))
  const panels = new Map(ws.panels.map((p) => [p.id, p]))
  const groupOf = groupsOf(ws)
  const runOf = new Map<string, string>()
  for (const r of [...ws.runs].sort((a, b) => b.startedAt - a.startedAt)) {
    // One agent on its own did not run together with anybody.
    const here = [...new Set(r.panelIds)].filter((id) => m.agentOfPanel.has(id))
    if (here.length > 1 && r.name.trim() !== '') for (const id of here) if (!runOf.has(id)) runOf.set(id, `by-run:${r.id}`)
  }
  const first = (map: ReadonlyMap<string, string>, ids: readonly string[]): string | undefined => ids.map((id) => map.get(id)).find((k) => k !== undefined)

  const task = new Map<string, string>()
  for (const item of m.tasks.values()) {
    const lane = laneOf(m, item)
    // Its own conversation and card. Whoever had it may have others, about other things.
    const own = [item.panelId, ...cardsOf(ws, item.id), lane?.panelId].filter((x): x is string => x !== undefined)
    const talk = item.panelId === undefined ? undefined : panels.get(item.panelId)
    const repository = item.source === 'github' ? /^([\w.-]+\/[\w.-]+)#/.exec(item.key ?? '')?.[1] : undefined
    const named = repository === undefined ? undefined : places.named(repository)
    task.set(item.id, first(groupOf, own) ?? first(runOf, own) ?? at(lane?.root) ?? at(talk === undefined ? undefined : cwdOf(talk))
      ?? (named === undefined ? undefined : `place:${named}`) ?? homeOf(layout.teammates.find((t) => t.id === item.teammateId))
      ?? only((ties.get(item.id)?.sure ?? []).flatMap((id) => m.agents.get(id)?.panels ?? []).map(cwdOf)) ?? LOOSE)
  }

  /** The room with most of an agent's work in it. Work that is not finished outweighs any amount that is. */
  const votes = (id: AgentId, by: keyof Ties): string | undefined => {
    const count = new Map<string, number>()
    for (const [itemId, key] of task) {
      if (ties.get(itemId)?.[by].includes(id) === true) count.set(key, (count.get(key) ?? 0) + (isOpen(m.tasks.get(itemId) as PersistedWorkItem) ? 1000 : 1))
    }
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
  }
  const agent = new Map<AgentId, string>()
  for (const a of m.agents.values()) {
    const ids = a.panels.map((p) => p.id)
    agent.set(a.id, votes(a.id, 'sure') ?? first(groupOf, ids) ?? votes(a.id, 'near') ?? first(runOf, ids)
      ?? a.panels.map((p) => at(cwdOf(p))).find((k) => k !== undefined) ?? homeOf(a.mate) ?? LOOSE)
  }
  return { task, agent }
}

/** A room as it is being put together. `added`: what the person put in it. */
export interface Draft { key: string; base: string; part: number; tasks: string[]; agents: AgentId[]; yours: string[]; added?: Set<string> }

/**
 * A room seats so many agents. Past that there is a second one, and a task keeps
 * its agents beside it. The part goes in FRONT of the key: a folder can be
 * called anything, so nothing put after one could tell the two apart.
 */
export function split(base: string, tasks: readonly string[], agents: readonly AgentId[], ties: ReadonlyMap<string, Ties>): Draft[] {
  const drafts: Draft[] = []
  const open = (): Draft => { const part = drafts.length + 1; const d: Draft = { key: part === 1 ? base : `${part}|${base}`, base, part, tasks: [], agents: [], yours: [] }; drafts.push(d); return d }
  const free = new Set(agents)
  const where = new Map<AgentId, Draft>()
  let now = open()
  const seat = (id: AgentId, by: Draft): void => {
    if (by.agents.length >= ROOM_TEAM_MAX) by = now.agents.length >= ROOM_TEAM_MAX ? (now = open()) : now
    by.agents.push(id); where.set(id, by); free.delete(id)
  }
  for (const itemId of tasks) {
    const tie = ties.get(itemId)
    const known = [...(tie?.sure ?? []), ...(tie?.near ?? [])]
    const crew = known.filter((id) => free.has(id))
    const there = known.map((id) => where.get(id)).find((d) => d !== undefined)
    if (there === undefined && now.agents.length > 0 && now.agents.length + crew.length > ROOM_TEAM_MAX) now = open()
    const mine = there ?? now
    mine.tasks.push(itemId)
    for (const id of crew) seat(id, mine)
  }
  for (const id of [...free]) seat(id, now)
  return drafts
}
