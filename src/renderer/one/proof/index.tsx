import { outward } from '@shared/outward'
import { useCallback, useEffect, useRef, useState, type ComponentProps, type CSSProperties, type JSX, type KeyboardEvent, type RefObject } from 'react'
import { ROOM_TEXT_MAX, standingEvents, type Room } from '@shared/rooms'
import { openComments } from '@shared/review-comments'
import type { PersistedWorkItem } from '@shared/work-items'
import { Button, Sheet } from '@renderer/eight'
import { ReceiptView, type Drawn } from '@renderer/decisions/ReceiptView'
import { openPoints } from '@renderer/decisions/decisions-model'
import { useDecisionAccept } from '@renderer/decisions/useDecisionAccept'
import { notifyRefused } from '@renderer/shell/toast'
import { RuleNote } from '@renderer/rules/RuleNote'
import { outOf, type OneEngine, type PartProps } from '../contract'
import { useRooms } from '../use-rooms'
import { recordEvent, recordYourAccept } from './record'
import { Story } from './Story'
import { nextIn } from './decide-list'
import { hopsOf, sendBackProblem, trustOf } from './hops'
import { commentsThatFit } from './send-back'
import { DepthRoom } from '../depth'
import { MadeCheck, MadeFile } from './Made'
import { Walk } from './Walk'
import { useProof } from './use-proof'
import './proof.css'

/**
 * M1141. THE PROOF: a finished piece of work, unfolded into its receipt.
 *
 * It decides nothing of its own. What changed, what was checked and what is
 * unproven are `receiptOf`'s, what happened between the agents is the room's
 * record, and Accept is the door Decisions uses (`useDecisionAccept`), with
 * every refusal it has. What this adds is that all three are on one sheet, and
 * that an answer given here is written into the room.
 *
 * It is a level, not a dialog: the camera brings it here and takes it away, and
 * the way out and the lead's prompt bar stay in reach round it.
 */
export default function ProofPart({ engine, place, go, shown }: PartProps): JSX.Element | null {
  const rooms = useRooms(engine.rooms)
  if (place.level !== 'proof') return null
  const item = engine.workItems.find((w) => w.id === place.itemId)
  const room = rooms?.find((r) => r.id === place.roomId)
  const close = (): void => go(outOf(place))
  const open = (itemId: string): void => go({ level: 'proof', roomId: place.roomId, itemId })
  return item === undefined
    ? <Level title="This work is gone" onClose={close}><p>The task was removed, and its receipt with it.</p></Level>
    : <Proof key={item.id} engine={engine} item={item} rooms={rooms ?? NO_ROOMS} room={room} close={close} open={open} shown={shown} />
}

/** A sheet takes the keyboard as it is drawn. Out of the hands of somebody writing outside the levels, to the lead, it is given back. */
function Level(props: Omit<ComponentProps<typeof Sheet>, 'className'>): JSX.Element {
  const [had] = useState(() => document.activeElement)
  useEffect(() => { if (had instanceof HTMLElement && had.isConnected && had.closest('.one') !== null && !had.matches('.one') && had.closest('.one-stage') === null && had !== document.activeElement) had.focus({ preventScroll: true }) }, [had])
  return <Sheet {...props} className="proof" />
}

const NO_ROOMS: readonly Room[] = []
/** Longer than a double click, shorter than reading the sentence. */
const READ_MS = 600
/** Whether what stands there has been there long enough to be read. It is drawn from the same answer the press gets, so a button that looks ready is. */
function useRead(what: string | null): boolean {
  const [read, setRead] = useState<string | null>(null)
  useEffect(() => {
    setRead(null)
    if (what === null) return undefined
    const late = setTimeout(() => setRead(what), READ_MS)
    return () => clearTimeout(late)
  }, [what])
  return what !== null && read === what
}
/** Not ready yet: it fills up, and keeps the keyboard, which a button that is off would lose. */
const filling = (ready: boolean): { 'aria-disabled'?: true; 'data-proof-filling'?: true; style?: CSSProperties } => (ready ? {} : { 'aria-disabled': true, 'data-proof-filling': true, style: { animationDuration: `${READ_MS}ms` } })
/** Long enough to see that it was accepted. */
const OUT_MS = 700
/** What you had typed to send back, by task, for when the sheet closes under it. */
const drafts = new Map<string, string>()
/** Why it did not merge, when that was only known after you had closed it. */
const late = new Map<string, string>()

/** Enter held down from the card that opened this would press Accept, and then the Accept that confirms it. */
const once = (e: KeyboardEvent): void => { if (e.repeat) e.preventDefault() }

/** Whether the keyboard is this sheet's to move: in it, or with the camera or nobody. Not when the person is writing to the lead. */
const holds = (sheet: HTMLElement | null): boolean => { const has = document.activeElement; return sheet !== null && (has === null || has.contains(sheet) || sheet.contains(has)) }

