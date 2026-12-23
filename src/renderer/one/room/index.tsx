import type { JSX } from 'react'
import type { PartProps } from '../contract'
import { LeadPlan } from '../lead/plan'
import { useRooms } from '../use-rooms'

/** M1001. A place for lane ZH to build in (docs/eight/lanes/ZH.md). */
export default function RoomPart({ engine, place }: PartProps): JSX.Element | null {
  const rooms = useRooms(engine.rooms)
  if (place.level === 'floor') return null
  const room = rooms?.find((r) => r.id === place.roomId)
  if (room === undefined) return <p>This room is gone.</p>
  return <><LeadPlan engine={engine} roomId={room.id} /><p>{room.goal}</p></>
}
