import type { JSX } from 'react'
import type { PartProps } from '../contract'
import { useRooms } from '../use-rooms'

/** M1001. A place for lane ZF to build in (docs/eight/lanes/ZF.md). */
export default function Floor({ engine, go }: PartProps): JSX.Element {
  const rooms = useRooms(engine.rooms)
  if (rooms === null) return <p>Reading the rooms…</p>
  if (rooms.length === 0) return <p>No rooms yet.</p>
  return <ul>{rooms.map((r) => <li key={r.id}><button type="button" onClick={() => go({ level: 'room', roomId: r.id })}>{r.name}</button></li>)}</ul>
}
