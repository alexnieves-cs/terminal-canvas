import { handoverState, standingEvents, type AgentId, type HandoverEvent, type Room, type WaitingItem } from '@shared/rooms'
import type { Mark } from '@renderer/eight/palette'

/**
 * M1281. WHAT CAN HAPPEN, and how it is found in what the app wrote down.
 *
 * A moment is only ever the difference between two readings of the record: what was there when the window
 * opened is not news, so nothing of last night is played. No other part has to say that something
 * happened. It writes the room's record, which it does anyway, and this hears it.
 *
 * Pure: `verify-one-feel.cjs` runs it in plain node.
 */
export type MomentKind = 'handed' | 'broken' | 'fixed' | 'read' | 'needs-you' | 'accepted' | 'failed' | 'hired' | 'lent'

export interface Moment {
  kind: MomentKind
  roomId: string
  at: number
  /** The one it is about: who broke it, who read it, who was hired, who asks. */
  agent?: AgentId
  /** Handed over: who had it. Absent, the lead gave it out. */
  from?: AgentId
  itemId?: string
  /** What the one it was handed to is to do with it. */
  work?: Mark
  /** Lent: where to. */
  toRoom?: string
  /** Accepted: who said yes. */
  by?: 'you' | 'rule' | 'outside'
}

/** First is what matters most when many come at once. */
export const RANK: readonly MomentKind[] = ['failed', 'needs-you', 'accepted', 'broken', 'fixed', 'read', 'hired', 'lent', 'handed']

export const TONE: Record<MomentKind, Mark> = { failed: 'fail', broken: 'fail', 'needs-you': 'need', accepted: 'done', fixed: 'build', read: 'done', hired: 'build', lent: 'build', handed: 'build' }
export const toneOf = (m: Moment): Mark => m.work ?? TONE[m.kind]

/** Older than this when it is heard, it is history: a room brought in from elsewhere, a Mac that slept. */
export const FRESH_MS = 20_000
/** Git says so, and a room asks git and waits a minute before it writes that down. */
const OUTSIDE_MS = 180_000

/** What was added since. A record only grows at its end; one that did not is another record, and nothing in it is new. */
function added(before: readonly HandoverEvent[], after: readonly HandoverEvent[]): HandoverEvent[] {
  if (after.length <= before.length) return []
  const last = before[before.length - 1], same = after[before.length - 1]
  if (last !== undefined && (same === undefined || same.kind !== last.kind || same.at !== last.at)) return []
  // Taken back in the same breath: it did not happen. What was done after that did.
  const stands = new Set<HandoverEvent>(standingEvents(after))
  return after.slice(before.length).filter((e) => stands.has(e))
}

/** Who had it before this: the last agent the record names. */
function holderBefore(events: readonly HandoverEvent[], e: HandoverEvent): AgentId | undefined {
  const all = standingEvents(events), i = all.indexOf(e as (typeof all)[number])
  for (let k = (i < 0 ? all.length : i) - 1; k >= 0; k -= 1) {
    const was = all[k]!
    // Back to a person or to the lead: what comes next is given out anew.
    if (was.kind === 'sent-back' || was.kind === 'dropped' || was.kind === 'blocked') return undefined
    if ('agent' in was && was.agent !== undefined) return was.agent
  }
  return undefined
}

const WORK: Partial<Record<string, Mark>> = { breaking: 'check', reading: 'check', building: 'build', fixing: 'build' }

function fromEvents(roomId: string, itemId: string, events: readonly HandoverEvent[], more: readonly HandoverEvent[]): Moment[] {
  return more.flatMap((e): Moment[] => {
    const about = { roomId, itemId, at: e.at }
    switch (e.kind) {
      case 'assigned': {
        const from = holderBefore(events, e), upTo = events.slice(0, events.indexOf(e) + 1)
        // Given back to the one who already had it: nothing travels.
        return from === e.agent ? [] : [{ kind: 'handed', ...about, agent: e.agent, ...(from === undefined ? {} : { from }), work: WORK[handoverState({ events: upTo }).stage] ?? 'build' }]
      }
      case 'found': return [{ kind: 'broken', ...about, agent: e.agent }]
      case 'fixed': return [{ kind: 'fixed', ...about, agent: e.agent }]
      // Read, and not good: it goes back to be fixed, as one that was broken does.
      case 'read': return [{ kind: e.clean ? 'read' : 'broken', ...about, agent: e.agent }]
      // When it was merged, not when that was written down: a merge made while the app was closed is written as it opens.
      case 'accepted': return [{ kind: 'accepted', ...about, at: e.merged.at, by: e.by }]
      default: return []
    }
  })
}

