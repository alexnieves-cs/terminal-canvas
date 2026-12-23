import { parseRooms } from './parse'
import type { Room } from './types'

/**
 * M1031. What may be written over a workspace's rooms.
 *
 * One save is all or nothing, because a loan is one change in two rooms and
 * half of it would put an agent in two places. A room carries the `rev` it was
 * read with; if the stored one has moved on, nothing is written and the answer
 * is what is stored now, for the caller to do its change again on.
 *
 * The list that would be stored goes through `parseRooms`, the reader the next
 * launch uses. Anything that reader would drop or mend is refused here, by
 * name, while somebody is there to be told.
 */
export interface RoomsSave {
  /** Only the rooms that changed, or are new (`rev` 0). */
  rooms: Room[]
  removed?: { id: string; rev: number }[]
}

export type RoomsSaveResult =
  | { kind: 'saved'; rooms: Room[] }
  | { kind: 'stale'; rooms: Room[] }
  | { kind: 'refused'; reason: string }

export function saveRooms(stored: readonly Room[], save: RoomsSave): RoomsSaveResult {
  const removed = save?.removed ?? []
  if (!Array.isArray(save?.rooms) || !Array.isArray(removed)) return { kind: 'refused', reason: 'that is not a list of rooms' }
  const named = [...save.rooms, ...removed].map((r) => r?.id)
  if (new Set(named).size !== named.length) return { kind: 'refused', reason: 'that names a room twice' }
  const revOf = (id: string): number => stored.find((r) => r.id === id)?.rev ?? 0
  if (save.rooms.some((r) => revOf(r?.id) !== r?.rev) || removed.some((r) => revOf(r?.id) !== r?.rev)) return { kind: 'stale', rooms: structuredClone(stored as Room[]) }
  const gone = new Set(removed.map((r) => r.id))
  const next = stored.filter((r) => !gone.has(r.id)).map((r) => save.rooms.find((x) => x.id === r.id) ?? r)
  next.push(...save.rooms.filter((r) => !stored.some((x) => x.id === r.id)))
  const changed = new Set(save.rooms.map((r) => r.id))
  const warnings: string[] = []
  const rooms = parseRooms(JSON.parse(JSON.stringify(next.map((r) => (changed.has(r.id) ? { ...r, rev: r.rev + 1 } : r)))), warnings) ?? []
  return warnings.length > 0 ? { kind: 'refused', reason: warnings.join('; ') } : { kind: 'saved', rooms }
}
