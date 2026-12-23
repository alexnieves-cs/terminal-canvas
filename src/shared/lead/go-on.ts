import { busyWith, handoverOpen, handoverState, recordHandover, standingEvents, whoCouldTake, workingHere, type AgentId, type Room, type RoomResult } from '../rooms'

/**
 * M1133. A piece that waits for the person, sent on its way by one press. The
 * rooms let only a person do it, so the lead's part is to say who would get it:
 * after three rounds somebody who has not built it, and after a stop whoever
 * had it. Undefined: it does not wait for this, or nobody here is free to.
 */
export function whoGoesOn(room: Room, itemId: string): AgentId | undefined {
  const h = room.handovers.find((x) => x.itemId === itemId), s = handoverState(h)
  if (h === undefined || room.reviewed === false || !handoverOpen(s) || s.stage === 'deciding' || (!s.stuck && s.blocked === undefined)) return undefined
  const may = whoCouldTake(s, workingHere(room)).filter((a) => { const has = busyWith(room, a); return has === undefined || has === itemId })
  if (s.stuck) return may.find((a) => !s.builders.includes(a)) ?? may[0]
  const had = standingEvents(h.events).flatMap((e) => (e.kind === 'assigned' ? [e.agent] : [])).pop()
  return may.find((a) => a === had) ?? may[0]
}

/** The person said go on. Refused when somebody else would get it now than the one the button named. */
export function goOn(rooms: readonly Room[], roomId: string, itemId: string, agent: AgentId, at: number): RoomResult<Room[]> {
  const room = rooms.find((r) => r.id === roomId)
  if (room === undefined || whoGoesOn(room, itemId) !== agent) return { ok: false, reason: 'The room has moved on. Look again' }
  const next = recordHandover(room, itemId, { kind: 'assigned', at, agent, by: 'you' }, [])
  return next.ok ? { ok: true, value: rooms.map((r) => (r === room ? next.value : r)) } : next
}
