import { closeRoom, importRoom, makeMove, newRoom, recordHandover, roomsProblem, type Room, type RoomAct, type RoomResult } from '../rooms'
import { isHeld } from './look-over'
import type { MovePlan, PlannedRoom } from './types'

/**
 * M1300. The rooms a plan becomes, made only through the room's own verbs.
 *
 * Nothing starts. A room from here arrives the way one from another person
 * does, with `reviewed: false`, and neither the runner, the lead nor a rule
 * does anything in it until the person has looked it over. What Git already has
 * is recorded as merged outside the app, so nobody is given it again.
 */

/** Every room of one move starts like this, which is how undoing it finds them and nothing else. */
export const roomIdOf = (moveId: string, n: number): string => `moved-${moveId}-${n}`
const isFrom = (moveId: string, room: Room): boolean => room.id.startsWith(`moved-${moveId}-`) && /^\d+$/.test(room.id.slice(`moved-${moveId}-`.length))

export interface MoveTicket { id: string; at: number }

/** `rooms` are the ones there already. All of it or none of it: half a move is work in two places. */
export function makeRooms(plan: MovePlan, rooms: readonly Room[], ticket: MoveTicket): RoomResult<Room[]> {
  if (!/^[\w-]{1,60}$/.test(ticket.id)) return { ok: false, reason: 'A move needs an id' }
  if (rooms.some((r) => isFrom(ticket.id, r))) return { ok: false, reason: 'That was already done' }
  const made: Room[] = []
  for (const [i, p] of plan.rooms.entries()) {
    const room = makeOne(p, roomIdOf(ticket.id, i + 1), ticket)
    if (!room.ok) return { ok: false, reason: `${p.name}: ${room.reason}` }
    made.push(room.value)
  }
  // Each was made alone, so what two of them may not share is asked once, here.
  const problem = roomsProblem([...rooms, ...made])
  return problem === null ? { ok: true, value: made } : { ok: false, reason: problem }
}

function makeOne(p: PlannedRoom, id: string, ticket: MoveTicket): RoomResult<Room> {
  const fresh = newRoom({ id, name: p.name, goal: p.goal, at: ticket.at })
  if (!fresh.ok) return fresh
  const arrived = importRoom(fresh.value, { id, at: ticket.at })
  if ('reason' in arrived) return { ok: false, reason: arrived.reason }
  let room = arrived.room
  const acts: RoomAct[] = [
    ...p.agents.map((a): RoomAct => ({ kind: 'hire', roomId: id, agentId: a.agentId, ...(a.panelId === undefined ? {} : { panelId: a.panelId }) })),
    ...(p.tasks.length === 0 ? [] : [{ kind: 'plan', roomId: id, work: p.tasks.map((t) => ({ itemId: t.itemId })) } satisfies RoomAct]),
    ...(p.yours.length === 0 ? [] : [{ kind: 'bring', roomId: id, panelIds: p.yours.map((y) => y.panelId) } satisfies RoomAct])
  ]
  for (const [n, act] of acts.entries()) {
    const next = makeMove([room], act, { id: `${id}-${n + 1}`, at: ticket.at, by: 'you', why: `Moved from the canvas. ${p.why}` })
    if (!next.ok) return next
    room = next.value[0] as Room
  }
  for (const t of p.tasks) {
    if (t.merged === undefined) continue
    const next = recordHandover(room, t.itemId, { kind: 'accepted', at: t.merged.at, by: 'outside', merged: { ...t.merged } }, [])
    if (!next.ok) return next
    room = next.value
  }
  return { ok: true, value: room }
}

/** As the move left it. Everything decided in a room is one of its moves, so: nothing planned, hired or remembered since, and nothing done in it. Having looked it over is no change, with the work that waits since then, and nor is having stopped it: neither leaves a record that undoing would lose. */
const untouched = (r: Room): boolean =>
  r.moves.every((m) => m.id.startsWith(`${r.id}-`) && m.undone === undefined) &&
  r.handovers.every((h) => h.events.every((e) => (e.kind === 'accepted' && e.by === 'outside') || (e.kind === 'blocked' && isHeld(e.why))))

/** The last move that can still be undone, and the rooms it made. */
export function lastMove(rooms: readonly Room[]): { moveId: string; at: number; rooms: Room[] } | null {
  const ids = [...new Set(rooms.flatMap((r) => /^moved-([\w-]+)-\d+$/.exec(r.id)?.[1] ?? []))]
  return ids.map((moveId) => { const mine = rooms.filter((r) => isFrom(moveId, r)); return { moveId, at: mine[0]?.createdAt ?? 0, rooms: mine } })
    .sort((a, b) => b.at - a.at).find((m) => unmakeRooms(rooms, m.moveId).ok) ?? null
}

/**
 * The rooms without the ones this move made. Closing a room only asks that no
 * work is under way, and here that is not enough: a room somebody has used since
 * holds a record that is nowhere else, so it is refused by name and nothing goes.
 */
export function unmakeRooms(rooms: readonly Room[], moveId: string): RoomResult<Room[]> {
  let left: Room[] = [...rooms]
  for (const r of rooms.filter((x) => isFrom(moveId, x))) {
    if (!untouched(r)) return { ok: false, reason: `${r.name} has changed since it was moved` }
    const next = closeRoom(left, r.id)
    if (!next.ok) return { ok: false, reason: `${r.name}: ${next.reason}` }
    left = next.value
  }
  return { ok: true, value: left }
}
