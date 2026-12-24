import { ROOM_TEXT_MAX } from '../shared/rooms'
import { outward } from '../shared/outward'
import type { EventRow } from '../shared/run-ledger'
import { readId, type DecideAct, type DecideAsk, type DecideItem, type DecideNo, type DecideReply, type DecideRoom, type DecideShort, type DecideSubject } from '../shared/decide'

/**
 * M1210. THE ONE DOOR for deciding from outside the window, main's half. The
 * menu bar's panel and the phone's server are given a door each (`for`), with
 * the acts that one may do. Nothing else in main accepts, sends back or allows
 * on a person's word.
 *
 * - **An answer is about one version.** `show` gives a key for exactly what it
 *   showed, and `answer` takes only a key. The window compares again and
 *   refuses what has moved.
 * - **A key is good once.** Used again it gives the first answer's result, so a
 *   phone that lost the reply can ask again and nothing happens twice.
 * - **A key belongs to the door it was given to,** and runs out.
 * - **No answer is not a no.** When the window goes quiet after an answer was
 *   sent, it may have gone through. That is said as it is (`quiet`).
 * - **Everything that leaves is scrubbed here,** whole and then cut. A request
 *   that could not be shown whole cannot be allowed: you would be saying yes to
 *   the part you did not see.
 */
export interface DecideDeps {
  /** Null when there is no window that can answer, with why. */
  ask: ((req: DecideAsk, timeoutMs: number) => Promise<DecideReply | null>)
  /** A sentence when nothing can be asked now: the new window is off, or not open. */
  closed: () => string | null
  key: () => string
  now?: () => number
  /** Somebody's answer went through, for the record of what the person decided and from where. */
  record?: (row: DecideRecord) => void
}

export interface DecideRecord { from: string; act: DecideAct; item: DecideItem; itemId?: string }

const DID: Record<DecideAct, string> = { accept: 'Accepted', 'send-back': 'Sent back', 'send-back-plain': 'Sent back', allow: 'Allowed once', deny: 'Denied' }
/** The person's record says where they were: an answer given without the work in front of them is worth telling apart. */
export function decideRow(r: DecideRecord, at: number): EventRow {
  const ask = readId(r.item.id), panelId = ask !== null && 'panelId' in ask ? ask.panelId : undefined
  return {
    kind: 'event', runId: `decide-${r.item.id}`, at, source: 'person', event: panelId === undefined ? 'handoff' : 'permission',
    title: `${DID[r.act]} from ${r.from}: ${r.item.title}`, ...(panelId === undefined ? {} : { panelId, detail: r.item.why }), ...(r.itemId === undefined ? {} : { itemId: r.itemId })
  }
}

type No = { ok: false; no: DecideNo; reason: string }
export type DecideListed = { ok: true; items: DecideItem[]; rooms: DecideRoom[] } | No
export type DecideShown = { ok: true; short: DecideShort; key: string; until: number } | No
/** `no: 'quiet'` is the one that may have gone through all the same. */
export type DecideAnswered = { ok: true; said: string } | No

export interface DecideDoor {
  list(): Promise<DecideListed>
  show(id: string): Promise<DecideShown>
  answer(key: string, act: DecideAct, words?: string): Promise<DecideAnswered>
  /** What waits may have changed: ask again. */
  onChanged(cb: () => void): () => void
}

export interface Decide {
  /** `from` names the place in the person's record: "the menu bar". */
  for(from: string, may: readonly DecideAct[]): DecideDoor
  /** The window says so. */
  changed(): void
}

export const KEY_MS = 10 * 60_000
export const KEYS_MAX = 200
const LIST_MS = 4000
const SHOW_MS = 25_000
/** Accept may commit first, and a repository's own hooks can take minutes. */
const ACCEPT_MS = 5 * 60_000
const ANSWER_MS = 30_000
const TEXT_MAX = 4000
const LINE_MAX = 400
const LIST_MAX = 200
const no = (kind: DecideNo, reason: string): No => ({ ok: false, no: kind, reason: line(reason) })
const QUIET = 'The window did not answer. It may be busy or still starting.'

interface Shown { from: string; item: DecideItem; subject: DecideSubject; can: readonly DecideAct[]; until: number; answered?: Promise<DecideAnswered>; answering?: boolean }

