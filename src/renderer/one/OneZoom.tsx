import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@renderer/eight'
import './one.css'
import type { OneCommand } from '@shared/ipc-contract'
import { cover } from '@renderer/covered'
import { roomsClient } from '@renderer/rooms/rooms-client'
import { roomWith, type OneEngine, type PartProps, type Place } from './contract'
import type { FloorPlan } from './camera/levels'
import { ZoomStage, type ZoomHandle } from './camera/ZoomStage'
import { keyMeans } from './camera/gestures'
import { LevelBar } from './camera/LevelBar'
import Floor, { floorLights } from './floor'
import { useFloor } from './floor/use-floor'
import { useRooms } from './use-rooms'
import RoomPart from './room'
import ScreenPart from './screen'
import { handsOn } from './screen/hands'
import LeadPart from './lead'
import ProofPart from './proof'
import RoomRunner from './room/runner'
import LeadKeeper from './lead/keeper'
import RuleAccept from './proof/rule-accept'
import { DepthRoom } from './depth'
import { Extras } from './extras'
import { keptAsYours } from '@renderer/canvas/yours-guard'
import { panelName } from '@renderer/palette/panel-name'
import { notifyDone } from '@renderer/shell/toast'

/** Kept free of cards on the floor: the headline, and the lead's prompt bar. */
const CLEAR = { top: 186, bottom: 132, /** What camera.css leaves under a screen. */ screen: 128 }

/** What this window covers. By name: the startup splash and the web demo's strip are on the body too, and are above it. */
const UNDER = '.app, body > .mv, body > .skills-ws, body > [data-rd-settings-host], body > [data-radix-portal]'

/** Long enough to read twice, and gone before it is old news. */
const SAID_MS = 8000

/** What a menu command that belongs to the canvas gets for an answer. Never silence: a dead menu row reads as a broken one. */
const ELSEWHERE: Record<Exclude<OneCommand['kind'], 'show'>, string> = {
  'new-task': 'New task is on the canvas for now.',
  'new-panel': 'New panel is on the canvas.',
  'spawn-saved': 'Nothing was started. Saved commands open on the canvas.',
  'save-command': 'Nothing was saved. Save a panel as a command on the canvas.',
  tidy: 'Tidy works on the canvas.',
  flip: 'Flip works on the canvas.',
  feedback: 'Prepare feedback works on the canvas.',
  reset: 'Nothing was reset. The canvas is reset while it is in front.'
}

/**
 * M1001. THE ONE ZOOM WINDOW, behind `labs.oneZoom`. It covers the 7.x shell
 * and leaves it running underneath: that is where the agents live. This is the
 * frame only, so that five lanes can build at once. The camera between the
 * levels is `camera/ZoomStage.tsx` (M1102).
 *
 * `.app` is made `inert`, not `.shell`: turning the window over sets and clears
 * the shell's own (MovementStage), and two owners of one flag left the app dead.
 * It is `inert` rather than unmounted or hidden: unmounting would
 * end what its hooks run, and `display: none` would refit every terminal to
 * nothing and signal each running agent (orch-page.2).
 */
