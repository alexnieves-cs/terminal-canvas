import { useEffect, useId, useRef, useState, type JSX } from 'react'
import { Button, LeadLine, Sheet } from '@renderer/eight'
import { lifeOf, RULE_TEXT_MAX, rulesFor, suggestionsOf, type AgentId, type Room, type RoomAct, type RoomNote, type Suggestion } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { remember, takeBack } from './acts'
import { givenTo, lastMattered, offered, taughtBy, type Who } from './words'
import './memory.css'

interface Props { engine: OneEngine; room: Room; rooms: readonly Room[]; name: (agent: AgentId) => string; title: (itemId: string) => string }

/**
 * M1242. What a room has learned: a few lines in its side panel, and the sheet they open. Every rule is a sentence you
 * can change where it stands, with the moment that taught it under it.
 */
export function RoomMemory(props: Props): JSX.Element {
  const [open, setOpen] = useState(false)
  const rules = rulesFor(props.rooms, props.room.id), waiting = suggestionsOf(props.room).length
  return (
    <div className="memory" data-offers={waiting > 0 || undefined}>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <b>What this room has learned</b>
        {[...rules.filter((r) => r.from !== undefined), ...rules.filter((r) => r.from === undefined)].slice(-2).map((r) => <span key={r.note.id}>{r.note.text}</span>)}
        {rules.length > 2 && <small>{`and ${rules.length - 2} more`}</small>}
        {rules.length === 0 && waiting === 0 && <span>Nothing yet. Send work back with a sentence, and it can become a rule.</span>}
        {waiting > 0 && <em>{waiting === 1 ? 'One thing could be a rule' : `${waiting} things could be rules`}</em>}
      </button>
      {open && <Memory {...props} onClose={() => setOpen(false)} />}
    </div>
  )
}