/** What happened between two readings of the rooms. Null, or a room that was not there, is a first look, not a change. */
export function momentsBetween(before: readonly Room[] | null, after: readonly Room[], now: number): Moment[] {
  if (before === null) return []
  const out: Moment[] = [], lent = new Set<number>()
  for (const room of after) {
    const was = before.find((r) => r.id === room.id)
    if (was === undefined || room === was) continue
    for (const h of room.handovers) {
      const old = was.handovers.find((x) => x.itemId === h.itemId)?.events ?? []
      if (h.events !== old) out.push(...fromEvents(room.id, h.itemId, h.events, added(old, h.events)))
    }
    const seen = Math.max(0, ...was.moves.map((m) => m.seq))
    for (const m of room.moves) {
      if (m.seq <= seen || m.undone !== undefined || (m.kind !== 'hire' && m.kind !== 'lend')) continue
      for (const c of m.changes) {
        if (c.part !== 'team' || c.after === undefined) continue
        const agent = c.after.value.agentId
        if (m.kind === 'hire' && c.roomId === room.id) out.push({ kind: 'hired', roomId: room.id, agent, at: m.at })
        // One move is in both rooms' records.
        if (m.kind === 'lend' && c.after.value.lentTo !== undefined && !lent.has(m.seq)) { lent.add(m.seq); out.push({ kind: 'lent', roomId: c.roomId, toRoom: c.after.value.lentTo, agent, at: m.at }) }
      }
    }
  }
  return out.filter((m) => Math.abs(now - m.at) < (m.by === 'outside' ? OUTSIDE_MS : FRESH_MS))
}

/* ── Something that needs you ────────────────────────────────────────────── */

/** It has to go on needing you this long: a rule often answers in the meantime, and then nobody should look up. */
export const NEEDS_MS = 1_200
/** Conversations are read back one after another as the app opens. What turns out to be waiting then was waiting before. */
export const SETTLE_MS = 4_000

export interface Needs { since: number; seen: ReadonlyMap<string, { at: number; told: boolean }> }
export interface Needing { key: string; roomId: string; itemId?: string; agent?: AgentId }

/** With whose it is: two programs both number their questions from 0. */
export const needing = (roomId: string, items: readonly WaitingItem[]): Needing[] => items.map((w) =>
  w.kind === 'request' ? { key: `r ${w.agentId} ${w.requestId}`, roomId, agent: w.agentId } : w.kind === 'question' ? { key: `q ${w.agentId} ${w.questionId}`, roomId, agent: w.agentId } : { key: `${w.kind} ${roomId} ${w.itemId}`, roomId, itemId: w.itemId })

/** One reading more. `next` is when to read again though nothing changed, because something has not waited long enough yet. */
export function hearNeeds(was: Needs | null, items: readonly Needing[], now: number): { needs: Needs; moments: Moment[]; next: number | null } {
  const since = was?.since ?? now, moments: Moment[] = [], seen = new Map<string, { at: number; told: boolean }>()
  let next: number | null = null
  for (const i of items) {
    const old = was?.seen.get(i.key) ?? { at: now, told: now - since < SETTLE_MS }
    const due = !old.told && now - old.at >= NEEDS_MS
    if (due) moments.push({ kind: 'needs-you', roomId: i.roomId, at: now, ...(i.itemId === undefined ? {} : { itemId: i.itemId }), ...(i.agent === undefined ? {} : { agent: i.agent }) })
    if (!old.told && !due) next = Math.min(next ?? Infinity, old.at + NEEDS_MS)
    seen.set(i.key, { at: old.at, told: old.told || due })
  }
  return { needs: { since, seen }, moments, next }
}

/* ── Somebody stopped ────────────────────────────────────────────────────── */

/** What is known of an agent's conversation. Null while it has not been read. */
export interface Seat { roomId: string; agent: AgentId; chat: { status: string; exitCode?: number | null; exitSignal?: string | null; withYou?: unknown; lastTurn?: { kind: string; at?: number } } | null }

