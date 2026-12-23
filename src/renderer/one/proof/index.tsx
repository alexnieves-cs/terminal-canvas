import type { JSX } from 'react'
import type { PartProps } from '../contract'

/** M1001. A place for lane ZP to build in (docs/eight/lanes/ZP.md). */
export default function ProofPart({ engine, place }: PartProps): JSX.Element | null {
  if (place.level !== 'proof') return null
  return <p>{engine.workItems.find((w) => w.id === place.itemId)?.title ?? 'This work is gone.'}</p>
}
