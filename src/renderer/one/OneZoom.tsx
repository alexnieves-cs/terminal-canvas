import { useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import '@renderer/eight'
import './one.css'
import type { OneCommand } from '@shared/ipc-contract'
import { cover } from '@renderer/covered'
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
/** What a menu command that belongs to the current app's canvas gets for an answer. Never silence: a dead menu row reads as a broken one. */
const ELSEWHERE: Record<Exclude<OneCommand['kind'], 'show'>, string> = {
  'new-task': 'New task is in the current app for now.',
  'new-panel': 'New panel is in the current app.',
  'spawn-saved': 'Nothing was started. Saved commands open in the current app.',
  'save-command': 'Nothing was saved. Save a panel as a command in the current app.',
  tidy: 'Tidy works in the current app.',
  flip: 'Flip works in the current app.',
  reset: 'Nothing was reset. The canvas can be reset in the current app.'
}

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

  // Before paint, so no key falls between this window appearing and the canvas going deaf (covered.ts).
  useLayoutEffect(() => {
    const uncover = cover()
    const app = document.querySelector<HTMLElement>('.app')
    if (app === null) return uncover
    const from = document.activeElement
    app.inert = true
    return () => {
      uncover()
      app.inert = false
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true })
    }
  }, [])

  // What was pressed to get here is gone with the level it was on, and focus falls to the body with it:
  // Escape would then reach nobody. It lands on the window instead.
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (root.current?.contains(document.activeElement) !== true) root.current?.focus() }, [place])

  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => { setSaid(null) }, [place])
  useEffect(() => window.canvas.one.onCommand((command) => {
    if (command.kind !== 'show') { setSaid(ELSEWHERE[command.kind]); return }
    const id = command.panelId
    // No agent named is "whoever is waiting", and the floor is what shows that.
    if (id === undefined) { setPlace({ level: 'floor' }); return }
    const room = rooms.get()?.find((r) => r.team.some((s) => s.panelId === id || s.agentId === `p:${id}`))
    if (room === undefined) setSaid('That agent is not in a room. It is in the current app.')
    else setPlace({ level: 'screen', roomId: room.id, panelId: id })
  }), [rooms])

  const engine: OneEngine = { ...lent, rooms }
  const part = (level: Place['level']): PartProps => ({ engine, place, go: setPlace, shown: place.level === level })

  return createPortal(
    <div className="one" ref={root} tabIndex={-1} data-eight data-level={place.level} onKeyDown={(e) => {
      // A part that used the Escape itself (a menu it closed) has said so.
      // In a terminal it is the program's.
      if (e.key !== 'Escape' || e.defaultPrevented || (e.target instanceof Element && e.target.closest('.xterm') !== null) || place.level === 'floor') return
      e.preventDefault()
      setPlace(outOf(place))
    }}>
      {unread !== null && <p role="alert">The rooms could not be read: {unread}</p>}
      <p className="one__said" role="status">{said}</p>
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