/** Ended by an interrupt or by being told to: a person, a limit, or the app closing it. The program says so in its code, not by having none. */
const TOLD_TO = new Set([129, 130, 143])
/** These no person and no app sends: the program itself went wrong. */
const CRASHED = new Set(['SIGSEGV', 'SIGABRT', 'SIGBUS', 'SIGILL', 'SIGTRAP', 'SIGFPE'])
function down(chat: NonNullable<Seat['chat']>, now: number): boolean {
  if (chat.withYou !== undefined) return false
  if (chat.status === 'exited') return CRASHED.has(chat.exitSignal ?? '') || typeof chat.exitCode === 'number' && chat.exitCode !== 0 && !TOLD_TO.has(chat.exitCode)
  // The turn failed and the program is still there. Read back from the file it would be old, and is not news.
  return chat.status !== 'streaming' && chat.status !== 'starting' && chat.lastTurn?.kind === 'error' && chat.lastTurn.at !== undefined && Math.abs(now - chat.lastTurn.at) < FRESH_MS
}

/** Who has gone down since the last reading. One that was down, or not read yet, when it was first looked at did not go down now. */
export function hearFailures(was: ReadonlyMap<AgentId, boolean>, seats: readonly Seat[], now: number): { up: Map<AgentId, boolean>; moments: Moment[] } {
  const up = new Map<AgentId, boolean>(), moments: Moment[] = []
  for (const { roomId, agent, chat } of seats) {
    if (chat === null) continue
    const fell = down(chat, now)
    if (fell && was.get(agent) === true) moments.push({ kind: 'failed', roomId, agent, at: now })
    up.set(agent, !fell)
  }
  return { up, moments }
}

/* ── Many at once are one ────────────────────────────────────────────────── */

export interface Gesture {
  /** What it is a gesture OF: the light and the sound are this one's. */
  main: Moment
  /** At most one a room and three in all, with how many more there were in that room. */
  glances: { moment: Moment; more: number }[]
  /** Work seen to travel, at most three. */
  trips: Moment[]
}
const MOST = 3
const byRank = (a: Moment, b: Moment): number => RANK.indexOf(a.kind) - RANK.indexOf(b.kind) || a.at - b.at

export function gestureOf(moments: readonly Moment[]): Gesture | null {
  const all = [...moments].sort(byRank), main = all[0]
  if (main === undefined) return null
  const rooms = new Map<string, Moment[]>()
  // Handing over is seen as the journey itself.
  for (const m of all) if (m.kind !== 'handed') rooms.set(m.roomId, [...(rooms.get(m.roomId) ?? []), m])
  return {
    main,
    glances: [...rooms.values()].slice(0, MOST).map((ms) => ({ moment: ms[0]!, more: new Set(ms.slice(1).filter((m) => m.itemId === undefined || m.itemId !== ms[0]!.itemId).map((m) => m.itemId ?? m.agent)).size })),
    trips: all.filter((m) => m.kind === 'handed').slice(0, MOST)
  }
}

/** What stands beside the light, so that colour is never the only thing that says it. A title is anybody's words and may be long, so it is last and is what gets cut. */
/** Which line of the room's talk says that this work was accepted, or -1: the talk has one only when it was you. */
export function acceptedLine(room: Room | undefined, itemId: string, lines: readonly { key: string }[]): number {
  const events = standingEvents(room?.handovers.find((h) => h.itemId === itemId)?.events ?? [])
  const i = events.map((e) => e.kind).lastIndexOf('accepted')
  return i < 0 ? -1 : lines.findIndex((l) => l.key === `${itemId}/${i}`)
}

export function wordsOf(m: Moment, name: string | undefined, title: string | undefined, toRoom?: string): string {
  const what = title === undefined || title.trim() === '' ? 'a piece of work' : `“${title}”`, who = name ?? 'An agent'
  switch (m.kind) {
    case 'broken': return `${who} found a problem in ${what}`
    case 'fixed': return `${who} fixed ${what}`
    case 'read': return `${who} found nothing wrong in ${what}`
    case 'accepted': return m.by === 'rule' ? `The room’s rule accepted ${what}` : m.by === 'outside' ? `Merged outside the room: ${what}` : `You accepted ${what}`
    case 'failed': return `${who} stopped with an error`
    case 'needs-you': return m.itemId === undefined ? `${who} asks you something` : `Waiting for you: ${what}`
    case 'hired': return `${who} joined`
    case 'lent': return `${who} was lent to ${toRoom ?? 'another room'}`
    case 'handed': return `${who} has ${what} now`
  }
}
