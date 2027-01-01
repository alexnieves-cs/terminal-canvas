import { staff } from '../agent-choice'
import { backendOf } from '../agent-backends'
import type { EngineFacts } from '../plan-use'
import { handoverOpen, handoverState, ROOM_LINE_MAX, type Room } from '../rooms'
import type { PersistedTeammate } from '../teammates'
import type { LeadMove } from './open'

/**
 * M1235. WHAT EACH ONE RUNS ON, chosen as somebody joins. `staff` is the
 * judgment: a second maker to check the first one's work, a lighter model
 * where all there is to do is small, and another program when the usual one is
 * not there.
 *
 * Only for those who join. Whoever is in the room already may be in the middle
 * of something, or on loan, and no move would say that they were changed.
 *
 * Nothing known about the programs is nothing chosen, and then they run on
 * what the app runs on anyway.
 */
export interface Engines { facts: readonly EngineFacts[]; /** `labs.agents`. */ optIn: boolean }

/** `known` are those who had a profile: only their engine is new. */
export interface Staffed { made: PersistedTeammate[]; known: PersistedTeammate[]; moves: LeadMove[] }

export function staffed(rooms: readonly Room[], roster: readonly PersistedTeammate[], joining: { teammates: readonly PersistedTeammate[]; moves: readonly LeadMove[] }, tasks: readonly { title: string; small?: true }[], on: Engines, at: number): Staffed {
  const hires = joining.moves.flatMap((m) => (m.act.kind === 'hire' ? [m.act] : [])), room = rooms.find((r) => r.id === hires[0]?.roomId)
  if (room === undefined) return { made: [...joining.teammates], known: [], moves: [...joining.moves] }
  const made = new Set(joining.teammates.map((t) => t.id)), all = [...roster.filter((t) => !made.has(t.id)), ...joining.teammates]
  const of = (agents: readonly string[]): PersistedTeammate[] => agents.flatMap((a) => all.find((t) => `t:${t.id}` === a) ?? [])
  const there = room.team.filter((s) => s.lentTo === undefined).map((s) => s.agentId)
  // They count, for who is of which maker, and stay on what they are on.
  const here = of(there).map((t): PersistedTeammate => (t.engine !== undefined ? t : { ...t, engine: { backend: backendOf({}), by: 'you', at: 0 } }))
  // What is open already is theirs to do as well, and nobody said that it is small.
  const open = room.plan.filter((w) => handoverOpen(handoverState(room.handovers.find((h) => h.itemId === w.itemId)))).map((w) => ({ title: w.itemId }))
  const hands = [...here, ...of(hires.map((h) => h.agentId).filter((a) => !there.includes(a)))]
  const chosen = new Map(staff({ hands, tasks: [...tasks, ...open], facts: on.facts, optIn: on.optIn, at }).map((t) => [t.id, t]))
  return {
    made: joining.teammates.map((t) => chosen.get(t.id) ?? t),
    known: [...chosen.values()].filter((t) => !made.has(t.id)),
    moves: joining.moves.map((m) => {
      const why = m.act.kind === 'hire' ? chosen.get(m.act.agentId.slice(2))?.engine?.why : undefined
      const both = `${m.why}. ${why}`
      // A move's reason is one line. Where there is no room for both, the agent's own page still has this one.
      return why === undefined || both.length > ROOM_LINE_MAX ? m : { ...m, why: both }
    })
  }
}
