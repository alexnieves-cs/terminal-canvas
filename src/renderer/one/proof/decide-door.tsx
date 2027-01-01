import { useCallback, useEffect, useRef, useState, type JSX } from 'react'
import { SEND_BACK_PLAIN, readId, type DecideAct, type DecideAsk, type DecideItem, type DecideNo, type DecideReply, type DecideShort, type DecideSubject } from '@shared/decide'
import { approvalRisk } from '@shared/approval-risk'
import { laneMergePlanSentence } from '@shared/lane-merge'
import type { PersistedWorkItem } from '@shared/work-items'
import { busyWith, handoverState, type Room } from '@shared/rooms'
import { sameReviewIdentity, type ReviewIdentity } from '@shared/review-identity'
import { approvalAction } from '@renderer/chat/chat-model'
import { answerRequest } from '@renderer/chat/ChatConversation'
import { getChat, isAnswered, subscribeChat, useApprovals } from '@renderer/chat/chat-store'
import { behindOf, landAccept, planAccept, type AcceptPlan } from '@renderer/decisions/accept-change'
import { openPoints } from '@renderer/decisions/decisions-model'
import { useRoomWaitings } from '@renderer/rules/ask-room'
import { isChatPanel } from '@renderer/panels/panels'
import { onAgentTransition } from '@renderer/session/agent-state-store'
import type { OneEngine } from '../contract'
import { useRooms } from '../use-rooms'
import { decideList } from './decide-list'
import { hopsOf, sendBackProblem } from './hops'
import { recordEvent, recordYourAccept, roomOf } from './record'
import { namerOf, useProof, type Proof } from './use-proof'

/**
 * M1210. THE WINDOW'S HALF of deciding from outside it (`main/decide.ts` has the
 * other). Always mounted, drawing nothing.
 *
 * Nothing is answered from memory. To show a piece of work it is read again
 * from the folder, as the sheet reads it, and to accept one it is read once
 * more: what lands is what was shown, or it is refused as moved. What it does
 * then is the sheet's own code (`landAccept`, `recordEvent`, `answerRequest`).
 *
 * It offers less than the sheet. Work with anything still unproven, a plan, a
 * question and a sign-in are answered in the app.
 */

/** The longest one reading may take. Main waits a little longer than this. */
const READ_MS = 15_000
/** What a reading must stay the same for: the checks are matched to the change just after the change is known. */
const STILL_MS = 300
const TELL_MS = 250
/** An answer that never came back does not close the door for good. Longer than main waits for any. */
const BUSY_MS = 6 * 60_000

const no = (kind: DecideNo, reason: string): DecideReply => ({ kind: 'no', no: kind, reason })
const GONE = no('gone', 'That does not wait for you any more in the workspace that is open.')
const OFF = no('closed', 'The app went from your rooms to the canvas, or back, in the middle of this, before anything was done. Try again.')
const MOVED = no('moved', 'It moved while you were looking, so nothing was done. Open it again to see it as it is now.')

/** One reading of a piece of work. `whole`: everything was read, and the folder still held exactly this. */
interface Reading { proof: Proof; whole: boolean }
interface Job { key: number; itemId: string; done: (r: Reading | null) => void }

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
/** The room's record of it, and what its folder held. */
interface Thing { events: number; last: unknown; change?: ReviewIdentity; /** Its title is the merge's, and its brief is what it was judged by. */ asked?: string }
const thingOf = (room: Room | undefined, itemId: string): Thing => {
  const events = room?.handovers.find((h) => h.itemId === itemId)?.events ?? []
  return { events: events.length, last: events[events.length - 1] ?? null }
}

const askedOf = (item: PersistedWorkItem): string => JSON.stringify([item.title, item.brief ?? '', item.criteria ?? []])