function Proof({ engine, item, rooms, room, close, open: openNext, shown }: { engine: OneEngine; item: PersistedWorkItem; rooms: readonly Room[]; room: Room | undefined; close: () => void; open: (itemId: string) => void; shown: boolean }): JSX.Element {
  const [token, setToken] = useState(0)
  const again = useCallback(() => setToken((n) => n + 1), [])
  const { receipt, checks, files, refresh, context, events, state, missing, waiting, line, offer, accepted, nameOf } = useProof(engine, item, rooms, room, token, again)

  // What the first version of it was counted from: the branch it lands on moves on, and the work began there.
  const began = events.flatMap((e) => ('change' in e && e.change !== undefined ? [e.change.base] : []))[0]
  const sheet = useRef<HTMLElement | null>(null)
  const [landed, setLanded] = useState<{ said: string; mind: boolean } | null>(null)
  const [before, setBefore] = useState(() => late.get(item.id) ?? null)
  // Read once it is in front of you: a pinch that is let go draws it and takes it away again.
  useEffect(() => { if (shown) late.delete(item.id) }, [item.id, shown])
  const tellLate = (said: string): void => { late.set(item.id, said); notifyRefused(`${item.title} was not accepted`, said) }
  const accept = useDecisionAccept({
    context, receipt, files, refresh, onLanded: (said, mind) => setLanded({ said, mind }),
    onLate: tellLate,
    onMerged: async (r, change) => {
      if (room === undefined) return
      const kept = await engine.rooms.change((rs) => recordYourAccept(rs, item.id, change, r, Date.now()))
      if (!kept.ok) console.warn(`the room could not record a merge: ${kept.reason}`)
    }
  })
  // A comment can be added while the room is saving.
  const now = useRef(item)
  now.current = item
  const [sending, setSending] = useState(false)
  const noBack = sendBackProblem(state)
  // Said while the camera was taking it away, or a moment before: nobody read it here.
  const unread = useRef<(() => void) | null>(null)
  const [seen, setSeen] = useState<string | null>(null)
  useEffect(() => {
    const said = accept.outcome
    if (said === null) setSeen(null)
    unread.current = said === null || said === seen ? null : () => tellLate(said)
    if (said === null || !shown) return undefined
    const read = setTimeout(() => setSeen(said), READ_MS)
    return () => clearTimeout(read)
  }, [accept.outcome, seen, shown]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => unread.current?.(), [])
  const resting = useRef(shown)
  resting.current = shown
  // The button that confirms stands where the first one was. A second press that was already on its way has not read the plan.
  const planned = accept.armed !== null && offer.offer && !accepted
  const open = [...openPoints(receipt), ...missing].length
  const unproven = planned && offer.anyway
  const plan = !planned ? '' : `${accept.armed}${accept.behind === null ? '' : ` ${accept.behind} has commits this was never checked with, so nothing has checked the two together.`}${unproven ? ` ${open === 1 ? 'One thing listed above is' : `${open} things listed above are`} still unproven.` : ''}`
  // A plan that came on the way here can be read from when it is here, and one that changed while it stood there has to be read again.
  const ready = useRead(planned && shown ? plan : null)
  const confirm = (): void => { if (ready) accept.confirm() }
  // Dropped, or accepted by the rule, while the plan was open.
  useEffect(() => { if (accept.armed !== null && !planned) accept.cancel() }, [accept.armed !== null, planned]) // eslint-disable-line react-hooks/exhaustive-deps
  const main = useRef<HTMLButtonElement>(null)
  // The press is where the eye and the keyboard go next: to confirm it, or away once it has landed.
  // A button that was off while it was busy has lost the keyboard, and Escape with it, so it is given back.
  // While it is busy the sheet has it.
  useEffect(() => {
    if (!shown || sending || !holds(sheet.current)) return
    if (!accept.busy) main.current?.focus({ preventScroll: true })
    // The button that was just turned off still says it has the keyboard, for a moment.
    if (accept.busy || document.activeElement === null || document.activeElement === document.body) sheet.current?.focus({ preventScroll: true })
  }, [planned, accepted, accept.busy, sending, shown]) // eslint-disable-line react-hooks/exhaustive-deps

  // Accepted here, and there is more to decide: it stays and offers that. Otherwise it goes out to the room by itself, unless there is something to read or you are still busy with it.
  const next = landed === null || room === undefined ? null : nextIn(engine, rooms, room.id, item.id)
  // It comes in where another button was, and a press meant for that one has not read it.
  const showing = accepted && next !== null ? next.itemId : null
  const offered = useRead(shown ? showing : null)
  const [stay, setStay] = useState(false)
  const out = useRef(close)
  out.current = close
  const leaves = landed !== null && !landed.mind && accepted && shown && next === null && !stay && room !== undefined
  useEffect(() => {
    if (!leaves) return undefined
    const el = sheet.current, keep = (): void => setStay(true)
    el?.addEventListener('pointerdown', keep)
    el?.addEventListener('keydown', keep)
    el?.addEventListener('wheel', keep, { passive: true })
    const t = setTimeout(() => out.current(), OUT_MS)
    return () => { clearTimeout(t); el?.removeEventListener('pointerdown', keep); el?.removeEventListener('keydown', keep); el?.removeEventListener('wheel', keep) }
  }, [leaves])

  const stopped = room !== undefined && !accepted && noBack !== null && (state.blocked !== undefined || state.stuck) ? `Send back is off: ${noBack}.` : null
  const note = accept.outcome === null ? landed?.said ?? (accepted ? null : before) ?? stopped : room !== undefined && noBack !== null ? `${accept.outcome} Send back is off: ${noBack}.` : accept.outcome
  const anyway = accept.behind !== null || (offer.offer && offer.anyway)
  const actions = sending ? (
    <SendBack item={item} resting={resting} onCancel={() => setSending(false)} onSend={async (words, commented) => {
      const r = await engine.rooms.change((rs) => recordEvent(rs, item.id, { kind: 'sent-back', at: Date.now(), by: 'you', words }))
      if (!r.ok) return r.reason
      drafts.delete(item.id)
      const at = Date.now()
      if (commented.length > 0) context?.onComments?.(item.id, (now.current.comments ?? []).map((c) => (commented.includes(c.id) ? { ...c, sentAt: at } : c)))
      return null
    }} onSent={() => { setSending(false); if (resting.current) close() }} />
  ) : (
    <>
      {note !== null && <p className="proof__note" role="status" data-proof-outcome>{note}</p>}
      {planned ? (
        <>
          <p className="proof__note" data-proof-plan>{plan}</p>
          <Button big disabled={accept.busy} onClick={accept.cancel}>Cancel</Button>
          <Button big ref={main} look={anyway ? 'soft' : 'main'} data-proof-confirm={anyway ? 'anyway' : 'proven'} disabled={accept.busy} {...filling(ready || accept.busy)} onKeyDown={once} onClick={confirm}>{accept.busy ? 'Accepting…' : anyway ? 'Accept anyway' : 'Accept'}</Button>
        </>
      ) : (
        <>
          {!accepted && !offer.offer && note === null && <p className="proof__note">Accept is off: {offer.reason}.</p>}
          {receipt.change !== undefined && <span className="proof__change" title="The first letters of what the change is. Any edit gives it another.">Change {receipt.change.content.slice(0, 7)}</span>}
          <Button big ref={accepted && next === null ? main : undefined} onClick={close}>{accepted ? 'Close' : 'Later'}</Button>
          {accepted && next !== null && <Button big ref={main} look="main" className="proof__next" data-proof-next={next.itemId} {...filling(offered)} onKeyDown={once} onClick={() => { if (offered) openNext(next.itemId) }}>Next: {outward(next.title, 'a title').text}</Button>}
          {!accepted && room !== undefined && <Button big data-proof-send-back disabled={noBack !== null || accept.busy} title={noBack === null ? undefined : `Not now: ${noBack}`} onClick={() => setSending(true)}>Send back</Button>}
          {!accepted && <Button big ref={main} look={offer.offer && !offer.anyway ? 'main' : 'soft'} data-proof-accept={offer.offer ? (offer.anyway ? 'anyway' : 'proven') : 'blocked'} disabled={!offer.offer || accept.busy} title={offer.offer ? 'See exactly what will be merged, then confirm' : offer.reason} onKeyDown={once} onClick={() => { setBefore(null); accept.arm() }}>
            {accept.busy ? 'Reading…' : offer.offer && offer.anyway ? 'Accept anyway' : 'Accept'}
          </Button>}
        </>
      )}
    </>
  )

  // What it is remembered by is written on the page too.
  const made = (kind: string, name: string): string => `proof:${item.id}:${kind}:${outward(name, 'a name').text}`
  const draw: Drawn = {
    file: (f, base, root, plain) => <MadeFile id={made('file', f.path)} file={f} base={base} root={root} now={receipt.change?.content ?? ''} plain={plain} />,
    check: (c, row) => <MadeCheck id={made('check', c.command)} command={c.command} outcome={c.outcome} outputId={c.outputId} subject={item.title} row={row} />
  }
  const hops = hopsOf(events, receipt.change ?? state.change)
  const trust = trustOf(receipt, hopsOf(standingEvents(events), receipt.change ?? state.change), nameOf, room !== undefined, checks === null)
  return (
    <Level title={outward(item.title, 'a title').text} onClose={close} actions={actions}>
      <div ref={(el) => { sheet.current = el?.closest<HTMLElement>('.z8-sheet') ?? null }} data-proof={item.id} data-proof-verdict={receipt.verdict} data-proof-stage={state.stage}>
        {receipt.asked.brief !== undefined && <p className="proof__asked">{outward(receipt.asked.brief, 'what was asked').text}</p>}
        <p className="proof__standing" data-mark={line.mark} role="status">{line.word}</p>
        <ul className="proof__trust" aria-label="Why it can be trusted">
          {receipt.changed !== null && <li>{receipt.changed.files} file{receipt.changed.files === 1 ? '' : 's'} <b data-sign="add">+{receipt.changed.added}</b> <b data-sign="del">−{receipt.changed.removed}</b></li>}
          {trust.map((t) => <li key={t.said} data-mark={t.mark}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d={t.mark === 'done' ? 'M3.5 8.500l3 3 6-7' : t.mark === 'fail' ? 'M4 4l8 8M12 4l-8 8' : 'M13 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0z'} /></svg>{t.said}</li>)}
        </ul>
        <RuleNote item={item} noSettings />
        {!accepted && waiting !== null && <p className="rule-note" data-proof-waiting>The room's rule has not accepted this: {waiting.reason}.</p>}
        <Walk itemId={item.id} events={events} nameOf={nameOf} root={context?.lanePath} base={began ?? receipt.change?.base} merged={state.accepted?.merged.sha ?? item.merged?.sha} />
        {/* How far each is open is remembered with the room it is in. */}
        <DepthRoom id={room?.id ?? ''}><ReceiptView receipt={receipt} checks={checks} files={files} {...(context === undefined ? {} : { context })} onChecksStarted={refresh} missing={missing} told={receipt.asked.brief !== undefined} draw={draw}
          {...(room === undefined ? {} : { story: <Story hops={hops} nameOf={nameOf} /> })} /></DepthRoom>
      </div>
    </Level>
  )
}

/** Your words go in the room's record, and its runner hands them to whoever builds it again. The line comments you have not sent go with them. */
function SendBack({ item, resting, onCancel, onSend, onSent }: { item: PersistedWorkItem; resting: RefObject<boolean>; onCancel: () => void; onSent: () => void; onSend: (words: string, commented: readonly string[]) => Promise<string | null> }): JSX.Element {
  const [words, setText] = useState(() => drafts.get(item.id) ?? '')
  const setWords = (w: string): void => { drafts.set(item.id, w); setText(w) }
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])
  const all = openComments(item.comments ?? []).filter((c) => c.sentAt === undefined)
  const { comments, points } = commentsThatFit(item.title, all, words.trim())
  const stay = all.length - comments.length
  const whole = [words.trim(), points].filter((s) => s !== '').join('\n\n')
  const over = whole.length - ROOM_TEXT_MAX
  const long = over > 0
  const form = useRef<HTMLFormElement>(null)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  const send = (): void => {
    if (whole === '' || long || busy) return
    setBusy(true)
    form.current?.closest<HTMLElement>('.z8-sheet')?.focus({ preventScroll: true })
    void onSend(whole, comments.map((c) => c.id)).catch((e: unknown) => `It was not sent back: ${String(e)}`).then((refused) => {
      // Closed while it was being saved, or on its way out: what is open now is something else, and stays.
      if (refused !== null && (!here.current || !resting.current)) notifyRefused(`${item.title} was not sent back`, refused)
      if (!here.current) return
      if (refused === null) onSent()
      else { setBusy(false); setNote(refused); if (holds(form.current)) box.current?.focus({ preventScroll: true }) }
    })
  }
  return (
    <form ref={form} className="proof__back" data-proof-back onSubmit={(e) => { e.preventDefault(); send() }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); onCancel() } }}>
      <label htmlFor="proof-words">What should change?</label>
      <textarea id="proof-words" ref={box} rows={3} value={words} onChange={(e) => setWords(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); send() } }} />
      {points !== '' && <details><summary>Goes with it: {comments.length === 1 ? 'the comment' : `${comments.length} comments`} you left on the lines</summary><pre>{points}</pre></details>}
      {stay > 0 && <p className="proof__note" data-proof-stay>{stay === 1 ? 'One comment does' : `${stay} comments do`} not fit in one message. {stay === 1 ? 'It stays' : 'They stay'} on the lines, unsent.{whole === '' ? ' Say here what should change.' : ''}</p>}
      {(note !== null || long) && <p className="proof__note" role="status">{note ?? `That is ${over} ${over === 1 ? 'letter' : 'letters'} more than the room keeps.`}</p>}
      <div>
        <Button big onClick={onCancel}>Cancel</Button>
        <Button big look="main" type="submit" data-proof-send disabled={busy || whole === '' || long}>{busy ? 'Sending…' : 'Send back'}</Button>
      </div>
    </form>
  )
}
