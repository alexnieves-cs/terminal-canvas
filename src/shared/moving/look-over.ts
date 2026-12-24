import { handoverOpen, handoverState, recordHandover, reviewRoom, roomPaused, waitingFor, workingHere, type AgentId, type Room, type RoomFacts, type RoomResult } from '../rooms'
import type { WorkItemState } from '../work-items'

/**
 * M1302. Looking a room over: the one step that lets anything in it start.
 *
 * A room builds a task from the beginning, and some of what was moved in was
 * being built already, by an agent that is still at it in its own conversation.
 * So that work waits for the person, with the reason written on it, unless they
 * said it may start.
 */
export const HELD: Partial<Record<WorkItemState, string>> = {
  working: 'It was being worked on before it came into this room. Give it to somebody when it should go on',
  review: 'It was waiting for your review before it came into this room. Give it to somebody when it should go on',
  // Finished on the canvas after the move: the plan of a move leaves such a task where it is, for the same reason.
  done: 'It was finished on the canvas and no merge was recorded. Give it to somebody only if it should be built again'
}
const REASONS = Object.values(HELD)
export const isHeld = (why: string): boolean => REASONS.includes(why)

export interface Started { itemId: string; state: WorkItemState }

/** What an agent would take up, and what was begun before it came here, which nobody in a room has touched. In the room's order. */
export function startsIn(room: Room, items: readonly Started[]): { fresh: string[]; begun: Started[] } {
  const open = room.plan.flatMap((w) => {
    const item = items.find((i) => i.itemId === w.itemId), s = handoverState(room.handovers.find((h) => h.itemId === w.itemId))
    if (item === undefined || !handoverOpen(s) || s.stage === 'deciding' || s.stuck || s.blocked !== undefined) return []
    // Under way in the room it came from: it goes on from there, whatever the board says.
    return [{ itemId: item.itemId, state: item.state, held: s.stage === 'building' && HELD[item.state] !== undefined }]
  })
  return { fresh: open.filter((i) => !i.held).map((i) => i.itemId), begun: open.filter((i) => i.held).map(({ itemId, state }) => ({ itemId, state })) }
}

/** `start`: the begun work they let begin again. `stop`: open it, and let nobody start until they press Go on. */
export function lookOver(room: Room, items: readonly Started[], choice: { start: ReadonlySet<string>; stop: boolean; at: number }): RoomResult<Room> {
  if (room.reviewed !== false) return { ok: true, value: room }
  let next = room
  for (const { itemId, state } of startsIn(room, items).begun) {
    if (choice.start.has(itemId)) continue
    const held = recordHandover(next, itemId, { kind: 'blocked', at: choice.at, why: HELD[state] as string }, [])
    if (!held.ok) return held
    next = held.value
  }
  next = reviewRoom(next)
  return { ok: true, value: choice.stop ? { ...next, stopped: choice.at } : next }
}

/** What comes of opening the room, worked out by the rules it will run by, so that the sentence the person reads is not a guess. */
export type Comes =
  | { kind: 'nothing' }
  | { kind: 'starts' }
  /** Nobody is in it, and the lead brings somebody in for work. */
  | { kind: 'hires' }
  /** Only conversations without a name: they are given no work, and the lead sees the room as staffed. */
  | { kind: 'nobody' }
  /** So much waits for the person that the room gives out nothing new. */
  | { kind: 'paused'; waiting: number }
  | { kind: 'stopped' }

export function comesOf(room: Room, items: readonly Started[], start: ReadonlySet<string>, facts: RoomFacts, takesWork: (agent: AgentId) => boolean): { work: string[]; comes: Comes } {
  const { fresh, begun } = startsIn(room, items), held = new Set(begun.flatMap((b) => (start.has(b.itemId) ? [] : [b.itemId])))
  const work = room.plan.flatMap((w) => (!held.has(w.itemId) && (fresh.includes(w.itemId) || begun.some((b) => b.itemId === w.itemId)) ? [w.itemId] : []))
  if (work.length === 0) return { work, comes: { kind: 'nothing' } }
  const opened = lookOver(room, items, { start, stop: false, at: 0 }), next = opened.ok ? opened.value : room
  if (next.stopped !== undefined) return { work, comes: { kind: 'stopped' } }
  const waiting = waitingFor(next, facts)
  if (roomPaused(waiting)) return { work, comes: { kind: 'paused', waiting: waiting.length } }
  const team = workingHere(next)
  return { work, comes: { kind: team.length === 0 ? 'hires' : team.some(takesWork) ? 'starts' : 'nobody' } }
}