export function DecideDoor({ engine }: { engine: OneEngine }): JSX.Element {
  const rooms = useRooms(engine.rooms)
  const now = useRef({ engine, rooms })
  now.current = { engine, rooms }
  const [jobs, setJobs] = useState<Job[]>([])
  const keys = useRef(0)

  useTell(engine, rooms)

  // Taken away in the middle of a reading, it says so: nothing was done yet, and main would wait for minutes.
  const open = useRef(new Set<(r: Reading | null) => void>()), away = useRef(false)
  useEffect(() => { const all = open.current; away.current = false; return () => { away.current = true; for (const done of [...all]) done(null) } }, [])

  const read = useCallback((itemId: string) => new Promise<Reading | null>((resolve) => {
    if (away.current) { resolve(null); return }
    const key = (keys.current += 1)
    const done = (r: Reading | null): void => { open.current.delete(done); setJobs((k) => k.filter((x) => x.key !== key)); resolve(r) }
    open.current.add(done)
    setJobs((j) => [...j, { key, itemId, done }])
  }), [])

  /** One answer at a time for one thing: two places can be looking at it. */
  const busy = useRef(new Map<string, number>())

  const listed = (id: string): DecideItem | undefined => decideList(now.current.engine, now.current.rooms ?? []).items.find((i) => i.id === id)

  const showAsk = (item: DecideItem, panelId: string, requestId: string): DecideReply => {
    const p = getChat(panelId).snapshot?.pending.find((x) => x.requestId === requestId)
    const short: DecideShort = { item, story: [], checks: [], open: [], can: [] }
    if (p === undefined || item.kind !== 'request') return { kind: 'show', short: { ...short, cannot: item.why }, subject: { thing: '' } }
    const a = approvalAction(p.input)
    // The card in the app has its own line for this, and it can be the very thing that is sent.
    const why = p.input.description, about = why === undefined || why === a.action ? undefined : typeof why === 'string' ? why : JSON.stringify(why, null, 2)
    const rest = [about, a.rest].filter((t) => t !== undefined).join('\n\n')
    return {
      kind: 'show', subject: { thing: JSON.stringify([p.toolName, p.input]) },
      short: { ...short, request: { tool: p.toolName, action: a.action, risk: approvalRisk(p.toolName, p.input), ...(rest === '' ? {} : { rest }) }, can: ['allow', 'deny'] }
    }
  }

  /** The reading, what Accept would do to it, and whether it may be accepted from outside. */
  const look = async (itemId: string): Promise<{ r: Reading; plan?: AcceptPlan; cannot?: string; subject: DecideSubject } | null> => {
    const r = await read(itemId)
    if (r === null) return null
    const { proof } = r, { offer, context, receipt } = proof, open = [...openPoints(receipt), ...proof.missing]
    const thing = JSON.stringify({ ...thingOf(proof.room, itemId), ...(receipt.change === undefined ? {} : { change: receipt.change }), asked: askedOf(proof.item) } satisfies Thing)
    const not = (cannot: string): { r: Reading; cannot: string; subject: DecideSubject } => ({ r, cannot, subject: { thing } })
    if (!offer.offer) return not(`Accept is off: ${offer.reason}.`)
    if (!r.whole || context === undefined || receipt.change === undefined) return not('It could not all be read just now, so it can only be accepted in the app.')
    if (offer.anyway) return not(`${open.length === 1 ? 'One thing is' : `${open.length} things are`} still unproven, so it can only be accepted in the app.`)
    const p = await planAccept(context, receipt.change)
    if ('problem' in p) return not(p.problem)
    const behind = behindOf(p.plan)
    if (behind !== null) return not(`${behind} has commits this was never checked with, so it can only be accepted in the app.`)
    const { into, intoHead, head, uncommitted } = p.plan
    return { r, plan: p.plan, subject: { thing, landing: JSON.stringify([into, intoHead, head, uncommitted === true, open]) } }
  }

  const showWork = async (item: DecideItem, itemId: string): Promise<DecideReply> => {
    const l = await look(itemId)
    if (l === null) return away.current ? OFF : GONE
    const { proof } = l.r, { receipt } = proof, noBack = sendBackProblem(proof.state)
    const can: DecideAct[] = [...(l.plan === undefined ? [] : ['accept' as const]), ...(noBack === null ? ['send-back' as const, 'send-back-plain' as const] : [])]
    const lines = proof.files?.map((f) => ({ path: f.path, added: f.added, removed: f.removed, ...(f.binary ? { note: 'binary' } : f.untracked ? { note: 'new' } : f.renamedFrom === undefined ? {} : { note: `was ${f.renamedFrom}` }) }))
    const { shared: _shared, ...changed } = receipt.changed ?? { files: 0, added: 0, removed: 0 }
    return {
      kind: 'show', subject: l.subject,
      short: {
        item, standing: proof.line.word,
        ...(receipt.asked.brief === undefined ? {} : { asked: receipt.asked.brief }),
        ...(receipt.changed === null ? {} : { changed: { ...changed, ...(lines === undefined ? {} : { list: lines }) } }),
        story: hopsOf(proof.events, receipt.change ?? proof.state.change).map((h) => ({
          did: `${h.agent === undefined ? '' : `${proof.nameOf(h.agent)} `}${h.did}${h.to === undefined ? '' : `, then ${proof.nameOf(h.to)} had it`}${h.earlier ? ' (an earlier version)' : ''}`, said: h.words, saw: h.saw
        })),
        checks: receipt.checks.map((c) => ({ command: c.command, outcome: c.outcome, onThisChange: c.onThisChange })),
        open: [...openPoints(receipt), ...proof.missing],
        ...(receipt.costUsd === undefined ? {} : { costUsd: receipt.costUsd, ...(receipt.costPartial === true ? { costPartial: true as const } : {}) }),
        ...(l.plan === undefined ? {} : { landing: laneMergePlanSentence(l.plan) }),
        can: item.kind === 'work' ? can : [],
        ...(item.kind !== 'work' ? { cannot: 'It stopped, so choose in the app who has it next.' } : l.cannot === undefined && noBack === null ? {} : { cannot: l.cannot ?? `Send back is off: ${noBack}.` })
      }
    }
  }

  const accept = async (itemId: string, subject: DecideSubject): Promise<DecideReply> => {
    // The room it is in now: another workspace can be opened while a commit hook runs.
    const { rooms: client } = now.current.engine
    const l = await look(itemId)
    if (l === null) return away.current ? OFF : GONE
    if (now.current.engine.rooms !== client) return MOVED
    const context = l.r.proof.context
    if (subject.landing === undefined || l.subject.thing !== subject.thing || l.subject.landing !== subject.landing || l.plan === undefined || context === undefined) return MOVED
    const r = await landAccept(l.plan, context, l.r.proof.files, async (merged, change) => {
      const kept = await client.change((rs) => recordYourAccept(rs, itemId, change, merged, Date.now()))
      if (!kept.ok) console.warn(`the room could not record a merge: ${kept.reason}`)
    })
    return r.merged ? { kind: 'done', said: r.said, itemId } : r.moved === true ? no('moved', 'It moved while it was being accepted, so nothing was merged. Open it again to see it as it is now.') : no('refused', r.said)
  }

  const sendBack = async (itemId: string, subject: DecideSubject, words: string): Promise<DecideReply> => {
    const { change, asked: _asked, ...record } = JSON.parse(subject.thing) as Thing
    const lane = now.current.engine.taskContextFor(itemId)?.lanePath
    if (change !== undefined && lane !== undefined && lane !== '') {
      const is = await window.canvas.review.identity({ root: lane, base: change.base }).catch(() => null)
      if (!sameReviewIdentity(is ?? undefined, change)) return MOVED
    }
    let moved = false
    const r = await now.current.engine.rooms.change((rs) => {
      const room = roomOf(rs, itemId)
      moved = !same(thingOf(room, itemId), record)
      if (moved) return { ok: false, reason: '' }
      const problem = sendBackProblem(handoverState(room?.handovers.find((h) => h.itemId === itemId)))
      return problem === null ? recordEvent(rs, itemId, { kind: 'sent-back', at: Date.now(), by: 'you', words }) : { ok: false, reason: `It was not sent back: ${problem}.` }
    })
    return moved ? MOVED : r.ok ? { kind: 'done', said: 'Sent back.', itemId } : no('refused', r.reason)
  }

  const permit = async (panelId: string, requestId: string, subject: DecideSubject, allow: boolean): Promise<DecideReply> => {
    const { snapshot } = getChat(panelId), p = snapshot?.pending.find((x) => x.requestId === requestId)
    if (p === undefined || isAnswered(panelId, requestId)) return no('answered', 'It was answered already.')
    if (JSON.stringify([p.toolName, p.input]) !== subject.thing) return MOVED
    const { engine: e, rooms: rs } = now.current
    const itemId = (rs ?? []).flatMap((r) => r.team.filter((t) => t.panelId === panelId && t.lentTo === undefined).map((t) => busyWith(r, t.agentId))).find((id) => id !== undefined)
    const took = await answerRequest(panelId, snapshot, namerOf(e)(`p:${panelId}`), requestId, allow)
    return took === true ? { kind: 'done', said: allow ? 'Allowed, this once.' : 'Denied.', ...(itemId === undefined ? {} : { itemId }) } : took === false ? no('answered', 'It was answered already.') : no('refused', 'The app could not pass it on, so it still waits.')
  }

  const reply = async (req: DecideAsk): Promise<DecideReply> => {
    if (now.current.rooms === null) return no('closed', 'The rooms are still being read. Try again in a moment.')
    if (req.kind === 'list') return { kind: 'list', ...decideList(now.current.engine, now.current.rooms) }
    const item = listed(req.id), at = readId(req.id)
    if (item === undefined || at === null) return GONE
    if (req.kind === 'show') return 'itemId' in at ? showWork(item, at.itemId) : showAsk(item, at.panelId, at.requestId)
    if (Date.now() - (busy.current.get(req.id) ?? -Infinity) < BUSY_MS) return no('answered', 'Another answer to this is on its way.')
    busy.current.set(req.id, Date.now())
    try {
      if ('itemId' in at) {
        if (item.kind !== 'work') return no('refused', 'That can only be answered in the app.')
        if (req.act === 'accept') return await accept(at.itemId, req.subject)
        if (req.act === 'send-back' && (req.words ?? '').trim() !== '') return await sendBack(at.itemId, req.subject, req.words as string)
        if (req.act === 'send-back-plain') return await sendBack(at.itemId, req.subject, SEND_BACK_PLAIN)
      } else if (item.kind === 'request' && (req.act === 'allow' || req.act === 'deny')) return await permit(at.panelId, at.requestId, req.subject, req.act === 'allow')
      return no('refused', 'That can only be answered in the app.')
    } finally { busy.current.delete(req.id) }
  }
  const answer = useRef(reply)
  answer.current = reply
  useEffect(() => window.canvas.decide?.onAsk((req) => answer.current(req)), [])

  return <>{jobs.map((job) => <OneReading key={job.key} engine={engine} rooms={rooms ?? NONE} job={job} />)}</>
}

