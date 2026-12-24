import { useId, useState, type JSX } from 'react'
import { Button, Sheet, Switch } from '@renderer/eight'
import { lookOver, startsIn, type Started } from '@shared/moving'
import type { Room } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { count } from './words'

/**
 * M1302. A room that came from the canvas, from a file or from somebody else
 * does nothing until the person has looked it over. This is where they do. It
 * says what would start, and work that was already going waits for them here.
 */
export function LookOver({ engine, room, onClose }: { engine: OneEngine; room: Room; onClose: () => void }): JSX.Element {
  const [start, setStart] = useState<ReadonlySet<string>>(new Set())
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const id = useId()
  const items = engine.workItems.map((i): Started => ({ itemId: i.id, state: i.state }))
  const { fresh, begun } = startsIn(room, items)
  const title = (itemId: string): string => engine.workItems.find((i) => i.id === itemId)?.title ?? 'Work that is gone'
  const notes = room.memory.filter((n) => n.by === 'import')
  const waits = fresh.length + start.size, nobody = room.team.length === 0

  const done = async (stop: boolean): Promise<void> => {
    setBusy(true)
    setProblem(null)
    try {
      const r = await engine.rooms.change((rooms) => {
        const now = rooms.find((x) => x.id === room.id)
        if (now === undefined) return { ok: false, reason: 'That room is not here' }
        // Its state as it is now: an agent may have finished it while this was read.
        const next = lookOver(now, engine.workItemsRef.current.map((i) => ({ itemId: i.id, state: i.state })), { start, stop, at: Date.now() })
        return next.ok ? { ok: true, value: rooms.map((x) => (x === now ? next.value : x)) } : next
      })
      if (r.ok) onClose()
      else setProblem(r.reason)
    } finally { setBusy(false) }
  }

  return (
    <Sheet
      title={`Look over “${room.name}”`} modal className="one-look" onClose={onClose}
      actions={
        <>
          <Button look="quiet" disabled={busy} onClick={() => { void done(true) }}>Open it, start nothing</Button>
          <Button look="main" disabled={busy} onClick={() => { void done(false) }}>{waits === 0 || nobody ? 'Open the room' : 'Start the room'}</Button>
        </>
      }
    >
      <p>{waits === 0
        ? 'Nothing here would start by itself. Once the room is open, you and the lead can give it work.'
        : nobody ? 'Nobody works here yet, so nothing starts until somebody is hired. This is what they would begin with.'
        : `Agents here begin on ${waits === 1 ? 'this' : `these ${waits}`}, in this order, as they come free. They use your plan or key.`}</p>
      {problem !== null && <p className="one-move__trouble" role="alert">{problem}</p>}
      {fresh.length > 0 && <ol className="one-look__work">{fresh.map((x) => <li key={x} dir="auto">{title(x)}</li>)}</ol>}
      {begun.length > 0 && (
        <section>
          <h3>{count(begun.length, 'piece')} of work had begun already</h3>
          <p>In a room it would be built from the beginning, so it waits for you. Turn one on to have it started here too.</p>
          <ul className="one-look__begun">
            {begun.map((b) => (
              <li key={b.itemId}>
                <span id={`${id}${b.itemId}`} dir="auto">{title(b.itemId)}<small>{b.state === 'review' ? 'It was waiting for your review' : 'It was being worked on'}</small></span>
                <Switch on={start.has(b.itemId)} aria-labelledby={`${id}${b.itemId}`} onChange={(on) => { setStart((was) => { const next = new Set(was); if (on) next.add(b.itemId); else next.delete(b.itemId); return next }) }} />
              </li>
            ))}
          </ul>
        </section>)}
      {notes.length > 0 && (
        <section>
          <h3>Notes that came with it</h3>
          <p>You did not write these. Read them before anybody works by them.</p>
          <ul className="one-look__notes">{notes.map((n) => <li key={n.id} dir="auto">{n.text}</li>)}</ul>
        </section>)}
    </Sheet>
  )
}
