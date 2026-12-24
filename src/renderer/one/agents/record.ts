import { busyWith, handoverState, standingEvents, type AgentId, type HandoverEvent, type HandoverStage, type Room } from '@shared/rooms'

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
  built: { judged: number; held: number; open: number }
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
 * finding nothing is only half of it, so it takes a clean read or an accept to hold.
 */
function firstTime(events: readonly HandoverEvent[], builtAt: number, builder: AgentId): Outcome {
  for (const e of events.slice(builtAt + 1)) {
    if (e.kind === 'found' || e.kind === 'sent-back' || (e.kind === 'read' && !e.clean)) return 'came back'
    if ((e.kind === 'read' && e.clean) || e.kind === 'accepted') return 'held'
    // Changed again or given up: what this agent made was never judged as it was.
    if (e.kind === 'fixed' || e.kind === 'dropped' || (e.kind === 'changed' && e.agent !== builder)) return 'open'
  }
  return 'open'
}

/** `id` in every room of this workspace: the rooms an agent was lent to count too. */
export function recordOf(rooms: readonly Room[], id: AgentId): AgentRecord {
  const out: AgentRecord = { built: { judged: 0, held: 0, open: 0 }, broke: { goes: 0, found: 0 }, read: { goes: 0, back: 0 }, pieces: [], panels: [] }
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
        if (outcome === 'open') out.built.open += 1
        else { out.built.judged += 1; if (outcome === 'held') out.built.held += 1 }
        piece('built', last('built', 'fixed'), outcome, outcome === 'held' ? 'Built it, and it held the first time' : outcome === 'open' ? 'Built it. Nobody has judged it yet' : `Built it. It came back ${times(back)}`)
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

/** What its record says it is good at. It needs `ENOUGH` pieces and more than half. Undefined is "too early to say". */
export function goodAt(r: AgentRecord): string | undefined {
  return [
    { rate: r.built.held / r.built.judged, n: r.built.judged, words: `Building: ${r.built.held} of ${r.built.judged} pieces held the first time` },
    { rate: r.broke.found / r.broke.goes, n: r.broke.goes, words: `Finding faults: ${r.broke.found} of ${r.broke.goes} tries found one` }
  ].filter((l) => l.n >= ENOUGH && l.rate > 0.5).sort((a, b) => b.rate - a.rate)[0]?.words
}

const DOING: Partial<Record<HandoverStage, string>> = { building: 'Building', fixing: 'Fixing', breaking: 'Trying to break', reading: 'Reading' }

/** The room it is in now and what it holds there. Lent out, it is where it was lent. */
export function nowOf(rooms: readonly Room[], id: AgentId): { roomId?: string; panelId?: string; itemId?: string; doing?: string } {
  for (const room of rooms) {
    const seat = room.team.find((s) => s.agentId === id && s.lentTo === undefined)
    if (seat === undefined) continue
    const itemId = busyWith(room, id), held = room.handovers.find((h) => h.itemId === itemId)
    const doing = held === undefined ? undefined : DOING[handoverState(held).stage]
    return { roomId: room.id, ...(seat.panelId === undefined ? {} : { panelId: seat.panelId }), ...(itemId === undefined || doing === undefined ? {} : { itemId, doing }) }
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
}

/** What its conversations reported. One that says nothing is counted as silent, never as free. */
export function spentOf(panels: readonly string[], costOf: (panelId: string) => number | undefined): Spent {
  let usd = 0, said = 0
  for (const p of panels) { const c = costOf(p); if (c !== undefined) { usd += c; said += 1 } }
  return { ...(said === 0 ? {} : { usd }), said, silent: panels.length - said }
}

/** "$0.00" for something that cost a little is not true. */
export const dollars = (usd: number): string => (usd > 0 && usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`)