const NONE: readonly Room[] = []

function OneReading({ engine, rooms, job }: { engine: OneEngine; rooms: readonly Room[]; job: Job }): JSX.Element | null {
  const item = engine.workItems.find((w) => w.id === job.itemId)
  const gone = item === undefined
  useEffect(() => { if (gone) job.done(null) }, [gone]) // eslint-disable-line react-hooks/exhaustive-deps
  return item === undefined ? null : <Read engine={engine} rooms={rooms} item={item} job={job} />
}

/** Reads it as the sheet does, and is done when all of it is there and the folder still holds that. */
function Read({ engine, rooms, item, job }: { engine: OneEngine; rooms: readonly Room[]; item: PersistedWorkItem; job: Job }): null {
  const [token, setToken] = useState(0)
  const again = useCallback(() => setToken((n) => n + 1), [])
  const proof = useProof(engine, item, rooms, roomOf(rooms, item.id), token, again)
  const last = useRef(proof)
  last.current = proof
  useEffect(() => {
    const late = setTimeout(() => job.done({ proof: last.current, whole: false }), READ_MS)
    return () => clearTimeout(late)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const { receipt, checks, files, context } = proof, change = receipt.change, lane = context?.lanePath
  const there = change !== undefined && checks !== null && files !== null && lane !== undefined && lane !== ''
  // What it costs goes on counting while an agent talks, and is not part of what is decided.
  const said = JSON.stringify([there, receipt, files, proof.events.length, proof.offer], (k, v: unknown) => (k === 'costUsd' || k === 'costPartial' ? undefined : v))
  useEffect(() => {
    if (!there) return undefined
    let live = true, timer: ReturnType<typeof setTimeout> | undefined
    void window.canvas.review.identity({ root: lane, base: change.base }).then((is) => {
      if (!live) return
      if (!sameReviewIdentity(is ?? undefined, change)) { last.current.refresh(); return }
      timer = setTimeout(() => job.done({ proof: last.current, whole: true }), STILL_MS)
    }, () => undefined)
    return () => { live = false; clearTimeout(timer) }
  }, [said, token]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** Mounted with the window and, with the canvas in front, without it. Tells main when the list is another one, and not for each word an agent writes. */
function useTell(engine: OneEngine, rooms: readonly Room[] | null): void {
  const asks = useApprovals(), rules = useRoomWaitings()
  const now = useRef({ engine, rooms })
  now.current = { engine, rooms }
  const last = useRef('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const soon = useCallback(() => {
    timer.current ??= setTimeout(() => {
      timer.current = null
      const { engine: e, rooms: r } = now.current
      if (r === null) return
      const key = JSON.stringify(decideList(e, r))
      if (key === last.current) return
      last.current = key
      window.canvas.decide?.changed()
    }, TELL_MS)
  }, [])
  useEffect(soon, [soon, asks, rules, rooms, engine.workItems, engine.panels, engine.teammates])
  // A chat too: you taking one over makes what it asks yours.
  const chats = engine.panels.filter(isChatPanel).map((p) => p.rect.id).join('\n')
  useEffect(() => {
    const off = [onAgentTransition(soon), engine.registry.subscribe(soon), ...(chats === '' ? [] : chats.split('\n').map((id) => subscribeChat(id, soon)))]
    return () => { for (const stop of off) stop() }
  }, [soon, engine.registry, chats])
  // The new window was turned off: nothing waits here any more, and main says why.
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); timer.current = null; window.canvas.decide?.changed() }, [])
}
