import { applyAgentEvent, emptyAgent, type AgentEvent, type AgentRecord } from '@shared/world-events'

/**
 * The feed's memory (M425): every event the store accepted, in arrival order,
 * so the back of the window can be wound to any moment of the last hour.
 *
 * Plain functions over the journal; the store keeps the journal and the
 * cursor. A record "as of t" is the SAME reducer the live store runs
 * (`applyAgentEvent`) folded over the journal up to t, so the past cannot
 * disagree with what was showing at the time.
 *
 * Its limits, said once: the journal starts when this window loaded (the store
 * connects at module scope in main.tsx) and holds `JOURNAL_MAX_AGE_MS` /
 * `JOURNAL_MAX` at most. Older than that, the run ledger and the transcript
 * are the record.
 */

/**
 * One journal line: the event, and WHEN THE ROOM GOT IT. Replay runs on
 * arrival, not on the event's own `ts`: the past room is what the room showed
 * at the time, and two sources' clocks (main's feed, the board's own posts, a
 * relay) need not agree — folding by `ts` let one early-stamped arrival hold
 * back every event after it.
 */
export interface JournalEntry {
  at: number
  event: AgentEvent
}

export const JOURNAL_MAX = 8000
export const JOURNAL_MAX_AGE_MS = 60 * 60_000

/** The journal with what is too old or too many dropped from the front. Returns the SAME array when nothing goes. */
export function trimJournal(journal: JournalEntry[], now: number, max: number = JOURNAL_MAX, maxAge: number = JOURNAL_MAX_AGE_MS): JournalEntry[] {
  let drop = Math.max(0, journal.length - max)
  while (drop < journal.length && now - journal[drop]!.at > maxAge) drop++
  return drop === 0 ? journal : journal.slice(drop)
}

/** A fold of the journal up to some time: the records, the first-seen order, and how far it has read. */
export interface Fold {
  at: number
  /** Index of the first journal event NOT yet folded. */
  next: number
  records: Map<string, AgentRecord>
  ids: string[]
}

export function emptyFold(): Fold {
  return { at: -Infinity, next: 0, records: new Map(), ids: [] }
}

/**
 * The room as of `t`. Forward from `prev` when `t` is not earlier than where
 * it stands (a playing scrubber moves forward sixty times a second, and a
 * re-fold from the start each frame would read the whole hour each time);
 * from the start when it is. Arrival times only rise, so the fold reads the
 * journal in order and stops at the first line that arrived after `t`.
 */
export function foldTo(journal: readonly JournalEntry[], t: number, prev: Fold = emptyFold()): Fold {
  const start = t >= prev.at && prev.next <= journal.length ? prev : emptyFold()
  const records = start === prev ? new Map(prev.records) : new Map<string, AgentRecord>()
  const ids = start === prev ? [...prev.ids] : []
  let next = start.next
  while (next < journal.length && journal[next]!.at <= t) {
    const event = journal[next]!.event
    const before = records.get(event.agentId)
    if (before === undefined) ids.push(event.agentId)
    records.set(event.agentId, applyAgentEvent(before ?? emptyAgent(event.agentId), event))
    next++
  }
  return { at: t, next, records, ids }
}
