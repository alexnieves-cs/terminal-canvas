import { useId, useState, type JSX } from 'react'
import { Button, Sheet, Switch } from '@renderer/eight'
import { comesOf, leadBrings, lookOver, startedOf, startsIn, type Comes } from '@shared/moving'
import { takesWork } from '@shared/lead'
import { cloudLanesNow, laneForItem, useCloudLanes } from '@renderer/work/cloud-lanes-store'
import type { Room } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { factsFor } from '../lead/desk-for'
import { roomFacts } from '../room/facts'
import { count } from './words'

const UNNAMED = 'Nobody here is given work, because only an agent with a name takes it'

function sentence(comes: Comes, n: number): string {
  const it = n === 1 ? 'this' : `these ${n}`
  switch (comes.kind) {
    case 'nothing': return 'Nothing here would start by itself. Once the room is open, you and the lead can give it work.'
    case 'starts': return `Agents here begin on ${it}, in this order, as they come free. They use your plan or key.`
    case 'hires': return `${comes.empty ? 'Nobody works here yet' : UNNAMED}. The lead brings agents in, and they begin on ${it}. They use your plan or key.`
    case 'nobody': return comes.empty
      ? `Nobody works here yet, and the lead cannot tell whom to bring in. Nothing starts until you hire somebody for ${it}, or ask for a plan here.`
      : `${UNNAMED}, and the lead cannot tell whom to bring in. Nothing starts until you hire somebody for ${it}, or ask for a plan here.`
    case 'paused': return `${comes.waiting} things here would wait for you, and a room gives out nothing new while two do. Once fewer than two are left, agents begin on ${it}. They use your plan or key.`
    case 'stopped': return `Everybody in this room was stopped. Nothing starts until you press Go on in it.`
  }
}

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
  const lanes = useCloudLanes()
  const items = engine.workItems.map((i) => startedOf(i, laneForItem(lanes, i.id) !== undefined))
  const { begun } = startsIn(room, items)
  const title = (itemId: string): string => engine.workItems.find((i) => i.id === itemId)?.title ?? itemId
  const notes = room.memory.filter((n) => n.by === 'import')
  const { work, comes } = comesOf(room, items, start, roomFacts(room), (a) => takesWork(a, (id) => engine.teammates?.some((t) => t.id === id) ?? true),
    (opened, open) => leadBrings(engine.rooms.get() ?? [], factsFor(engine, engine.teammates ?? []))(opened, open))
  const starts = comes.kind === 'starts' || comes.kind === 'hires'

  const done = async (stop: boolean): Promise<void> => {
    setBusy(true)
    setProblem(null)
    try {
      const r = await engine.rooms.change((rooms) => {
        const now = rooms.find((x) => x.id === room.id)
        if (now === undefined) return { ok: false, reason: 'That room is not here' }
        // Its state as it is now: an agent may have finished it while this was read.
        const next = lookOver(now, engine.workItemsRef.current.map((i) => startedOf(i, laneForItem(cloudLanesNow(), i.id) !== undefined)), { start, stop, at: Date.now() })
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
          {(starts || comes.kind === 'paused') && <Button look="quiet" disabled={busy} onClick={() => { void done(true) }}>Open it, start nothing</Button>}
          <Button look="main" disabled={busy} onClick={() => { void done(false) }}>{starts ? 'Start the room' : 'Open the room'}</Button>
        </>
      }
    >
      <p role="status">{sentence(comes, work.length)}</p>
      {problem !== null && <p className="one-move__trouble" role="alert">{problem}</p>}
      {work.length > 0 && <ol className="one-look__work">{work.map((x) => <li key={x} dir="auto">{title(x)}</li>)}</ol>}
      {begun.length > 0 && (
        <section>
          <h3>{count(begun.length, 'piece')} of work had begun already</h3>
          <p>In a room it would be built from the beginning, so it waits for you, and so does what comes after it.{begun.some((b) => b.running !== true) && ' Turn one on to have it started here too.'}</p>
          <ul className="one-look__begun">
            {begun.map((b) => (
              <li key={b.itemId}>
                <span id={`${id}${b.itemId}`} dir="auto">{title(b.itemId)}<small>{b.state === 'done' ? 'It was finished on the canvas' : b.state === 'review' ? 'It was waiting for your review' : b.running === true ? 'It has a team plan in the current app that has not ended. Stop that plan, or let it end, and you can start it here' : 'It was being worked on'}</small></span>
                {b.running !== true && <Switch on={start.has(b.itemId)} aria-labelledby={`${id}${b.itemId}`} onChange={(on) => { setStart((was) => { const next = new Set(was); if (on) next.add(b.itemId); else next.delete(b.itemId); return next }) }} />}
              </li>
            ))}
          </ul>
        </section>)}
      {notes.length > 0 && (
        <section>
          <h3>Notes that came with it</h3>
          <p>These came with the room. Read them before anybody works by them.</p>
          <ul className="one-look__notes">{notes.map((n) => <li key={n.id} dir="auto">{n.text}</li>)}</ul>
        </section>)}
    </Sheet>
  )
}
