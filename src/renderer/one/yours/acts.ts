import { makeMove, ROOM_YOURS_MAX, undoMove, type Room, type RoomAct, type RoomResult } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { factsFor } from '../lead/desk-for'
import { isOwn, nameOf } from './which'

/** What came of it. `move` is what to take back. */
export type Did = { ok: true; move: string } | { ok: false; reason: string }

async function act(engine: OneEngine, plan: (rooms: readonly Room[], stamp: { at: number; by: 'you' }, id: string) => RoomResult<Room[]>): Promise<Did> {
  const id = crypto.randomUUID()
  const r = await engine.rooms.change((rooms) => plan(rooms, { at: Date.now(), by: 'you' }, id))
  return r.ok ? { ok: true, move: id } : { ok: false, reason: r.reason }
}

/** In from the canvas. The panel is not touched: what runs in it goes on. */
export const bring = (engine: OneEngine, roomId: string, panelIds: readonly string[]): Promise<Did> =>
  act(engine, (rooms, stamp, id) => {
    const room = rooms.find((r) => r.id === roomId), wanted: RoomAct = { kind: 'bring', roomId, panelIds: [...panelIds] }
    // One that was closed keeps its place in the list, and only a full room needs it back.
    const gone = (room?.yours ?? []).filter((x) => !engine.panelsRef.current.some((p) => p.rect.id === x))
    if ((room?.yours?.length ?? 0) + panelIds.length <= ROOM_YOURS_MAX || gone.length === 0) return makeMove(rooms, wanted, { ...stamp, id })
    const less = makeMove(rooms, { kind: 'take-out', roomId, panelIds: gone }, { ...stamp, id: `${id}-room` })
    return less.ok ? makeMove(less.value, wanted, { ...stamp, id }) : less
  })

/** Back to the canvas only. It goes on running. */
export const takeOut = (engine: OneEngine, roomId: string, panelId: string): Promise<Did> =>
  act(engine, (rooms, stamp, id) => makeMove(rooms, { kind: 'take-out', roomId, panelIds: [panelId] }, { ...stamp, id }))

export async function takeBack(engine: OneEngine, move: string): Promise<string | null> {
  const r = await engine.rooms.change((rooms) => undoMove(rooms, move, { at: Date.now(), by: 'you' }))
  return r.ok ? null : r.reason
}

/** The folder this room works in, and home when it has not said one. */
export const folderFor = (engine: OneEngine, room: Room): string => factsFor(engine, engine.teammates ?? []).folder(room) ?? '~'

const WAIT_MS = 5000
/** Names asked for whose terminal is not there yet: two rooms asking at once must not both take the first to come. */
const asked = new Set<string>()
/**
 * A new terminal on the canvas underneath, by the way every other one is made,
 * and then into the room. Main answers before the panel is there and without
 * its id, so it is known by being new and by the name it was given.
 */
export async function openNew(engine: OneEngine, room: Room): Promise<(Did & { ok: false }) | { ok: true; panelId: string }> {
  const before = new Set(engine.panelsRef.current.map((p) => p.rect.id))
  const names = new Set(engine.panelsRef.current.map(nameOf))
  let title = 'Terminal'
  for (let n = 2; names.has(title) || asked.has(title); n += 1) title = `Terminal ${n}`
  asked.add(title)
  try { return await take(engine, room, title, before) } finally { asked.delete(title) }
}

async function take(engine: OneEngine, room: Room, title: string, before: ReadonlySet<string>): ReturnType<typeof openNew> {
  const answer = await window.canvas.spawn.sheet({ presetId: 'shell', cwd: folderFor(engine, room), title })
  if (answer.kind === 'refused') return { ok: false, reason: answer.reason }
  for (const until = Date.now() + WAIT_MS; Date.now() < until;) {
    const made = engine.panelsRef.current.find((p) => !before.has(p.rect.id) && isOwn(p) && p.title === title)
    if (made !== undefined) {
      const came = await bring(engine, room.id, [made.rect.id])
      return came.ok ? { ok: true, panelId: made.rect.id } : { ok: false, reason: `${title} is open on the canvas, and could not come in here. ${came.reason}` }
    }
    await new Promise((r) => setTimeout(r, 30))
  }
  return { ok: false, reason: 'The terminal has not shown up yet. If it still does, it is on your canvas, and you can bring it in' }
}
