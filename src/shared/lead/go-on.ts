import { handoverOpen, handoverState, recordHandover, standingEvents, whoCouldTake, workingHere, type AgentId, type Room, type RoomResult } from '../rooms'

/**
 * M1133. A piece that waits for the person, sent on its way by one press. The
 * rooms let only a person do it, so the lead's part is to say who would get it:
 * after three rounds somebody who has not built it when there is one, and after a
 * stop whoever had it, once. Undefined: it does not wait for this, nobody here is free
 * to, or the rooms would refuse it.
 */
export function whoGoesOn(room: Room, itemId: string): AgentId | undefined {
  const h = room.handovers.find((x) => x.itemId === itemId), s = handoverState(h)
  if (h === undefined || room.reviewed === false || !handoverOpen(s) || s.stage === 'deciding' || (!s.stuck && s.blocked === undefined)) return undefined
  const at = h.events.at(-1)?.at ?? 0
  // The rooms' own answer: a record that is full, or an agent with work elsewhere, would make a button that never works.
  const may = whoCouldTake(s, workingHere(room)).filter((agent) => recordHandover(room, itemId, { kind: 'assigned', at, agent, by: 'you' }, []).ok)
  if (s.stuck) return may.find((a) => !s.builders.includes(a)) ?? may[0]
  const had = lastGiven(room, itemId)
  // Once more is worth trying. An agent you gave it to yourself, and that stopped all the same, will say the same a third time.
  if (had?.by === 'you') return may.find((a) => a !== had.agent) ?? may[0]
  return may.find((a) => a === had?.agent) ?? may[0]
}

const lastGiven = (room: Room, itemId: string): { agent: AgentId; by: string } | undefined =>
  standingEvents(room.handovers.find((x) => x.itemId === itemId)?.events ?? []).flatMap((e) => (e.kind === 'assigned' ? [e] : [])).pop()
/** Whoever was given it last. */
export const whoHad = (room: Room, itemId: string): AgentId | undefined => lastGiven(room, itemId)?.agent

/** The person said go on. Refused when somebody else would get it now than the one the button named. */
export function goOn(rooms: readonly Room[], roomId: string, itemId: string, agent: AgentId, at: number): RoomResult<Room[]> {
  const room = rooms.find((r) => r.id === roomId)
  // Pressed twice: the second finds it done.
  if (room !== undefined && handoverState(room.handovers.find((x) => x.itemId === itemId)).agent === agent) return { ok: true, value: [...rooms] }
  if (room === undefined || whoGoesOn(room, itemId) !== agent) return { ok: false, reason: 'The room has moved on. Look again' }
  const next = recordHandover(room, itemId, { kind: 'assigned', at, agent, by: 'you' }, [])
  return next.ok ? { ok: true, value: rooms.map((r) => (r === room ? next.value : r)) } : next
}