function Memory({ engine, room, rooms, name, title, onClose }: Props & { onClose: () => void }): JSX.Element {
  const [problem, setProblem] = useState<string | null>(null)
  const [did, setDid] = useState<{ said: string; move: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const who: Who = { name, title, now: Date.now() }
  const offers = suggestionsOf(room), rules = rulesFor(rooms, room.id), own = rules.filter((r) => r.from === undefined), lent = rules.filter((r) => r.from !== undefined)
  const notes = room.memory.filter((n) => n.by !== 'you')
  const run = async (done: ReturnType<typeof remember>, said: string | null): Promise<boolean> => {
    setBusy(true)
    try {
      const r = await done
      setProblem(r.problem)
      if (r.problem === null) setDid(said === null || r.move === undefined ? null : { said, move: r.move })
      return r.problem === null
    } finally { setBusy(false) }
  }
  const act = (a: RoomAct, said: string): Promise<boolean> => run(remember(engine, a), said)
  // The row you pressed in can go with what you did. The keyboard stays in the sheet.
  useEffect(() => { if (!busy && document.activeElement === document.body) body.current?.focus({ preventScroll: true }) }, [busy, room])
  const shared = { act, busy, roomId: room.id }
  return (
    <Sheet title="What this room has learned" modal onClose={onClose} actions={did === null ? undefined : <LeadLine onUndo={() => { void run(takeBack(engine, did.move), null) }}>{did.said}</LeadLine>}>
      <div className="memory__all" ref={body} tabIndex={-1} onClickCapture={(e) => {
        // What you press can go, and what comes up in its place is under the second half of a double click.
        if (e.detail > 1 && (e.target as Element).closest('button') !== null) { e.preventDefault(); e.stopPropagation() }
      }}>
        {problem !== null && <p className="memory__problem" role="alert">{problem}</p>}
        {offers.length > 0 && <section aria-label="Could be a rule"><h3>Could be a rule</h3><ul>{offers.map((s) => <Offer key={s.key} {...shared} s={s} why={offered(s, who)} />)}</ul></section>}
        <section aria-label="Rules">
          <h3>Every agent here is given these</h3>
          {own.length > 0 && <ul>{own.map((r) => <Rule key={r.note.id} {...shared} note={r.note} life={lifeOf(rooms, r.note, who.now)} who={who} onGone={(words) => setProblem(`That rule was removed while you were changing it. You had written: ${words}`)} />)}</ul>}
          <Add {...shared} first={own.length === 0} />
        </section>
        {lent.length > 0 && <section aria-label="From other rooms"><h3>From other rooms</h3><ul>{lent.map((r) => <li key={r.note.id}><p>{r.note.text}</p><small>{`It belongs to ${rooms.find((x) => x.id === r.from)?.name ?? 'another room'}. Change it there.`}</small><small>{taughtBy(r.note, who)}</small><small>{[givenTo(lifeOf(rooms, r.note, who.now), who), lastMattered(lifeOf(rooms, r.note, who.now), who)].filter((x) => x !== '').join(' ')}</small></li>)}</ul></section>}
        {notes.length > 0 && (
          <section aria-label="Notes">
            <h3>Notes, not rules</h3>
            <ul>{notes.map((n) => <Note key={n.id} {...shared} note={n} from={n.by === 'lead' ? 'The lead wrote this down. Whoever works here next can be given it as a report, not as a rule.' : n.by === 'import' ? 'It came with this room. No agent is told it.' : `${name(n.by as AgentId)} wrote this down. Whoever works here next can be given it as a report, not as a rule.`} />)}</ul>
          </section>)}
      </div>
    </Sheet>
  )
}

interface Row { act: (a: RoomAct, said: string) => Promise<boolean>; busy: boolean; roomId: string }

/** A sentence in a field that grows with it. Enter keeps it: a rule is one line. */
function Words({ label, value, onChange, onKeep, onDrop, auto }: { label: string; value: string; onChange: (v: string) => void; onKeep: () => void; onDrop?: () => void; auto?: boolean }): JSX.Element {
  const id = useId()
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={2} maxLength={RULE_TEXT_MAX} autoFocus={auto} value={value} onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, ' '))} onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter') { e.preventDefault(); onKeep() }
        if (e.key === 'Escape' && onDrop !== undefined) { e.preventDefault(); e.stopPropagation(); onDrop() }
        // What you were writing stays, and so does the sheet. Pressed again, Escape closes it.
        else if (e.key === 'Escape' && value.trim() !== '') { e.preventDefault(); e.stopPropagation(); e.currentTarget.closest<HTMLElement>('.memory__all')?.focus({ preventScroll: true }) }
      }} />
    </>
  )
}

function Offer({ s, why, act, busy, roomId }: Row & { s: Suggestion; why: string }): JSX.Element {
  // Until you write in it, it is what is suggested now: an agent's wording can come in while you look.
  const [mine, setText] = useState<string | null>(null), text = mine ?? s.text
  const keep = (): void => { if (!busy && text.trim() !== '') void act({ kind: 'learn', roomId, noteId: crypto.randomUUID(), text, key: s.key }, 'It is a rule now.') }
  return (
    <li className="memory__offer">
      <p>{why}</p>
      <Words label={s.cut === true ? 'The rule. What you said is longer than a rule can be, so this is only its beginning' : 'The rule'} value={text} onChange={setText} onKeep={keep} />
      <div className="memory__acts"><Button look="main" disabled={busy || text.trim() === ''} onClick={keep}>Make it a rule</Button><Button disabled={busy} onClick={() => { void act({ kind: 'pass', roomId, key: s.key }, 'It will not be offered again.') }}>Not a rule</Button></div>
    </li>
  )
}

