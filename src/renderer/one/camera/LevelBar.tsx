import type { JSX } from 'react'
import type { Place } from '../contract'

/**
 * M1102. Where you are, and a way to every other level without a wheel. It is also
 * the window's drag handle, and leaves the traffic lights their room.
 *
 * All three levels are always there, so it holds still and says how deep the app goes. The one after
 * yours goes in to what has the keyboard or is in the middle, as + does.
 */
export function LevelBar({ place, go, inward, nameOf }: { place: Place; go: (place: Place) => void; inward: () => void; nameOf: (p: Place) => string }): JSX.Element {
  const at = place.level === 'floor' ? 0 : place.level === 'room' ? 1 : 2
  const steps = [
    { key: 'floor', words: 'Floor', to: { level: 'floor' } as Place },
    { key: 'room', words: place.level === 'floor' ? 'Room' : nameOf({ level: 'room', roomId: place.roomId }), to: place.level === 'floor' ? null : { level: 'room', roomId: place.roomId } as Place },
    { key: 'in', words: at === 2 ? nameOf(place) : 'Screen', to: null }
  ]
  return (
    <header className="one-bar">
      <nav className="one-bar__path" aria-label="Where you are">
        <ol>
          {steps.map((s, i) => (
            <li key={s.key}>
              <button type="button" aria-current={i === at ? 'location' : undefined} disabled={i > at + 1} onClick={() => { if (i < at && s.to !== null) go(s.to); else if (i > at) inward() }}>{s.words}</button>
            </li>
          ))}
        </ol>
      </nav>
    </header>
  )
}
