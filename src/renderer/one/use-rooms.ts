import { useSyncExternalStore } from 'react'
import type { Room } from '@shared/rooms'
import type { RoomsClient } from '@renderer/rooms/rooms-client'

/** The workspace's rooms, kept current. Null is "not read yet", which is not "none". */
export function useRooms(client: RoomsClient): Room[] | null {
  return useSyncExternalStore(client.subscribe, client.get)
}
