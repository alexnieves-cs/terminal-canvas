import { handoverState, recordHandover, reviewRoom, type Room, type RoomResult } from '../rooms'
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
  review: 'It was waiting for your review before it came into this room. Give it to somebody when it should go on'
}
const REASONS = Object.values(HELD)
export const isHeld = (why: string): boolean => REASONS.includes(why)

export interface Started { itemId: string; state: WorkItemState }

/** What would begin and what was begun already, of the work in this room that nobody has touched here. In the room's order. */
export function startsIn(room: Room, items: readonly Started[]): { fresh: string[]; begun: Started[] } {
  const open = room.plan.flatMap((w) => {
    const item = items.find((i) => i.itemId === w.itemId), s = handoverState(room.handovers.find((h) => h.itemId === w.itemId))
    return item === undefined || s.stage !== 'building' || s.blocked !== undefined ? [] : [{ itemId: item.itemId, state: item.state }]
  })
  return { fresh: open.filter((i) => HELD[i.state] === undefined).map((i) => i.itemId), begun: open.filter((i) => HELD[i.state] !== undefined) }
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
