import { handoverOpen, handoverState, orderProblem, recordHandover, reviewRoom, roomPaused, waitingFor, workingHere, type AgentId, type Room, type RoomFacts, type RoomResult } from '../rooms'
import { look, type LeadFacts } from '../lead/look'
import type { PersistedWorkItem, WorkItemState } from '../work-items'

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

export interface Started {
  itemId: string
  state: WorkItemState
  /** It landed, wherever it was made. The room writes that down by itself and builds nothing. */
  merged?: boolean
  /** A team plan of the current app is at it now. The room gives it to nobody until that ends, so it cannot be let start. */
  running?: boolean
}

/**
 * A task as the board has it, except that a team plan of the current app never
 * moves its card: the card says `todo` while the plan is at it, after it ended,
 * and after it was stopped if a step of it had begun. Nor does a cloud agent
 * (`inCloud`). All of those are work that had begun. A card the person put back
 * to "to do" is taken at its word.
 */
export function startedOf(i: Pick<PersistedWorkItem, 'id' | 'state' | 'plan' | 'merged'>, inCloud = false): Started {
  const run = i.plan?.run, running = run !== undefined && run.doneAt === undefined
  const begun = inCloud || i.plan?.steps.some((s) => s.owner !== undefined || s.startedAt !== undefined) === true
  const state = running ? 'working' : i.state !== 'todo' ? i.state : run !== undefined ? 'review' : begun ? 'working' : 'todo'
  return { itemId: i.id, state, merged: i.merged !== undefined, running }
}
/** What they let begin again, less what cannot. */
const lets = (start: ReadonlySet<string>, b: Started): boolean => b.running !== true && start.has(b.itemId)

/** What an agent would take up, and what was begun before it came here, which nobody in a room has touched. In the room's order. */
export function startsIn(room: Room, items: readonly Started[]): { fresh: string[]; begun: Started[] } {
  const open = room.plan.flatMap((w) => {
    const item = items.find((i) => i.itemId === w.itemId), s = handoverState(room.handovers.find((h) => h.itemId === w.itemId))
    if (item === undefined || item.merged === true || !handoverOpen(s) || s.stage === 'deciding' || s.stuck || s.blocked !== undefined) return []
    // Under way in the room it came from: it goes on from there, whatever the board says.
    return [{ itemId: item.itemId, state: item.state, running: item.running === true, held: s.stage === 'building' && HELD[item.state] !== undefined }]
  })
  return { fresh: open.filter((i) => !i.held).map((i) => i.itemId), begun: open.filter((i) => i.held).map(({ itemId, state, running }) => ({ itemId, state, ...(running ? { running } : {}) })) }
}

/** `start`: the begun work they let begin again. `stop`: open it, and let nobody start until they press Go on. */
export function lookOver(room: Room, items: readonly Started[], choice: { start: ReadonlySet<string>; stop: boolean; at: number }): RoomResult<Room> {
  if (room.reviewed !== false) return { ok: true, value: room }
  let next = room
  for (const b of startsIn(room, items).begun) {
    if (lets(choice.start, b)) continue
    const held = recordHandover(next, b.itemId, { kind: 'blocked', at: choice.at, why: HELD[b.state] as string }, [])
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
  /** Nobody in it is given work, and the lead brings somebody in. `empty`: nobody is in it at all, not even a conversation without a name. */
  | { kind: 'hires'; empty: boolean }
  /** Nobody in it is given work, and the lead cannot bring anybody. */
  | { kind: 'nobody'; empty: boolean }
  /** So much waits for the person that the room gives out nothing new. */
  | { kind: 'paused'; waiting: number }
  | { kind: 'stopped' }

export function comesOf(room: Room, items: readonly Started[], start: ReadonlySet<string>, facts: RoomFacts, takesWork: (agent: AgentId) => boolean, leadBrings: (opened: Room, work: readonly string[]) => boolean): { work: string[]; comes: Comes } {
  const { fresh, begun } = startsIn(room, items), held = new Set(begun.flatMap((b) => (lets(start, b) ? [] : [b.itemId])))
  const landed = (itemId: string): boolean => items.some((i) => i.itemId === itemId && i.merged === true)
  for (const { itemId } of room.plan) {
    const s = handoverState(room.handovers.find((h) => h.itemId === itemId))
    if (!landed(itemId) && (s.stuck || s.blocked !== undefined || s.stage === 'dropped')) held.add(itemId)
  }
  // What comes after a piece that waits for the person waits with it.
  for (let more = true; more;) {
    more = false
    for (const w of room.plan) if (!held.has(w.itemId) && w.after?.some((x) => held.has(x)) === true) { held.add(w.itemId); more = true }
  }
  const work = room.plan.flatMap((w) => (!held.has(w.itemId) && (fresh.includes(w.itemId) || begun.some((b) => b.itemId === w.itemId)) ? [w.itemId] : []))
  if (work.length === 0) return { work, comes: { kind: 'nothing' } }
  const opened = lookOver(room, items, { start, stop: false, at: 0 }), next = opened.ok ? opened.value : room
  if (next.stopped !== undefined) return { work, comes: { kind: 'stopped' } }
  const team = workingHere(next), empty = team.length === 0, staffed = team.some(takesWork)
  // What landed is out of the way of what comes after it: the room writes it down as accepted the first time it looks.
  if (!staffed && !leadBrings({ ...next, plan: next.plan.filter((w) => !landed(w.itemId)) }, work)) return { work, comes: { kind: 'nobody', empty } }
  const waiting = waitingFor(next, facts)
  if (roomPaused(waiting)) return { work, comes: { kind: 'paused', waiting: waiting.length } }
  return { work, comes: staffed ? { kind: 'starts' } : { kind: 'hires', empty } }
}

/** Asked of the lead itself. It names each piece that it can bring nobody for: most often it does not know the folder, which it tells from a room's own agents. */
export function leadBrings(rooms: readonly Room[], facts: LeadFacts): (opened: Room, work: readonly string[]) => boolean {
  return (opened, work) => {
    // As it is once the pause is over: in a pause it brings nobody and says nothing.
    const { asks } = look(rooms.map((r) => (r.id === opened.id ? opened : r)), { ...facts, waiting: (r) => (r.id === opened.id ? [] : facts.waiting(r)) })
    // It says nothing of a piece whose turn has not come, so that is no yes.
    return work.some((itemId) => orderProblem(opened, itemId) === null && !asks.some((a) => a.kind === 'hands' && a.roomId === opened.id && a.itemId === itemId))
  }
}
