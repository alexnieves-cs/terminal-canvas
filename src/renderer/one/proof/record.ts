import type { RoomGrant, RuleConsiderResult } from '@shared/accept-rules'
import type { ReviewIdentity } from '@shared/review-identity'
import { handoverOpen, handoverState, recordHandover, type HandoverEvent, type HandoverMerge, type Room, type RoomResult } from '@shared/rooms'
import { sameReviewIdentity } from '@shared/review-identity'

/**
 * M1140. Writing what the person or the rule decided into the room's record.
 * Pure: `(rooms) => rooms`, for `RoomsClient.change`.
 *
 * A merge has happened by the time it gets here, so it is never left out of the
 * record. When the room will not take it as said, because the work moved on or
 * the rule was another one, it is written as merged by something else, which is
 * all that is then known.
 */
export type How =
  | { by: 'you'; change: ReviewIdentity }
  | { by: 'rule'; grant: RoomGrant }
  | { by: 'outside' }

export const roomOf = (rooms: readonly Room[] | null, itemId: string): Room | undefined => rooms?.find((r) => r.plan.some((p) => p.itemId === itemId))
export const stateIn = (room: Room, itemId: string): ReturnType<typeof handoverState> => handoverState(room.handovers.find((h) => h.itemId === itemId))

/** `waiting` only decides whether NEW work may be given out, and nothing here gives any. */
const add = (room: Room, itemId: string, e: HandoverEvent): RoomResult<Room> => recordHandover(room, itemId, e, [])
const put = (rooms: readonly Room[], room: Room): Room[] => rooms.map((r) => (r.id === room.id ? room : r))

/** Long enough for an agent to finish its sentence; and for a builder to bring its branch up to date, or a long check to end. */
const GIVE_UP_MS = 5 * 60_000
const GIVE_UP_SLOW_MS = 20 * 60_000

/** A reason nothing is taking care of. Not when it is yours: the room shows you that one already, and a block would outlive your setting it to Go ahead. */
export const stays = (answer: RuleConsiderResult, said: { since: number; behind: boolean }, now: number): boolean => answer.kind === 'waiting'
  && answer.yours !== true && now - said.since >= (said.behind || answer.running === true ? GIVE_UP_SLOW_MS : GIVE_UP_MS)

export function recordEvent(rooms: Room[], itemId: string, e: HandoverEvent): RoomResult<Room[]> {
  const room = roomOf(rooms, itemId)
  if (room === undefined) return { ok: false, reason: 'That is not in a room' }
  const r = add(room, itemId, e)
  return r.ok ? { ok: true, value: put(rooms, r.value) } : r
}

export function recordMerge(rooms: Room[], itemId: string, how: How, merged: HandoverMerge, at: number): RoomResult<Room[]> {
  const room = roomOf(rooms, itemId)
  if (room === undefined) return { ok: false, reason: 'That is not in a room' }
  const s = stateIn(room, itemId)
  if (s.stage === 'accepted') return { ok: true, value: rooms }
  const tries: HandoverEvent[][] = []
  if (how.by === 'rule') tries.push([{ kind: 'accepted', at, by: 'rule', rule: how.grant.rule, risk: how.grant.risk, change: how.grant.change, merged }])
  if (how.by === 'you') {
    const accept: HandoverEvent = { kind: 'accepted', at, by: 'you', change: how.change, merged }
    // You accepted what was on the screen. When that is not what was handed over, the record says it moved first, and nobody saw who did it.
    tries.push(s.change !== undefined && !sameReviewIdentity(s.change, how.change) ? [{ kind: 'changed', at, change: how.change }, accept] : [accept])
  }
  tries.push([{ kind: 'accepted', at, by: 'outside', merged }])
  let last: RoomResult<Room> = { ok: false, reason: 'It could not be written down' }
  for (const events of tries) {
    last = events.reduce<RoomResult<Room>>((r, e) => (r.ok ? add(r.value, itemId, e) : r), { ok: true, value: room })
    if (last.ok) return { ok: true, value: put(rooms, last.value) }
  }
  return last as { ok: false; reason: string }
}

/** Your Accept on the proof, of the change that was on it. */
export const recordYourAccept = (rooms: Room[], itemId: string, change: ReviewIdentity, r: { into: string; sha: string }, at: number): RoomResult<Room[]> =>
  recordMerge(rooms, itemId, { by: 'you', change }, { into: r.into, sha: r.sha, at }, at)

/** Merged tasks whose room does not know it yet: accepted on another page, by a pull request, or just before the app closed. */
export function unrecorded<T extends { id: string; merged?: HandoverMerge }>(rooms: readonly Room[] | null, items: readonly T[]): (T & { merged: HandoverMerge })[] {
  return items.filter((i): i is T & { merged: HandoverMerge } => {
    const room = i.merged === undefined ? undefined : roomOf(rooms, i.id)
    return room !== undefined && handoverOpen(stateIn(room, i.id))
  })
}

/** What a room's rule should be asked about now: at its last step, waiting on nobody. Not in a room you stopped: main would refuse, and that would be written down as a block. */
export function askable(rooms: readonly Room[] | null, items: readonly { id: string; merged?: unknown; state: string }[]): string[] {
  return (rooms ?? []).filter((r) => r.rule !== 'ask' && r.reviewed !== false && r.stopped === undefined).flatMap((r) => r.plan.map((p) => p.itemId).filter((id) => {
    const s = stateIn(r, id)
    const item = items.find((i) => i.id === id)
    return s.stage === 'deciding' && s.blocked === undefined && item !== undefined && item.merged === undefined && item.state !== 'done'
  }))
}
