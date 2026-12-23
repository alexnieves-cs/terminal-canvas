import type { JSX } from 'react'
import type { Place } from '../contract'

/**
 * M1102. Where you are, and a way to every other level without a wheel. It is also
 * the window's drag handle, and leaves the traffic lights their room.
 */
export function LevelBar({ place, go, nameOf }: { place: Place; go: (place: Place) => void; nameOf: (p: Place) => string }): JSX.Element {
  const path: Place[] = [{ level: 'floor' }]
  if (place.level !== 'floor') path.push({ level: 'room', roomId: place.roomId })
  if (place.level === 'screen' || place.level === 'proof') path.push(place)
  return (
    <header className="one-bar">
      <nav className="one-bar__path" aria-label="Where you are">
        <ol>
          {path.map((p, i) => {
            const here = i === path.length - 1
            return <li key={p.level}><button type="button" aria-current={here ? 'location' : undefined} onClick={() => { if (!here) go(p) }}>{p.level === 'floor' ? 'Floor' : nameOf(p)}</button></li>
          })}
        </ol>
      </nav>
    </header>
  )
}
