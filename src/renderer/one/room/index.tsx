import type { JSX } from 'react'
import type { PartProps } from '../contract'
import { useRooms } from '../use-rooms'

/** M1001. A place for lane ZH to build in (docs/eight/lanes/ZH.md). */
export default function RoomPart({ engine, place }: PartProps): JSX.Element | null {
  const rooms = useRooms(engine.rooms)
  if (place.level === 'floor') return null
  const room = rooms?.find((r) => r.id === place.roomId)
  return <p>{room === undefined ? 'This room is gone.' : room.goal}</p>
}
