import { makeMove, undoMove, type RoomAct } from '@shared/rooms'
import type { OneEngine } from '../contract'

/** What you do to a room's memory. Each is one move in your name, so each can be taken back. */
export interface Done { problem: string | null; /** What to take back. */ move?: string }

export async function remember(engine: OneEngine, act: RoomAct): Promise<Done> {
  const id = crypto.randomUUID()
  const r = await engine.rooms.change((rooms) => makeMove(rooms, act, { id, at: Date.now(), by: 'you' }))
  return r.ok ? { problem: null, move: id } : { problem: r.reason }
}

export async function takeBack(engine: OneEngine, move: string): Promise<Done> {
  const r = await engine.rooms.change((rooms) => undoMove(rooms, move, { at: Date.now(), by: 'you' }))
  return { problem: r.ok ? null : r.reason }
}