function Rule({ note, life, who, act, busy, roomId, onGone }: Row & { note: RoomNote; life: ReturnType<typeof lifeOf>; who: Who; onGone: (words: string) => void }): JSX.Element {
  const [text, setText] = useState<string | null>(null)
  // What it said when you began: somebody else can change it, or remove it, while you write.
  const from = useRef(note.text), mine = useRef<{ text: string | null; onGone: (words: string) => void }>({ text, onGone })
  mine.current = { text, onGone }
  useEffect(() => () => { const { text: words, onGone: tell } = mine.current; if (words !== null && words.trim() !== '' && words.trim() !== from.current) tell(words.trim()) }, [])
  const row = useRef<HTMLLIElement>(null), wrote = useRef(false)
  // The field goes with what you wrote in it: the keyboard goes back to the button that opened it.
  useEffect(() => { if (text === null && wrote.current) row.current?.querySelector<HTMLElement>('.memory__acts button')?.focus({ preventScroll: true }); wrote.current = text !== null }, [text === null])
  const keep = (): void => {
    if (text === null || busy || text.trim() === '') return
    if (text.trim() === note.text) { setText(null); return }
    void act({ kind: 'learn', roomId, noteId: note.id, text }, 'The rule is changed.').then((ok) => { if (ok) setText(null) })
  }
  const remove = (): void => { void act({ kind: 'forget', roomId, noteId: note.id }, 'The rule is gone.') }
  if (text !== null) return (
    <li ref={row}>
      <Words label="The rule" value={text} onChange={setText} onKeep={keep} onDrop={() => setText(null)} auto />
      {note.text !== from.current && <small role="status">{`It was changed while you were writing. It says now: ${note.text}`}</small>}
      <div className="memory__acts"><Button look="main" disabled={busy || text.trim() === ''} onClick={keep}>Keep it</Button><Button onClick={() => setText(null)}>Cancel</Button></div>
    </li>
  )
  return (
    <li ref={row}>
      <p>{note.text}</p>
      <small>{taughtBy(note, who)}</small>
      <small>{[givenTo(life, who), lastMattered(life, who)].filter((x) => x !== '').join(' ')}</small>
      {life.idle && <div className="memory__idle"><span>Nobody has needed this for a month. Is it still a rule?</span><Button disabled={busy} onClick={() => { void act({ kind: 'keep', roomId, noteId: note.id }, 'It stays.') }}>It stays</Button><Button disabled={busy} onClick={remove}>Remove it</Button></div>}
      <div className="memory__acts">
        <Button look="quiet" disabled={busy} onClick={() => { from.current = note.text; setText(note.text) }}>Change</Button>
        <Button look="quiet" disabled={busy} onClick={() => { void act({ kind: 'share', roomId, noteId: note.id, on: note.everywhere !== true }, note.everywhere === true ? 'Only this room has it now.' : 'Every room has it now.') }}>{note.everywhere === true ? 'Only for this room' : 'For every room too'}</Button>
        {!life.idle && <Button look="quiet" disabled={busy} onClick={remove}>Remove</Button>}
        {note.everywhere === true && <small>Every room has it.</small>}
      </div>
    </li>
  )
}

function Add({ first, act, busy, roomId }: Row & { first: boolean }): JSX.Element {
  const [text, setText] = useState('')
  const add = (): void => { if (!busy && text.trim() !== '') void act({ kind: 'learn', roomId, noteId: crypto.randomUUID(), text }, 'It is a rule now.').then((ok) => { if (ok) setText('') }) }
  return (
    <div className="memory__add">
      <Words label={first ? 'Write the first one, in a sentence' : 'Add one, in a sentence'} value={text} onChange={setText} onKeep={add} />
      {text.trim() !== '' && <div className="memory__acts"><Button look="main" disabled={busy} onClick={add}>Add it</Button></div>}
    </div>
  )
}

function Note({ note, from, act, busy, roomId }: Row & { note: RoomNote; from: string }): JSX.Element {
  const long = note.text.length > RULE_TEXT_MAX
  return (
    <li>
      <p>{note.text}</p><small>{from}</small>
      <div className="memory__acts">
        {!long && <Button look="quiet" disabled={busy} onClick={() => { void act({ kind: 'learn', roomId, noteId: note.id, text: note.text }, 'It is a rule now.') }}>Make it a rule</Button>}
        <Button look="quiet" disabled={busy} onClick={() => { void act({ kind: 'forget', roomId, noteId: note.id }, 'The note is gone.') }}>Remove</Button>
      </div>
    </li>
  )
}
