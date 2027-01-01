import { useEffect, useRef, useState, type JSX } from 'react'
import { Button, Sheet } from '@renderer/eight'
import type { Room } from '@shared/rooms'
import type { OneEngine, PartProps } from '../contract'
import { useSeen } from '../screen/agent'
import { TerminalPicture } from '../screen/TerminalPicture'
import type { TerminalPanel } from '@renderer/panels/panels'
import { bring, openNew, takeBack, takeOut, type Did } from './acts'
import { useOwn } from './use-own'
import { nameOf, outside, placeOf, yoursIn } from './which'
import './yours.css'

export { useIsYours } from './use-own'
export { YourScreen } from './YourScreen'

/**
 * M1303. What you opened yourself and keep in this room, after the agents'
 * screens (`room.yours`). It has no letter shape and no ring: those say who an
 * agent is and what it is doing, and nobody works here but you. The panel is
 * the one on the canvas, so nothing restarts when it comes or goes.
 */
export function YoursTiles({ engine, room, go, shown }: Pick<PartProps, 'engine' | 'go' | 'shown'> & { room: Room }): JSX.Element {
  const [said, setSaid] = useState<{ words: string; move?: string } | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const line = useRef<HTMLParagraphElement>(null)
  const here = useRef(false)
  useEffect(() => { here.current = shown; return () => { here.current = false } }, [shown])
  const mine = yoursIn(room, engine.panels)
  const free = outside(engine.rooms.get() ?? [], engine.panels)
  // What was pressed is gone, and the keyboard goes to the line that says what came of it.
  useEffect(() => { if (said !== null && (document.activeElement === null || document.activeElement === document.body || document.activeElement.classList.contains('one'))) line.current?.focus({ preventScroll: true }) }, [said])

  const open = async (): Promise<void> => {
    setBusy(true)
    setSaid(null)
    try {
      const r = await openNew(engine, room)
      // It can take seconds, and somebody who has gone elsewhere by then is not fetched back.
      if (r.ok && here.current) go({ level: 'screen', roomId: room.id, panelId: r.panelId })
      else if (!r.ok) setSaid({ words: r.reason })
    } catch (e) { setSaid({ words: e instanceof Error ? e.message : String(e) }) } finally { setBusy(false) }
  }
  const did = (r: Did, words: string): void => { setSaid(r.ok ? { words, move: r.move } : { words: r.reason }) }
  const undo = async (move: string): Promise<void> => { const why = await takeBack(engine, move); setSaid({ words: why ?? 'Undone' }) }

  return (
    <section className="yours" aria-label="Yours">
      {mine.length > 0 && (
        <ul className="yours__tiles">
          {mine.map((p) => (
            <Tile
              key={p.rect.id} engine={engine} panel={p} shown={shown} starts={room.reviewed !== false}
              onOpen={() => go({ level: 'screen', roomId: room.id, panelId: p.rect.id })}
              onOut={() => { void takeOut(engine, room.id, p.rect.id).then((r) => { did(r, `${nameOf(p)} is on the canvas only. It goes on as it was.`) }) }}
            />
          ))}
        </ul>
      )}
      <div className="yours__add">
        <Button look="quiet" disabled={busy} onClick={() => { void open() }}>New terminal</Button>
        {free.length > 0 && <Button look="quiet" onClick={() => { setChoosing(true) }}>Bring one in</Button>}
        {said !== null && <p ref={line} tabIndex={-1} role="status">{said.words}{said.move !== undefined && <Button look="quiet" onClick={() => { void undo(said.move as string) }}>Undo</Button>}</p>}
      </div>
      {choosing && <BringSheet
        engine={engine} room={room} free={free} onClose={() => { setChoosing(false) }}
        onDone={(r, n) => { setChoosing(false); did(r, n === 1 ? 'It is here now. It went on as it was.' : `${n} terminals are here now. They went on as they were.`) }}
      />}
    </section>
  )
}

function Tile({ engine, panel, shown, starts, onOpen, onOut }: { engine: OneEngine; panel: TerminalPanel; shown: boolean; starts: boolean; onOpen: () => void; onOut: () => void }): JSX.Element {
  const { registry } = engine, { rect } = panel
  const box = useRef<HTMLLIElement>(null)
  const seen = useSeen(box) && shown
  const { session, word, over } = useOwn(registry, rect.id, seen)
  // Off the covered canvas it has never been on a screen, and a terminal starts when it first is. Not in a room nobody has looked over.
  const due = seen && starts && session !== undefined && !session.spawned && !session.dormant
  useEffect(() => { if (due) registry.start(rect.id, { width: rect.w, height: rect.h }) }, [due, registry, rect])
  const name = nameOf(panel)
  return (
    <li ref={box} data-screen-of={rect.id}>
      {/* The name below is the button. This is the same way in for a pointer, so it is not said twice. */}
      <div className="yours-screen" onClick={onOpen}>
        {session?.spawned === true && !session.dormant && session.status.kind !== 'error'
          ? <TerminalPicture registry={registry} panelId={rect.id} live={shown} label={`${name}, ${word}`} />
          : <p className="zv-nothing">{over ?? word}</p>}
      </div>
      <div className="yours__who">
        <button type="button" onClick={onOpen}><b dir="auto">{name}</b><small dir="auto">{placeOf(panel)}, {word}</small></button>
        <Button look="quiet" aria-label={`Take ${name} out of this room`} onClick={onOut}>Take out</Button>
      </div>
    </li>
  )
}

/** Your terminals on the canvas that are in no room. */
function BringSheet({ engine, room, free, onClose, onDone }: { engine: OneEngine; room: Room; free: readonly TerminalPanel[]; onClose: () => void; onDone: (r: Did, n: number) => void }): JSX.Element {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [problem, setProblem] = useState<string | null>(null)
  const ids = free.flatMap((p) => (picked.has(p.rect.id) ? [p.rect.id] : []))
  const flip = (id: string): void => { setPicked((was) => { const next = new Set(was); if (!next.delete(id)) next.add(id); return next }) }
  const go = async (): Promise<void> => { const r = await bring(engine, room.id, ids); if (r.ok) onDone(r, ids.length); else setProblem(r.reason) }
  return (
    <Sheet
      title="Bring in a terminal" modal className="yours-bring" onClose={onClose}
      actions={<><Button look="quiet" onClick={onClose}>Cancel</Button><Button look="main" disabled={ids.length === 0} onClick={() => { void go() }}>{ids.length > 1 ? `Bring ${ids.length} in` : 'Bring it in'}</Button></>}
    >
      <p>What runs in it goes on, and it stays on your canvas too. No agent is shown it, unless you linked it to one yourself.</p>
      {problem !== null && <p role="alert">{problem}</p>}
      <ul>
        {free.map((p) => (
          <li key={p.rect.id}><label><input type="checkbox" checked={picked.has(p.rect.id)} onChange={() => { flip(p.rect.id) }} /><span dir="auto">{nameOf(p)}<small dir="auto">{placeOf(p)}</small></span></label></li>
        ))}
      </ul>
    </Sheet>
  )
}
