import type { JSX } from 'react'
import type { PartProps } from '../contract'
import type { Room } from '@shared/rooms'

/**
 * M1243. What you opened yourself and keep in this room (`room.yours`), after the agents' screens. The place and the
 * list are here; lane YO draws it (M1303). `shown` is false while nobody can see the room. A panel that was closed is
 * still in the list, so only draw those in `engine.panels`.
 */
export function YoursTiles(_props: Pick<PartProps, 'engine' | 'go' | 'shown'> & { room: Room }): JSX.Element | null {
  return null
}
