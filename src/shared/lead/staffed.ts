import { staff } from '../agent-choice'
import type { EngineFacts } from '../plan-use'
import { ROOM_LINE_MAX, type Room } from '../rooms'
import type { PersistedTeammate } from '../teammates'
import type { LeadMove } from './open'

/**
 * M1235. WHAT EACH ONE RUNS ON, chosen as somebody joins. `staff` is the
 * judgment: a second maker to check the first one's work, a lighter model
 * where all there is to do is small, and another program when the usual one is
 * not there. It leaves alone whoever anybody has chosen for.
 *
 * Nothing known about the programs is nothing chosen, and then they run on
 * what the app runs on anyway.
 */
export interface Engines { facts: readonly EngineFacts[]; /** `labs.agents`. */ optIn: boolean }

export function staffed(rooms: readonly Room[], roster: readonly PersistedTeammate[], joining: { teammates: readonly PersistedTeammate[]; moves: readonly LeadMove[] }, tasks: readonly { title: string; small?: true }[], on: Engines, at: number): { teammates: PersistedTeammate[]; moves: LeadMove[] } {
  const hires = joining.moves.flatMap((m) => (m.act.kind === 'hire' ? [m.act] : [])), room = rooms.find((r) => r.id === hires[0]?.roomId)
  const as = { teammates: [...joining.teammates], moves: [...joining.moves] }
  if (room === undefined) return as
  const all = [...roster.filter((t) => !joining.teammates.some((n) => n.id === t.id)), ...joining.teammates]
  // In the order they came: the last one is who a second maker goes to.
  const hands = [...new Set([...room.team.filter((s) => s.lentTo === undefined).map((s) => s.agentId), ...hires.map((h) => h.agentId)])].flatMap((a) => all.find((t) => `t:${t.id}` === a) ?? [])
  const chosen = new Map(staff({ hands, tasks, facts: on.facts, optIn: on.optIn, at }).map((t) => [t.id, t]))
  return {
    teammates: [...as.teammates.map((t) => chosen.get(t.id) ?? t), ...[...chosen.values()].filter((t) => !as.teammates.some((n) => n.id === t.id))],
    moves: as.moves.map((m) => {
      const why = m.act.kind === 'hire' ? chosen.get(m.act.agentId.slice(2))?.engine?.why : undefined
      const both = `${m.why}. ${why}`
      // A move's reason is one line. Where there is no room for both, the agent's own page still has this one.
      return why === undefined || both.length > ROOM_LINE_MAX ? m : { ...m, why: both }
    })
  }
}
