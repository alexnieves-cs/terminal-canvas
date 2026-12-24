import { useRef, useState, type JSX } from 'react'
import type { Room } from '@shared/rooms'
import { Button, Chip, Choice, Sheet } from '@renderer/eight'
import type { Place } from '../contract'
import type { Desk, DeskState } from './desk'
import { keyboardIsFree } from './say'
import { STARTERS } from '../answers/words'
import { ago, asksOf, deedLine, deedsOf, money } from './words'

type Detail = 'line' | 'short' | 'full'
const DETAILS: readonly { id: Detail; label: string }[] = [{ id: 'line', label: 'One line' }, { id: 'short', label: 'Short' }, { id: 'full', label: 'Full' }]
const SHOWN: Record<Detail, number> = { line: 1, short: 7, full: 60 }

/** M1132. What the lead has done by itself, newest first, and what it cannot do without you. */
export function LeadSheet({ desk, state, rooms, roomId, go, agentName, onAsk, onClose }: { onAsk: (question: string) => void; agentName: (agent: string) => string; desk: Desk; state: DeskState; rooms: readonly Room[]; roomId?: string; go: (p: Place) => void; onClose: () => void }): JSX.Element {
  const [detail, setDetail] = useState<Detail>('short')
  const deeds = deedsOf(rooms, roomId), asks = asksOf(state.asks, roomId), now = Date.now()
  const cost = Object.entries(state.costs).reduce((sum, [id, usd]) => (roomId === undefined || id === roomId ? sum + usd : sum), 0)
  const heading = useRef<HTMLHeadingElement>(null)
  // The button goes once it has worked, and the keyboard with it: then Escape would no longer close this.
  const undo = async (id: string, from: Element): Promise<void> => { if ((await desk.undo(id)).ok && keyboardIsFree(from)) heading.current?.focus({ preventScroll: true }) }
  const nameOf = (id: string): string => rooms.find((r) => r.id === id)?.name ?? ''
  return (
    <Sheet title="Lead" onClose={onClose} className="lead__sheet">
      <div className="lead__detail"><Choice label="How much detail" value={detail} options={DETAILS} onChange={setDetail} /></div>
      {state.problem !== undefined && <p className="lead__problem" role="alert">{state.problem}</p>}
      {asks.length > 0 && (
        <section aria-label="Needs you">
          <h3>{asks.length === 1 ? 'One thing needs you' : `${asks.length} things need you`}</h3>
          <ul className="lead__asks">
            {asks.slice(0, SHOWN[detail]).map((a) => (
              <li key={`${a.kind}${a.itemId}`}><span>{a.say}</span>{roomId === undefined && <Button look="quiet" onClick={() => { onClose(); go({ level: 'room', roomId: a.roomId }) }}>Go to {nameOf(a.roomId)}</Button>}</li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label="What the lead did">
        <h3 ref={heading} tabIndex={-1}>{deeds.length === 0 ? 'I have done nothing yet' : 'What I did'}</h3>
        {deeds.length === 0 && <p className="lead__quiet">Say what you want done. I plan it, bring in who it needs, and tell you here what I change and why.</p>}
        <ul className="lead__deeds">
          {deeds.slice(0, SHOWN[detail]).map((d) => (
            <li key={d.move.id} data-undone={d.move.undone !== undefined || undefined}>
              <span>{deedLine(d, agentName)}{detail === 'full' && <small>{[roomId === undefined ? d.room.name : '', ago(d.move.at, now)].filter(Boolean).join(', ')}</small>}</span>
              {d.move.undone !== undefined ? <em>{d.move.undone.by === 'you' ? 'You took it back' : 'Taken back'}</em> : <Button aria-label={`Undo: ${deedLine(d, agentName)}`} onClick={(e) => { void undo(d.move.id, e.currentTarget) }}>Undo</Button>}
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="Ask me">
        <h3>Ask me</h3>
        <div className="answer-starters">{STARTERS.map((q) => <Chip key={q} onClick={() => onAsk(q)}>{q}</Chip>)}</div>
      </section>
      {detail === 'full' && <p className="lead__quiet">{cost > 0 ? `My own thinking has cost ${money(cost)}${roomId === undefined ? '' : ' in this room'}.` : 'My own thinking has cost nothing that was reported.'} I never accept work, change your goal or change when to ask you.</p>}
    </Sheet>
  )
}