export function createDecide(deps: DecideDeps): Decide {
  const now = deps.now ?? Date.now
  const keys = new Map<string, Shown>()
  const listeners = new Set<() => void>()
  /** Runs out by time, and by number: the oldest go first, but never one whose answer is still on its way. */
  const sweep = (): void => {
    const at = now()
    for (const [k, s] of keys) if (s.until <= at && s.answering !== true) keys.delete(k)
    for (const [k, s] of keys) { if (keys.size < KEYS_MAX) break; if (s.answering !== true) keys.delete(k) }
  }
  const ask = async (req: DecideAsk, ms: number): Promise<DecideReply | null> => {
    try { return await deps.ask(req, ms) } catch { return null }
  }

  const send = async (s: Shown, act: DecideAct, words: string | undefined): Promise<DecideAnswered> => {
    const closed = deps.closed()
    if (closed !== null) return no('closed', closed)
    const r = await ask({ kind: 'answer', id: s.item.id, subject: s.subject, act, ...(words === undefined ? {} : { words }) }, act === 'accept' ? ACCEPT_MS : ANSWER_MS)
    if (r?.kind === 'done') { try { deps.record?.({ from: s.from, act, item: s.item, ...(r.itemId === undefined ? {} : { itemId: r.itemId }) }) } catch (e) { console.error('an answer could not be recorded', e) }
      return { ok: true, said: line(r.said) } }
    if (r?.kind === 'no') return no(r.no, r.reason)
    return no('quiet', 'The window stopped answering, so nobody can say whether this went through. Look at it in the app before you answer again.')
  }

  return {
    changed() { for (const l of [...listeners]) l() },
    for(from, may) {
      return {
        async list() {
          const closed = deps.closed()
          if (closed !== null) return no('closed', closed)
          const r = await ask({ kind: 'list' }, LIST_MS)
          if (r?.kind === 'list') return { ok: true, items: r.items.slice(0, LIST_MAX).map(outItem), rooms: r.rooms.slice(0, LIST_MAX).map((x) => ({ id: x.id, name: line(x.name), goal: line(x.goal), state: line(x.state) })) }
          return r?.kind === 'no' ? no(r.no, r.reason) : no('quiet', QUIET)
        },
        async show(id) {
          const closed = deps.closed()
          if (closed !== null) return no('closed', closed)
          const r = await ask({ kind: 'show', id }, SHOW_MS)
          if (r?.kind !== 'show') return r?.kind === 'no' ? no(r.no, r.reason) : no('quiet', QUIET)
          const short = outShort(r.short, may)
          sweep()
          const key = deps.key(), until = now() + KEY_MS
          keys.set(key, { from, item: short.item, subject: r.subject, can: short.can, until })
          return { ok: true, short, key, until }
        },
        answer(key, act, words) {
          const s = keys.get(key)
          if (s === undefined || s.from !== from || (s.until <= now() && s.answering !== true)) return Promise.resolve(no('old', 'What you were looking at is too old to answer. Open it again.'))
          if (s.answered !== undefined) return s.answered
          if (!s.can.includes(act)) return Promise.resolve(no('refused', 'That cannot be answered from here.'))
          const said = act === 'send-back' ? (words ?? '').trim() : undefined
          if (said === '') return Promise.resolve(no('refused', 'Say what should change.'))
          if (said !== undefined && said.length > ROOM_TEXT_MAX) return Promise.resolve(no('refused', `That is ${said.length - ROOM_TEXT_MAX} ${said.length === ROOM_TEXT_MAX + 1 ? 'letter' : 'letters'} more than the room keeps.`))
          s.answering = true
          s.answered = send(s, act, said)
          // The result is kept for as long again: a reply that was lost is asked for after it was made.
          void s.answered.then((r) => {
            s.until = now() + KEY_MS; s.answering = false
            // Nothing was asked of anybody, so the same press can be made again.
            if (!r.ok && r.no === 'closed') s.answered = undefined
          })
          return s.answered
        },
        onChanged(cb) { listeners.add(cb); return () => { listeners.delete(cb) } }
      }
    }
  }
}

/* ── What leaves ─────────────────────────────────────────────────────────── */

