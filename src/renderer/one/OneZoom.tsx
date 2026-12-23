import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react'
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

/** What this window covers. By name: the startup splash and the web demo's strip are on the body too, and are above it. */
const UNDER = '.app, body > .mv, body > .skills-ws, body > [data-rd-settings-host], body > [data-radix-portal]'

/** Long enough to read twice, and gone before it is old news. */
const SAID_MS = 8000

/** What a menu command that belongs to the current app's canvas gets for an answer. Never silence: a dead menu row reads as a broken one. */
const ELSEWHERE: Record<Exclude<OneCommand['kind'], 'show'>, string> = {
  'new-task': 'New task is in the current app for now.',
  'new-panel': 'New panel is in the current app.',
  'spawn-saved': 'Nothing was started. Saved commands open in the current app.',
  'save-command': 'Nothing was saved. Save a panel as a command in the current app.',
  tidy: 'Tidy works in the current app.',
  flip: 'Flip works in the current app.',
  feedback: 'Prepare feedback works in the current app.',
  reset: 'Nothing was reset. The canvas can be reset in the current app.'
}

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

  // Before paint, so no key falls between this window appearing and the canvas going deaf (covered.ts).
  useLayoutEffect(() => {
    const uncover = cover()
    const from = document.activeElement
    // The app, and what it has open outside itself: the skills workspace and the turned-over window are
    // portals on the body. Tab walked out of this window into them. One already inert is somebody else's to give back.
    const under = [...document.querySelectorAll<HTMLElement>(UNDER)].filter((el) => !el.inert)
    for (const el of under) el.inert = true
    return () => {
      uncover()
      for (const el of under) el.inert = false
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true })
    }
  }, [])

  // What was pressed to get here is gone with the level it was on, and focus falls to the body with it:
  // Escape would then reach nobody. It lands on the window instead.
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (root.current?.contains(document.activeElement) !== true) root.current?.focus() }, [place])

  // Counted, so that the same answer twice is said twice.
  const [said, setSaid] = useState<{ n: number; words: string } | null>(null)
  const say = useCallback((words: string) => { setSaid((was) => ({ n: (was?.n ?? 0) + 1, words })) }, [])
  useEffect(() => { setSaid(null) }, [place])
  useEffect(() => {
    if (said === null) return
    const over = setTimeout(() => { setSaid(null) }, SAID_MS)
    return () => { clearTimeout(over) }
  }, [said])

  const asked = useRef(0)
  const { panelsRef } = lent
  useEffect(() => {
    const stop = window.canvas.one.onCommand((command) => {
      const mine = ++asked.current
      if (command.kind !== 'show') { say(ELSEWHERE[command.kind]); return }
      const id = command.panelId
      // No agent named is "whoever is waiting", and the floor is what shows that.
      if (id === undefined) { setPlace({ level: 'floor' }); return }
      const show = (): void => {
        if (mine !== asked.current) return
        const all = rooms.get()
        const room = all?.find((r) => r.team.some((s) => s.panelId === id || s.agentId === `p:${id}`))
        if (room !== undefined) setPlace({ level: 'screen', roomId: room.id, panelId: id })
        // Null is "not read", which is not "in no room". And only this workspace's rooms are held.
        else if (all == null) say('The rooms could not be read, so that agent was not found.')
        else if (panelsRef.current.some((p) => p.rect.id === id)) say('That agent is not in a room. It is in the current app.')
        else say('That agent is not in this workspace.')
      }
      if (rooms.get() === null) rooms.load().then(show, show)
      else show()
    })
    // An answer still on its way belongs to the workspace that was left.
    return () => { asked.current += 1; stop() }
  }, [rooms, say, panelsRef])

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
      <p className="one__said" role="status">{said !== null && <span key={said.n}>{said.words}</span>}</p>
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
