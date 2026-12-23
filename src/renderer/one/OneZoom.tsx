import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import '@renderer/eight'
import './one.css'
import { roomsClient } from '@renderer/rooms/rooms-client'
import { outOf, type OneEngine, type PartProps, type Place } from './contract'
import Floor from './floor'
import RoomPart from './room'
import ScreenPart from './screen'
import LeadPart from './lead'
import ProofPart from './proof'
import RoomRunner from './room/runner'
import LeadKeeper from './lead/keeper'
import RuleAccept from './proof/rule-accept'

/**
 * M1001. THE ONE ZOOM WINDOW, behind `labs.oneZoom`. It covers the 7.x shell
 * and leaves it running underneath: that is where the agents live. This is the
 * frame only, so that five lanes can build at once. Lane ZF replaces the plain
 * switch between levels with the camera.
 *
 * `.app` is made `inert`, not `.shell`: turning the window over sets and clears
 * the shell's own (MovementStage), and two owners of one flag left the app dead.
 * It is `inert` rather than unmounted or hidden: unmounting would
 * end what its hooks run, and `display: none` would refit every terminal to
 * nothing and signal each running agent (orch-page.2).
 */
export default function OneZoom({ engine: lent }: { engine: Omit<OneEngine, 'rooms'> }): JSX.Element {
  const [place, setPlace] = useState<Place>({ level: 'floor' })
  const rooms = useMemo(() => roomsClient(window.canvas.room, lent.workspaceId), [lent.workspaceId])
  const [unread, setUnread] = useState<string | null>(null)

  useEffect(() => {
    // A room belongs to one workspace, so a switch starts from its floor.
    setPlace({ level: 'floor' })
    setUnread(null)
    let gone = false
    rooms.load().catch((e: unknown) => { if (!gone) setUnread(e instanceof Error ? e.message : String(e)) })
    return () => { gone = true }
  }, [rooms])

  useEffect(() => {
    const app = document.querySelector<HTMLElement>('.app')
    if (app === null) return undefined
    const from = document.activeElement
    app.inert = true
    return () => {
      app.inert = false
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true })
    }
  }, [])

  // What was pressed to get here is gone with the level it was on, and focus falls to the body with it:
  // Escape would then reach nobody. It lands on the window instead.
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (root.current?.contains(document.activeElement) !== true) root.current?.focus() }, [place])

  const engine: OneEngine = { ...lent, rooms }
  const part = (level: Place['level']): PartProps => ({ engine, place, go: setPlace, shown: place.level === level })

  return createPortal(
    <div className="one" ref={root} tabIndex={-1} data-eight data-level={place.level} onKeyDown={(e) => {
      // Not `defaultPrevented`: the covered canvas listens on window, in capture, and has already
      // marked every Escape as its own. Making it deaf while covered is ZF's first job (docs/eight/lanes/ZF.md).
      if (e.key !== 'Escape' || place.level === 'floor') return
      e.preventDefault()
      setPlace(outOf(place))
    }}>
      {unread !== null && <p role="alert">The rooms could not be read: {unread}</p>}
      <main className="one__stage">
        {place.level === 'floor' && <Floor {...part('floor')} />}
        {place.level === 'room' && <RoomPart {...part('room')} />}
        {place.level === 'screen' && <ScreenPart {...part('screen')} />}
        {place.level === 'proof' && <ProofPart {...part('proof')} />}
      </main>
      <LeadPart {...part(place.level)} />
      {/* Never inside a level: they must go on when the person steps out of it. */}
      <RoomRunner engine={engine} />
      <LeadKeeper engine={engine} />
      <RuleAccept engine={engine} />
      {/* The switch lives in Settings, and Settings is under this window. Without a way out here, turning it on is a trap. */}
      <button type="button" className="one__leave" onClick={() => { void window.canvas.settings.set('labs.oneZoom', false) }}>Back to the current app</button>
    </div>,
    document.body
  )
}
