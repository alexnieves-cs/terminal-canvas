import { busyWith, handoverState, standingEvents, type AgentId, type HandoverEvent, type Room } from '@shared/rooms'

/**
 * M1252. WHAT AN AGENT HAS DONE, counted from what the rooms recorded and from
 * nothing else. There is no score and no praise: a rate is said with the two
 * numbers it is made of, and below `ENOUGH` it is not said at all.
 *
 * Pure. `verify-one-agents-profile.cjs`.
 */

/** `held`: it stood up to the first agent that judged it. `open`: nobody has said yet. */
export type Outcome = 'held' | 'came back' | 'open'

export interface Piece {
  roomId: string
  itemId: string
  did: 'built' | 'broke' | 'read'
  /** The last time it did something to this piece. */
  at: number
  outcome: Outcome
  /** In a few words, for the row. */
  words: string
  accepted: boolean
}

export interface AgentRecord {
  /** Pieces it built that somebody has judged, and how many of those held the first time. */
  built: { judged: number; held: number }
  /** Goes at breaking, and how many found a fault. */
  broke: { goes: number; found: number }
  /** Goes at reading cold, and how many it sent back. */
  read: { goes: number; back: number }
  /** Newest first. */
  pieces: Piece[]
  /** Every conversation it did that work in, and where it sits now. */
  panels: string[]
}

export const ENOUGH = 3

const by = (e: HandoverEvent, agent: AgentId): boolean => 'agent' in e && e.agent === agent
const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

/**
 * What became of the first version. A fault or a "no" is the answer at once; a breaker
 * finding nothing is only half of it, so it takes a clean read or an accept to hold. Your own "no" comes only after
 * that read, and it outweighs it.
 */
function firstTime(events: readonly HandoverEvent[], builtAt: number, builder: AgentId): Outcome {
  let kept: Outcome = 'open'
  for (const e of events.slice(builtAt + 1)) {
    if (e.kind === 'sent-back') return 'came back'
    // Once it held, a fault is one of a later version: the other branch moved on, or somebody went on with it.
    if (e.kind === 'found' || (e.kind === 'read' && !e.clean)) return kept === 'held' ? kept : 'came back'
    if (e.kind === 'accepted') return 'held'
    if (e.kind === 'read') kept = 'held'
    // Changed again or given up: what this agent made was never judged as it was.
    if (e.kind === 'fixed' || e.kind === 'dropped' || (e.kind === 'changed' && (kept === 'held' || e.agent !== builder))) return kept
  }
  return kept
}

/** Why nobody's word on the first version stands. */
function unjudged(events: readonly HandoverEvent[], builtAt: number, builder: AgentId): string {
  const e = events.slice(builtAt + 1).find((x) => x.kind === 'fixed' || x.kind === 'dropped' || (x.kind === 'changed' && x.agent !== builder))
  return e === undefined ? 'Nobody has judged it yet' : e.kind === 'dropped' ? 'It was given up before anybody judged it' : 'It was changed before anybody judged it'
}

