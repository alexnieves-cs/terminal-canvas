import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Button, Headline, LeadLine } from '@renderer/eight'
import { lastMove, type MoveLook } from '@shared/moving'
import type { Room } from '@shared/rooms'
import type { PartProps } from '../contract'
import { useNewHere } from '../first/new-here'
import { useRooms } from '../use-rooms'
import { LookOver } from './look-over'
import { MoveSheet } from './sheet'
import { count, short, sumOf } from './words'
import './moving.css'

/**
 * M1302. WORK FROM THE CURRENT APP. On a floor with no rooms and a canvas with
 * work it is a card; with rooms there, or after "Not now", a small button. In a
 * room nobody has looked over it is the bar that says so.
 */
export default function MovingPart(props: PartProps): JSX.Element | null {
  const { engine, place } = props
  const rooms = useRooms(engine.rooms)
  if (rooms === null) return null
  if (place.level === 'floor') return <OnFloor key={engine.workspaceId} {...props} rooms={rooms} />
  const room = place.level === 'room' ? rooms.find((r) => r.id === place.roomId) : undefined
  return room?.reviewed === false ? <Unread key={room.id} engine={engine} room={room} /> : null
}

type Seen = Extract<MoveLook, { kind: 'plan' }>
const KEY = (workspaceId: string): string => `tc-moving-later:${workspaceId}`
const saidLater = (workspaceId: string): boolean => { try { return localStorage.getItem(KEY(workspaceId)) !== null } catch { return false } }

function OnFloor({ engine, rooms }: PartProps & { rooms: readonly Room[] }): JSX.Element | null {
  const { workspaceId } = engine
  const isNew = useNewHere(engine)
  const [seen, setSeen] = useState<Seen | null>(null)
  const [newer, setNewer] = useState<string | null>(null)
  const [later, setLater] = useState(() => saidLater(workspaceId))
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState<{ words: string; undo?: string; bad?: true } | null>(null)
  const [busy, setBusy] = useState(false)
  const here = useRef(true), working = useRef(false), asked = useRef(0)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  /** Asked after the floor is drawn, so that a large canvas costs the opening nothing. */
  const look = useCallback(async (): Promise<Seen | string | null> => {
    const mine = (asked.current += 1)
    const answer = await window.canvas.moving.look(workspaceId).catch(() => null)
    if (!here.current || mine !== asked.current) return null
    // The preview's door answers with a refusal, or with nothing that is a plan.
    const plan = answer?.kind === 'plan' && Array.isArray(answer.plan?.rooms) ? answer : null
    setSeen(plan)
    setNewer(answer?.kind === 'refused' && answer.newer === true ? answer.reason : null)
    return plan ?? (answer?.kind === 'refused' ? answer.reason : 'The canvas could not be read. Try again.')
  }, [workspaceId])
  // The canvas is the main thing it hangs on, but that changes with every token. Which rooms there are, and coming back to the floor, are when it is asked again.
  const which = rooms.map((r) => r.id).join('\n')
  useEffect(() => { void look() }, [look, which])

  const last = useMemo(() => lastMove(rooms), [rooms])
  const begin = async (): Promise<void> => {
    const now = await look()
    if (typeof now === 'string') setSaid({ words: now, bad: true })
    else if (now !== null) { setSaid(null); setOpen(true) }
  }
  const putOff = (): void => {
    setLater(true)
    try { localStorage.setItem(KEY(workspaceId), '1') } catch { /* asked again next time */ }
  }
  const reload = (): Promise<string | null> => engine.rooms.load().then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e)))
  const moved = async (moveId: string, n: number): Promise<void> => {
    setOpen(false)
    const no = await reload()
    if (here.current) setSaid(no === null ? { words: `${count(n, 'room is', 'rooms are')} here. Nothing has started.`, undo: moveId } : { words: `The rooms were made, but they could not be read: ${no}`, bad: true })
  }
  const undo = async (moveId: string): Promise<void> => {
    if (working.current) return
    working.current = true
    setBusy(true)
    try {
      const r = await window.canvas.moving.undo(workspaceId, moveId)
      const no = r.kind === 'refused' ? `It was not undone. ${r.reason}.` : await reload()
      if (here.current) setSaid(no === null ? { words: 'Undone. Your canvas is as it was.' } : { words: no, bad: true })
    } catch (e) {
      if (here.current) setSaid({ words: e instanceof Error ? e.message : String(e), bad: true })
    } finally { working.current = false; if (here.current) setBusy(false) }
  }
  const show = (panelId: string): void => {
    void window.canvas.settings.set('labs.oneZoom', false)
    // The canvas is behind this window, and moves its camera once it is uncovered.
    engine.paletteActions.goToPanel(panelId)
  }

  // What was pressed may be gone with what it did, and the keyboard would be nowhere.
  const says = useRef<HTMLDivElement>(null)
  useEffect(() => { if (said !== null && document.activeElement?.matches('button, input, textarea, select, a') !== true) says.current?.focus() }, [said])

  const some = seen !== null && seen.plan.rooms.length > 0
  const card = some && rooms.length === 0 && !later && !isNew
  return (
    <>
      {card && seen !== null && (
        <section className="one-moving" aria-label="Your work from the current app">
          <Headline>Your work can come along.</Headline>
          <p>The {sumOf(seen.plan)} on this canvas would make {count(seen.plan.rooms.length, 'room')}. You see everything first, and nothing starts.</p>
          <ul aria-label="Rooms it would make">
            {seen.plan.rooms.slice(0, 4).map((r) => <li key={r.key} dir="auto">{r.name}</li>)}
            {seen.plan.rooms.length > 4 && <li>{seen.plan.rooms.length - 4} more</li>}
          </ul>
          <div className="one-moving__do">
            <Button look="main" big onClick={() => { void begin() }}>See what would happen</Button>
            <Button look="quiet" onClick={putOff}>Not now</Button>
          </div>
        </section>)}
      {(said !== null || newer !== null || (!card && !isNew && (some || last !== null))) && (
        <div className="one-moving__later">
          {(said !== null || newer !== null) && (
            <div ref={says} tabIndex={-1} className="one-moving__said" data-bad={said?.bad || newer !== null || undefined}>
              <LeadLine onUndo={said?.undo === undefined ? undefined : () => { void undo(said.undo as string) }}>{said?.words ?? newer}</LeadLine>
            </div>)}
          {!card && !isNew && some && <Button look="quiet" onClick={() => { void begin() }}>Bring in work</Button>}
          {last !== null && said?.undo === undefined && <Button look="quiet" disabled={busy} onClick={() => { void undo(last.moveId) }}>{`Undo bringing in “${short(last.rooms[0]?.name ?? '')}”${last.rooms.length > 1 ? ` and ${last.rooms.length - 1} more` : ''}`}</Button>}
        </div>)}
      {open && seen !== null && <MoveSheet workspaceId={workspaceId} first={seen} onClose={() => { setOpen(false) }} onMoved={(id, n) => { void moved(id, n) }} onShow={show} />}
    </>
  )
}

function Unread({ engine, room }: Pick<PartProps, 'engine'> & { room: Room }): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <section className="one-unread" aria-label="Nobody has looked this room over">
        <p><b>Nobody has looked this room over yet.</b> Nothing starts until you do.</p>
        <Button look="main" onClick={() => { setOpen(true) }}>Look it over</Button>
      </section>
      {open && <LookOver engine={engine} room={room} onClose={() => { setOpen(false) }} />}
    </>
  )
}
