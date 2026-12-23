import type { Room, RoomResult, RoomsSave, RoomsSaveResult } from '@shared/rooms'

/**
 * M1031. The window's copy of one workspace's rooms, and the only way the
 * window changes them.
 *
 * A change is a FUNCTION from the rooms as they are to the rooms as they
 * should be (`makeMove`, `undoMove`, `recordHandover` in a wrapper), never a
 * finished list. Agents report while a person drags, so by the time a change
 * reaches the file the rooms may have moved on; then it is made again on what
 * is stored, and refused in its own words if it no longer makes sense.
 * Changes go one at a time, so two in a row cannot race each other.
 */
export interface RoomsDoor {
  list(workspaceId: string): Promise<Room[]>
  save(workspaceId: string, save: RoomsSave): Promise<RoomsSaveResult>
}

export interface RoomsClient {
  /** Null until the first `load` answers: not known is not "none". The same array until something changes. */
  get(): Room[] | null
  subscribe(fn: () => void): () => void
  load(): Promise<void>
  change(make: (rooms: Room[]) => RoomResult<Room[]>): Promise<RoomResult<Room[]>>
}

const TRIES = 3

export function createRoomsClient(door: RoomsDoor, workspaceId: string): RoomsClient {
  let rooms: Room[] | null = null
  let last: Promise<unknown> = Promise.resolve()
  const listeners = new Set<() => void>()
  const set = (next: Room[]): void => { rooms = next; for (const fn of [...listeners]) fn() }
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = last.then(job)
    last = mine.catch(() => undefined)
    return mine
  }

  async function change(make: (rooms: Room[]) => RoomResult<Room[]>): Promise<RoomResult<Room[]>> {
    for (let i = 0; i < TRIES; i += 1) {
      if (rooms === null) set(await door.list(workspaceId))
      const before = rooms as Room[]
      const made = make(before)
      if (!made.ok) return made
      const was = new Map(before.map((r) => [r.id, JSON.stringify(r)]))
      const changed = made.value.filter((r) => was.get(r.id) !== JSON.stringify(r))
      const removed = before.filter((r) => !made.value.some((x) => x.id === r.id)).map(({ id, rev }) => ({ id, rev }))
      if (changed.length === 0 && removed.length === 0) return { ok: true, value: before }
      const answer = await door.save(workspaceId, { rooms: changed, removed })
      if (answer.kind === 'refused') return { ok: false, reason: answer.reason }
      set(answer.rooms)
      if (answer.kind === 'saved') return { ok: true, value: answer.rooms }
    }
    return { ok: false, reason: 'The room keeps changing. Try again' }
  }

  return {
    get: () => rooms,
    subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    load: () => inTurn(async () => set(await door.list(workspaceId))),
    change: (make) => inTurn(() => change(make))
  }
}
