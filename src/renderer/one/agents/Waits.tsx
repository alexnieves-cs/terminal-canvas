import type { JSX } from 'react'
import type { Room } from '@shared/rooms'
import { useWaits } from './plan-waits'

/** M1253. In the room: what waits for a plan, why, and when it goes on by itself. Nothing when nothing does. */
export function Waits({ room, title }: { room: Room; title: (itemId: string) => string }): JSX.Element | null {
  const waits = useWaits(room)
  if (waits.length === 0) return null
  return <div className="room__pause" role="status">{waits.map((w) => <p key={w.itemId}>“{title(w.itemId)}” waits. {w.why}.</p>)}</div>
}