/** Scrubbed whole, then cut, then scrubbed again: a cut can end a run of letters where a pattern looks for an end. */
function out(text: string, max: number): { text: string; whole: boolean } {
  const first = scrub(text)
  if (first.text.length <= max) return { text: first.text, whole: first.redacted === 0 }
  return { text: `${scrub(first.text.slice(0, max)).text}…`, whole: false }
}
/** What a tool is given is shown as JSON, where a line break is `\\n`: its last letter stands against a key that begins the next line, and hides it from a pattern that looks for the start of a word. */
const ESCAPED = /\\(?:u[0-9a-f]{4}|.)/gi, NESTED = /\\{2,}(?:u[0-9a-f]{4}|[nrtbfv])/gi, STOP = '\ue000'
function scrub(text: string): { text: string; redacted: number } {
  const r = outward(text.replaceAll(STOP, '').replace(ESCAPED, (e) => e + STOP), 'a decision')
  // Text inside text inside a request is escaped again: `\\\\nghp_`. Apart from the first pass, which knows a token that begins with an n.
  const again = outward(r.text.replaceAll(STOP, '').replace(NESTED, (e) => e + STOP), 'a decision')
  return { text: again.text.replaceAll(STOP, ''), redacted: r.redacted + again.redacted }
}
const line = (text: string): string => out(text.replace(/\s+/g, ' ').trim(), LINE_MAX).text
const prose = (text: string): string => out(text, TEXT_MAX).text

const outItem = (i: DecideItem): DecideItem => ({
  id: i.id, kind: i.kind, title: line(i.title), why: line(i.why),
  ...(i.who === undefined ? {} : { who: line(i.who) }), ...(i.room === undefined ? {} : { room: { id: i.room.id, name: line(i.room.name) } }), ...(i.since === undefined ? {} : { since: i.since })
})

/** Field by field, so that a field added in the window goes nowhere until it is added here. */
function outShort(s: DecideShort, may: readonly DecideAct[]): DecideShort {
  const action = s.request === undefined ? undefined : out(s.request.action, TEXT_MAX)
  const rest = s.request?.rest === undefined ? undefined : out(s.request.rest, TEXT_MAX)
  const tool = s.request === undefined ? undefined : out(s.request.tool, LINE_MAX)
  const partly = tool?.whole === false || action?.whole === false || rest?.whole === false
  const can = s.can.filter((a) => may.includes(a) && !(partly && a === 'allow'))
  const cannot = partly && s.can.includes('allow') ? 'It cannot all be shown here, so it can only be allowed in the app.' : s.cannot
  return {
    item: outItem(s.item),
    ...(s.standing === undefined ? {} : { standing: line(s.standing) }),
    ...(s.asked === undefined ? {} : { asked: prose(s.asked) }),
    ...(s.changed === undefined ? {} : { changed: { files: s.changed.files, added: s.changed.added, removed: s.changed.removed, ...(s.changed.list === undefined ? {} : { list: s.changed.list.slice(0, LIST_MAX).map((f) => ({ path: line(f.path), added: f.added, removed: f.removed, ...(f.note === undefined ? {} : { note: line(f.note) }) })), ...(s.changed.list.length > LIST_MAX ? { more: s.changed.list.length - LIST_MAX } : {}) }) } }),
    story: s.story.slice(-40).map((h) => ({ did: line(h.did), said: h.said.slice(0, 20).map(prose), saw: h.saw.slice(0, 20).map(line) })),
    checks: s.checks.slice(0, 40).map((c) => ({ command: line(c.command), outcome: c.outcome, onThisChange: c.onThisChange })),
    open: s.open.slice(0, 40).map(line),
    ...(s.costUsd === undefined ? {} : { costUsd: s.costUsd, ...(s.costPartial === true ? { costPartial: true as const } : {}) }),
    ...(s.landing === undefined ? {} : { landing: line(s.landing) }),
    ...(s.request === undefined || action === undefined ? {} : { request: { tool: tool?.text ?? '', action: action.text, ...(rest === undefined ? {} : { rest: rest.text }), risk: s.request.risk } }),
    can,
    ...(cannot === undefined ? {} : { cannot: line(cannot) })
  }
}