/** `id` in every room of this workspace: the rooms an agent was lent to count too. */
export function recordOf(rooms: readonly Room[], id: AgentId): AgentRecord {
  const out: AgentRecord = { built: { judged: 0, held: 0 }, broke: { goes: 0, found: 0 }, read: { goes: 0, back: 0 }, pieces: [], panels: [] }
  const panels = new Set<string>()
  for (const room of rooms) {
    for (const s of room.team) if (s.agentId === id && s.panelId !== undefined) panels.add(s.panelId)
    for (const h of room.handovers) {
      const events = standingEvents(h.events), mine = events.filter((e) => by(e, id))
      for (const e of mine) if ('panelId' in e && e.panelId !== undefined && e.kind !== 'assigned') panels.add(e.panelId)
      const accepted = handoverState(h).stage === 'accepted'
      const last = (...kinds: HandoverEvent['kind'][]): number => Math.max(...mine.filter((e) => kinds.includes(e.kind)).map((e) => e.at))
      const piece = (did: Piece['did'], at: number, outcome: Outcome, words: string): void => { out.pieces.push({ roomId: room.id, itemId: h.itemId, did, at, outcome, words, accepted }) }

      const at = events.findIndex((e) => e.kind === 'built' && by(e, id))
      if (at !== -1) {
        const outcome = firstTime(events, at, id)
        const back = events.slice(at + 1).filter((e) => e.kind === 'found' || e.kind === 'sent-back' || (e.kind === 'read' && !e.clean)).length
        if (outcome !== 'open') { out.built.judged += 1; if (outcome === 'held') out.built.held += 1 }
        piece('built', last('built', 'fixed'), outcome, outcome === 'held' ? 'Built it, and it held the first time' : outcome === 'open' ? `Built it. ${unjudged(events, at, id)}` : `Built it. It came back ${times(back)}`)
      }
      const goes = mine.filter((e) => e.kind === 'found' || e.kind === 'held'), found = goes.filter((e) => e.kind === 'found').length
      if (goes.length > 0) {
        out.broke.goes += goes.length
        out.broke.found += found
        piece('broke', last('found', 'held'), found > 0 ? 'came back' : 'held', found > 0 ? `Broke it ${times(found)}` : 'Tried to break it and could not')
      }
      const reads = mine.filter((e) => e.kind === 'read'), back = reads.filter((e) => e.kind === 'read' && !e.clean).length
      if (reads.length > 0) {
        out.read.goes += reads.length
        out.read.back += back
        piece('read', last('read'), back > 0 ? 'came back' : 'held', back > 0 ? `Read it cold and sent it back ${times(back)}` : 'Read it cold and would keep it')
      }
    }
  }
  out.pieces.sort((a, b) => b.at - a.at)
  out.panels = [...panels]
  return out
}

/** What its record says it is good at: `ENOUGH` pieces of a kind, and more than half of them. */
export function goodAt(r: AgentRecord): string {
  const enough = [r.built.judged, r.broke.goes, r.read.goes].some((n) => n >= ENOUGH)
  return [
    { rate: r.built.held / r.built.judged, n: r.built.judged, words: `Building: ${r.built.held} of ${r.built.judged} pieces held the first time` },
    { rate: r.broke.found / r.broke.goes, n: r.broke.goes, words: `Finding faults: ${r.broke.found} of ${r.broke.goes} tries found one` }
  ].filter((l) => l.n >= ENOUGH && l.rate > 0.5).sort((a, b) => b.rate - a.rate)[0]?.words
    ?? (enough ? 'Nothing stands out in its record yet.' : `Too early to say what it is good at. That takes ${ENOUGH} pieces of work that somebody has judged.`)
}

/** The room it is in now and what it holds there. Lent out, it is where it was lent. */
export function nowOf(rooms: readonly Room[], id: AgentId): { roomId?: string; panelId?: string; itemId?: string } {
  for (const room of rooms) {
    const seat = room.team.find((s) => s.agentId === id && s.lentTo === undefined)
    if (seat === undefined) continue
    const itemId = busyWith(room, id)
    return { roomId: room.id, ...(seat.panelId === undefined ? {} : { panelId: seat.panelId }), ...(itemId === undefined ? {} : { itemId }) }
  }
  return {}
}

/** The rooms it works in, with one it is away from last. */
export const roomsOf = (rooms: readonly Room[], id: AgentId): { id: string; name: string; lent: boolean }[] =>
  rooms.flatMap((r) => { const s = r.team.find((x) => x.agentId === id); return s === undefined ? [] : [{ id: r.id, name: r.name, lent: s.lentTo !== undefined }] }).sort((a, b) => Number(a.lent) - Number(b.lent))

export interface Spent {
  /** What the services said, in dollars. Absent when none said anything. */
  usd?: number
  /** Conversations that gave a figure, and those that gave none. */
  said: number
  silent: number
  /** Those this window knows nothing of: closed, not opened yet, or in a terminal. */
  unknown: number
}

/** What its conversations reported. One that says nothing is counted as silent, never as free. */
export function spentOf(panels: readonly string[], costOf: (panelId: string) => number | undefined | 'unknown'): Spent {
  let usd = 0, said = 0, unknown = 0
  for (const p of panels) { const c = costOf(p); if (c === 'unknown') unknown += 1; else if (c !== undefined) { usd += c; said += 1 } }
  return { ...(said === 0 ? {} : { usd }), said, silent: panels.length - said - unknown, unknown }
}

/** "$0.00" for something that cost a little is not true. */
export const dollars = (usd: number): string => (usd > 0 && usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`)
