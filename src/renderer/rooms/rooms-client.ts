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
 *
 * `roomsClient` gives everybody in the window the same copy of a workspace's
 * rooms: two copies would not hear about each other's changes.
 */
export interface RoomsDoor {
  list(workspaceId: string): Promise<Room[]>
  save(workspaceId: string, save: RoomsSave): Promise<RoomsSaveResult>
}

export interface RoomsClient {
  /** Null until the first `load` answers: not known is not "none". The same array until something changes. */
  get(): Room[] | null
  subscribe(fn: () => void): () => void
  /** Rejects when the rooms cannot be read; what was held is kept. */
  load(): Promise<void>
  /** Never rejects for the door's sake: a door that fails is a reason like any other. */
  change(make: (rooms: Room[]) => RoomResult<Room[]>): Promise<RoomResult<Room[]>>
}

const TRIES = 3

export function createRoomsClient(door: RoomsDoor, workspaceId: string): RoomsClient {
  let rooms: Room[] | null = null
  let last: Promise<unknown> = Promise.resolve()
  const listeners = new Set<() => void>()
  /** The door failed during a save, so nobody knows whether it was kept: read again before the next one. */
  let unsure = false
  const set = (next: Room[]): void => {
    rooms = next
    unsure = false
    // The rooms are stored by now: a listener that throws must not make that look like a failure.
    for (const fn of [...listeners]) try { fn() } catch (e) { console.error('a rooms listener failed', e) }
  }
  /** The browser preview answers every door with a refusal, so an answer is looked at before it is held. */
  const read = async (): Promise<void> => {
    const now: unknown = await door.list(workspaceId)
    if (!Array.isArray(now)) throw new Error('there is nothing to read them from')
    set(now as Room[])
  }
  const failed = (what: string, e: unknown): RoomResult<Room[]> => ({ ok: false, reason: `The rooms could not be ${what}: ${e instanceof Error ? e.message : String(e)}` })
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const mine = last.then(job)
    last = mine.catch(() => undefined)
    return mine
  }

  async function change(make: (rooms: Room[]) => RoomResult<Room[]>): Promise<RoomResult<Room[]>> {
    for (let i = 0; i < TRIES; i += 1) {
      if (rooms === null || unsure) try { await read() } catch (e) { return failed('read', e) }
      const before = rooms as Room[]
      const made = make(before)
      if (!made.ok) return made
      const was = new Map(before.map((r) => [r.id, JSON.stringify(r)]))
      const changed = made.value.filter((r) => was.get(r.id) !== JSON.stringify(r))
      const removed = before.filter((r) => !made.value.some((x) => x.id === r.id)).map(({ id, rev }) => ({ id, rev }))
      if (changed.length === 0 && removed.length === 0) return { ok: true, value: before }
      let answer: RoomsSaveResult
      try { answer = await door.save(workspaceId, { rooms: changed, removed }) } catch (e) { unsure = true; return failed('saved', e) }
      if (answer.kind !== 'saved' && answer.kind !== 'stale') return { ok: false, reason: answer.reason }
      set(answer.rooms)
      if (answer.kind === 'saved') return { ok: true, value: answer.rooms }
    }
    return { ok: false, reason: 'The room keeps changing. Try again' }
  }

  return {
    get: () => rooms,
    subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    load: () => inTurn(read),
    change: (make) => inTurn(() => change(make))
  }
}

const clients = new WeakMap<RoomsDoor, Map<string, RoomsClient>>()

/** The one client for this workspace in this window. */
export function roomsClient(door: RoomsDoor, workspaceId: string): RoomsClient {
  const byId = clients.get(door) ?? new Map<string, RoomsClient>()
  clients.set(door, byId)
  const client = byId.get(workspaceId) ?? createRoomsClient(door, workspaceId)
  byId.set(workspaceId, client)
  return client
}
