import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type JSX, type KeyboardEvent, type RefObject } from 'react'
import { ROOM_TEXT_MAX, handoverBegun, handoverState, type AgentId, type Room } from '@shared/rooms'
import { openComments } from '@shared/review-comments'
import type { PersistedWorkItem } from '@shared/work-items'
import { Button, Sheet } from '@renderer/eight'
import { isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import { panelName } from '@renderer/palette/panel-name'
import { ReceiptView } from '@renderer/decisions/ReceiptView'
import { openPoints } from '@renderer/decisions/decisions-model'
import { useDecisionAccept } from '@renderer/decisions/useDecisionAccept'
import { notifyRefused } from '@renderer/shell/toast'
import { useLedgerRows, useReceipt } from '@renderer/decisions/useReceipt'
import { RuleNote } from '@renderer/rules/RuleNote'
import { useRoomWaiting } from '@renderer/rules/ask-room'
import { outOf, type OneEngine, type PartProps } from '../contract'
import { useRooms } from '../use-rooms'
import { recordEvent, recordYourAccept } from './record'
import { Story } from './Story'
import { hopsOf, leftWords, offerOf, sendBackProblem, standing, stepsLeft } from './hops'
import { commentsThatFit } from './send-back'
import { Walk } from './Walk'
import { pricedFor } from './steps'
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
  return item === undefined
    ? <Level title="This work is gone" onClose={close}><p>The task was removed, and its receipt with it.</p></Level>
    : <Proof key={item.id} engine={engine} item={item} rooms={rooms ?? NO_ROOMS} room={room} close={close} shown={shown} />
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
/** What you had typed to send back, by task, for when the sheet closes under it. */
const drafts = new Map<string, string>()
/** Why it did not merge, when that was only known after you had closed it. */
const late = new Map<string, string>()

/** Enter held down from the card that opened this would press Accept, and then the Accept that confirms it. */
const once = (e: KeyboardEvent): void => { if (e.repeat) e.preventDefault() }

/** Whether the keyboard is this sheet's to move: in it, or with the camera or nobody. Not when the person is writing to the lead. */
const holds = (sheet: HTMLElement | null): boolean => { const has = document.activeElement; return sheet !== null && (has === null || has.contains(sheet) || sheet.contains(has)) }

function Proof({ engine, item, rooms, room, close, shown }: { engine: OneEngine; item: PersistedWorkItem; rooms: readonly Room[]; room: Room | undefined; close: () => void; shown: boolean }): JSX.Element {
  const [token, setToken] = useState(0)
  const again = useCallback(() => setToken((n) => n + 1), [])
  const context = engine.taskContextFor(item.id)

  const handover = room?.handovers.find((h) => h.itemId === item.id)
  const events = useMemo(() => handover?.events ?? [], [handover])
  const state = useMemo(() => handoverState(handover), [handover])

  const nameOf = useCallback((agent: AgentId): string => {
    const mate = engine.teammates?.find((t) => agent === `t:${t.id}`)?.name
    if (agent.startsWith('t:')) return mate ?? 'An agent that has gone'
    const panel = engine.panels.find((p) => p.rect.id === agent.slice(2))
    return panel === undefined ? 'An agent that has gone' : panelName(panel)
  }, [engine.panels, engine.teammates])

  // Everybody who had it: whose cost is this piece's, whose is spread over more, and who has none to read.
  const chats = engine.panels.filter(isChatPanel).map((p) => p.rect.id).join('\n')
  const priced = useMemo(() => pricedFor(rooms, events, item.id, new Set(chats.split('\n'))), [rooms, events, item.id, chats])
  const unpriced = useMemo(() => priced.silent.map((a) => ({ name: nameOf(a), tool: '' })), [priced, nameOf])
  const members = engine.taskMemberships(engine.panels, [item])[0]?.members.map((m) => m.panelId) ?? []
  const rows = useLedgerRows(engine.panels.filter(isTerminalPanel).map((p) => p.rect.id), token)
  const { receipt, checks, files, refresh } = useReceipt({ item, handoff: context?.handoff, context, memberIds: [...members, ...priced.ours], sharedIds: priced.shared, unpriced, panels: engine.panels, rows, token, onRefresh: again })

  // The lane is read when this opens and when you come back to it: nothing else says a terminal has edited it.
  const reread = useRef(refresh)
  reread.current = refresh
  useEffect(() => {
    const read = (): void => reread.current()
    read()
    window.addEventListener('focus', read)
    return () => window.removeEventListener('focus', read)
  }, [])

  const accepted = receipt.verdict === 'accepted'
  const left = stepsLeft(events, state, receipt.change)
  const missing = room === undefined ? [] : leftWords(left, accepted)
  const waiting = useRoomWaiting(item.id)
  const line = standing(receipt, state, handoverBegun(handover), left, room === undefined || room.rule === 'ask' || waiting?.yours === true, room !== undefined)
  const offer = offerOf(receipt, state, left)

  const sheet = useRef<HTMLElement | null>(null)
  const [landed, setLanded] = useState<string | null>(null)
  const [before, setBefore] = useState(() => late.get(item.id) ?? null)
  // Read once it is in front of you: a pinch that is let go draws it and takes it away again.
  useEffect(() => { if (shown) late.delete(item.id) }, [item.id, shown])
  const tellLate = (said: string): void => { late.set(item.id, said); notifyRefused(`${item.title} was not accepted`, said) }
  const accept = useDecisionAccept({
    context, receipt, files, refresh, onLanded: setLanded,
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
  // Taken while drawing: an effect can run after the second press. A plan that came on the way here can be read from when it is here.
  const readable = planned && shown
  const drawn = useRef({ readable, at: 0 })
  if (drawn.current.readable !== readable) drawn.current = { readable, at: performance.now() }
  const confirm = (): void => { if (readable && performance.now() - drawn.current.at > READ_MS) accept.confirm() }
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

  const stopped = room !== undefined && !accepted && noBack !== null && (state.blocked !== undefined || state.stuck) ? `Send back is off: ${noBack}.` : null
  const note = accept.outcome === null ? landed ?? (accepted ? null : before) ?? stopped : room !== undefined && noBack !== null ? `${accept.outcome} Send back is off: ${noBack}.` : accept.outcome
  const open = [...openPoints(receipt), ...missing].length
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
          <p className="proof__note" data-proof-plan>{accept.armed}{accept.behind === null ? '' : ` ${accept.behind} has commits this was never checked with, so nothing has checked the two together.`}{offer.offer && offer.anyway ? ` ${open === 1 ? 'One thing listed above is' : `${open} things listed above are`} still unproven.` : ''}</p>
          <Button big disabled={accept.busy} onClick={accept.cancel}>Cancel</Button>
          <Button big ref={main} look={anyway ? 'soft' : 'main'} data-proof-confirm={anyway ? 'anyway' : 'proven'} disabled={accept.busy} onKeyDown={once} onClick={confirm}>{accept.busy ? 'Accepting…' : anyway ? 'Accept anyway' : 'Accept'}</Button>
        </>
      ) : (
        <>
          {!accepted && !offer.offer && note === null && <p className="proof__note">Accept is off: {offer.reason}.</p>}
          {receipt.change !== undefined && <span className="proof__change" title="The first letters of what the change is. Any edit gives it another.">Change {receipt.change.content.slice(0, 7)}</span>}
          <Button big ref={accepted ? main : undefined} onClick={close}>{accepted ? 'Close' : 'Later'}</Button>
          {!accepted && room !== undefined && <Button big data-proof-send-back disabled={noBack !== null || accept.busy} title={noBack === null ? undefined : `Not now: ${noBack}`} onClick={() => setSending(true)}>Send back</Button>}
          {!accepted && <Button big ref={main} look={offer.offer && !offer.anyway ? 'main' : 'soft'} data-proof-accept={offer.offer ? (offer.anyway ? 'anyway' : 'proven') : 'blocked'} disabled={!offer.offer || accept.busy} title={offer.offer ? 'See exactly what will be merged, then confirm' : offer.reason} onKeyDown={once} onClick={() => { setBefore(null); accept.arm() }}>
            {accept.busy ? 'Reading…' : offer.offer && offer.anyway ? 'Accept anyway' : 'Accept'}
          </Button>}
        </>
      )}
    </>
  )

  return (
    <Level title={item.title} onClose={close} actions={actions}>
      <div ref={(el) => { sheet.current = el?.closest<HTMLElement>('.z8-sheet') ?? null }} data-proof={item.id} data-proof-verdict={receipt.verdict} data-proof-stage={state.stage}>
        <p className="proof__standing" data-mark={line.mark} role="status">{line.word}</p>
        <RuleNote item={item} noSettings />
        {!accepted && waiting !== null && <p className="rule-note" data-proof-waiting>The room's rule has not accepted this: {waiting.reason}.</p>}
        <Walk events={events} nameOf={nameOf} root={context?.lanePath} />
        <ReceiptView receipt={receipt} checks={checks} files={files} {...(context === undefined ? {} : { context })} onChecksStarted={refresh} missing={missing}
          {...(room === undefined ? {} : { story: <Story hops={hopsOf(events, receipt.change ?? state.change)} nameOf={nameOf} /> })} />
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
