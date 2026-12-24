import type { AgentId, Room } from '@shared/rooms'
import type { OneEngine, Place } from '../contract'

/** What every piece of the room is given. */
export interface InRoom {
  engine: OneEngine
  room: Room
  name: (agent: AgentId) => string
  title: (itemId: string) => string
  /** Waits for it, and says why when it was refused. True when it was done. */
  act: (did: Promise<string | null>) => Promise<boolean>
  busy: boolean
  go: (place: Place) => void
}