export default function OneZoom({ engine: lent }: { engine: Omit<OneEngine, 'rooms'> }): JSX.Element {
  const [place, setPlace] = useState<Place>({ level: 'floor' })
  const client = useMemo(() => roomsClient(window.canvas.room, lent.workspaceId), [lent.workspaceId])
  const [unread, setUnread] = useState<string | null>(null)

  useEffect(() => {
    // A room belongs to one workspace, so a switch starts from its floor.
    setPlace({ level: 'floor' })
    setUnread(null)
    let gone = false
    client.load().catch((e: unknown) => { if (!gone) setUnread(e instanceof Error ? e.message : String(e)) })
    return () => { gone = true }
  }, [client])

  // Before paint, so no key falls between this window appearing and the canvas going deaf (covered.ts).
  useLayoutEffect(() => {
    const uncover = cover()
    const from = document.activeElement
    // The app, and what it has open outside itself: the skills workspace and the turned-over window are
    // portals on the body. Tab walked out of this window into them. One already inert is somebody else's to give back.
    const under = [...document.querySelectorAll<HTMLElement>(UNDER)].filter((el) => !el.inert)
    for (const el of under) el.inert = true
    // The app's toasts draw over this window. charts-toasts.css lifts them clear of the prompt bar.
    document.body.dataset.oneZoom = ''
    return () => {
      // First, or whoever catches up on hearing that the cover is gone asks an app that still has no layout.
      delete document.body.dataset.oneZoom
      uncover()
      for (const el of under) el.inert = false
      if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true })
    }
  }, [])

  // It takes the keyboard when it opens, or Escape would reach nobody. After that the camera hands focus from level to level.
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { if (root.current?.contains(document.activeElement) !== true) root.current?.focus() }, [])

  // How far the prompt bar stands above the room a screen leaves for it. Its list is a sheet over everything, and does not count.
  const bar = useRef<{ lead: Element | null; seen: ResizeObserver } | null>(null)
  useLayoutEffect(() => {
    const el = root.current, lead = el?.querySelector('.lead') ?? null
    // On every render: the lead is not on the page until the rooms have been read. Watching starts once for each.
    if (el === null || lead === bar.current?.lead) return
    bar.current?.seen.disconnect()
    const seen = new ResizeObserver(() => {
      const tops = [...el.querySelectorAll('.lead .z8-prompt, .lead .lead__now')].map((p) => p.getBoundingClientRect().top)
      el.style.setProperty('--z-one-grown', `${tops.length === 0 ? 0 : Math.max(0, Math.ceil(el.clientHeight - Math.min(...tops) + 12 - CLEAR.screen))}px`)
    })
    if (lead !== null) seen.observe(lead)
    seen.observe(el)
    bar.current = { lead, seen }
  })
  useEffect(() => () => { bar.current?.seen.disconnect(); bar.current = null }, [])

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
        const all = client.get()
        const room = roomWith(all ?? [], id)
        if (room !== undefined) setPlace({ level: 'screen', roomId: room.id, panelId: id, outside: true })
        // Null is "not read", which is not "in no room". And only this workspace's rooms are held.
        else if (all == null) say('The rooms could not be read, so that agent was not found.')
        else if (panelsRef.current.some((p) => p.rect.id === id)) say('That is not in a room. It is on the canvas.')
        else say('That agent is not in this workspace.')
      }
      if (client.get() === null) client.load().then(show, show)
      else show()
    })
    // An answer still on its way belongs to the workspace that was left.
    return () => { asked.current += 1; stop() }
  }, [client, say, panelsRef])

  const engine: OneEngine = { ...lent, rooms: client }
  const rooms = useRooms(client)
  const { rooms: floor, outside } = useFloor(engine)
  // By what they are, not by the array: the floor is worked out again on every agent's every change of state.
  const order = (floor ?? []).map((r) => r.id).join('\n')
  const roomIds = useMemo(() => (order === '' ? [] : order.split('\n')), [order])
  const lightsOf = useCallback((plan: FloorPlan) => floorLights(floor ?? [], plan), [floor])
  const zoom = useRef<ZoomHandle>(null)
  const nameOf = (p: Place): string => {
    if (p.level === 'floor') return 'The floor'
    const room = floor?.find((r) => r.id === p.roomId)
    if (p.level === 'room') return room?.name ?? 'A room that is gone'
    if (p.level === 'proof') return `The proof for ${lent.workItems.find((w) => w.id === p.itemId)?.title ?? 'work that is gone'}`
    const own = keptAsYours(rooms ?? [], p.panelId) ? lent.panels.find((x) => x.rect.id === p.panelId) : undefined
    return own !== undefined ? panelName(own) : room?.agents.find((a) => a.panelId === p.panelId)?.name ?? 'An agent’s screen'
  }
  const onKey = (e: KeyboardEvent): void => {
    // Escape that puts away a half-written character is the keyboard's own.
    if (e.nativeEvent.isComposing) return
    const el = e.target instanceof Element ? e.target : null
    // A part that used the key itself (a menu it closed) has said so. In a terminal the person has taken over every
    // key is the program's, except with ⌘, which no program hears: without that the keyboard could go in and never
    // out. In one they only watch, no key reaches the program, so Escape goes out from there as from anywhere.
    const terminal = el?.closest('.xterm')?.closest<HTMLElement>('[data-panel-id]')?.dataset['panelId']
    if (e.defaultPrevented || (terminal !== undefined && !e.metaKey && handsOn(terminal) !== null)) return
    const step = keyMeans(e, el?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') != null)
    if (step === null || (step !== 'in' && place.level === 'floor')) return
    e.preventDefault()
    if (step === 'floor') setPlace({ level: 'floor' })
    else zoom.current?.step(step === 'in')
  }

  return createPortal(
    <div className="one" ref={root} tabIndex={-1} data-eight data-level={place.level} onKeyDown={onKey}>
      <main className="one__stage">
        <ZoomStage
          ref={zoom} place={place} go={setPlace} roomIds={roomIds} clear={CLEAR} lightsOf={lightsOf} nameOf={nameOf}
          floor={(plan, shown, hint) => <Floor floor={floor} outside={outside} unread={unread} rooms={rooms} plan={plan} shown={shown} go={setPlace} hint={hint} />}
          part={(p, shown) => {
            const props: PartProps = { engine, place: p, go: setPlace, shown }
            const part = p.level === 'room' ? <RoomPart {...props} /> : p.level === 'screen' ? <ScreenPart {...props} /> : p.level === 'proof' ? <ProofPart {...props} /> : null
            return p.level === 'floor' ? part : <DepthRoom id={p.roomId}>{part}</DepthRoom>
          }}
        />
      </main>
      <LevelBar place={place} go={setPlace} nameOf={nameOf} inward={() => { if (zoom.current?.step(true) !== true) say(place.level === 'floor' ? 'There is no room to go into yet.' : 'This room has no screen to go into yet.') }} />
      <p className="one__said" role="status">{said !== null && <span key={said.n}>{said.words}</span>}</p>
      <LeadPart engine={engine} place={place} go={setPlace} shown />
      <Extras engine={engine} place={place} go={setPlace} shown />
      {/* Never inside a level: they must go on when the person steps out of it. */}
      <RoomRunner engine={engine} />
      <LeadKeeper engine={engine} />
      <RuleAccept engine={engine} />
      {/* The switch lives in Settings, and Settings is under this window. Without a way out here, turning it on is a trap. */}
      <Button look="quiet" className="one__leave" onClick={() => { void window.canvas.settings.set('labs.oneZoom', false).then(() => notifyDone('This is the canvas', 'View, then Your Rooms, goes back to your rooms')) }}>Back to the canvas</Button>
    </div>,
    document.body
  )
}
