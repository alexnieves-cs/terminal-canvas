import type { AgentEvent, AgentRecord } from '@shared/world-events'
import { activityOf, isDelegateTool, openCalls, openDelegations, toolActivity, type Activity } from './world-activity'

/**
 * M707. MOMENTS — the room made alive (P1 of the vision, docs/build-log/m707-world-moments.md).
 *
 * A moment is a short, named piece of motion tied to ONE event the store
 * already holds. The rule the whole vision rests on: every pixel is a fact. A
 * beacon rises because an agent is waiting on a person; a drone flies because
 * a sub-agent is out; a ring of ticks fills because a test run reported. If
 * the store did not say it, nothing here draws it.
 *
 * What the robot's own pose already says (M422: the hand up, the folded arms,
 * the pointing arm, the ring over the head) is not repeated; a moment adds
 * what a pose cannot — something that leaves the body: a beacon seen from
 * across the room, a hologram of the file the hands are on, a drone, a spark.
 *
 * Pure: `verify:world-lens` runs every rule over a record in plain node; the
 * scene (`WorldMoments.tsx`) only draws what `agentMoments` returns.
 */

/** How long after an agent first appears its arrival column shows. */
export const ARRIVE_MS = 800
/** How long a stop's sparks last. Two glitch frames, once: no flashing past 3 Hz. */
export const SPARK_MS = 1000
/** How long a handoff packet takes to fly its arc. */
export const PACKET_MS = 1200
/** How long a finished task's ring of light runs across its terrace. */
export const DONE_RING_MS = 2000
/** A test run's result ticks are the runs that ENDED within this window. */
export const TEST_WINDOW_MS = 10 * 60_000
/** The most ticks a ring holds; older results fall off the front. */
export const TEST_TICKS = 12
/** The most drones one robot sends out; the rest are a count on the last. */
export const DRONE_MAX = 4
/** The most moments that PLAY at once for one robot (drawn effects; standing state is not counted). */
export const MAX_PLAYING = 3
/** Motes orbit a thinking head: one more per this much thinking, up to `MOTE_MAX`. */
export const MOTE_EVERY_MS = 4000
export const MOTE_MAX = 6

export type MomentKind = 'arrive' | 'spark' | 'packet-out' | 'packet-in' | 'done-ring'

export interface PlayingMoment {
  kind: MomentKind
  /** When it started (store clock). */
  at: number
  /** Its length. */
  ms: number
  /** For a packet: the other agent. */
  peer?: string
}

export interface TestTick {
  /** A finished test run: true passed, false failed. */
  ok: boolean
  at: number
}

export interface Hologram {
  /** The kind of work the hands are on. */
  activity: Activity
  /** The file's own name, when the call names one; else the call's summary, clipped. */
  line: string
  /** The folder, when there is a path. */
  dir: string
}

export interface AgentMoments {
  agentId: string
  activity: Activity
  /** The amber column: the agent waits on a person. Standing, not a played moment. */
  beacon: boolean
  /** The hologram over the desk: what the open call is on. Null when the hands are free. */
  hologram: Hologram | null
  /** Sub-agents out right now (open delegations, plus main's records when the panel has them). */
  drones: number
  /** Test results in the window, oldest first, at most `TEST_TICKS`. */
  ticks: readonly TestTick[]
  /** A test run is open now: the ring's next tick is pending. */
  testing: boolean
  /** Motes round the head while thinking. */
  motes: number
  /** The short ones, newest last, at most `MAX_PLAYING`. */
  playing: readonly PlayingMoment[]
}

/** Statuses whose hands are off the keyboard. Spelled by the feed's own keys, never a panel word. */
const HANDS_FREE: ReadonlySet<AgentRecord['status']> = new Set(['idle', 'error', 'waiting_approval'])

const fileName = (path: string): { name: string; dir: string } => {
  const parts = path.split('/').filter(Boolean)
  return { name: parts.pop() ?? path, dir: parts.slice(-2).join('/') }
}

const clip = (s: string, n = 28): string => (s.length <= n ? s : `${s.slice(0, n - 1)}…`)

/** The hologram for the newest open call that is the hands' (not a delegation). */
export function hologramOf(events: readonly AgentEvent[], now: number): Hologram | null {
  const calls = openCalls(events, now).filter((c) => !isDelegateTool(c.tool))
  const call = calls[calls.length - 1]
  if (call === undefined) return null
  const activity = toolActivity(call.tool, call.summary)
  if (call.path !== undefined && call.path !== '') {
    const { name, dir } = fileName(call.path)
    return { activity, line: clip(name), dir: clip(dir, 24) }
  }
  return { activity, line: clip(call.summary), dir: '' }
}

/**
 * Finished test runs: a shell call that `toolActivity` classes as a test,
 * paired with its end (a `tool_call` done/failed, or a `tool_result` on the
 * same callId). A result with no pair is not a test result the ring can claim.
 */
export function testTicks(events: readonly AgentEvent[], now: number): TestTick[] {
  const tests = new Map<string, number>()
  const out: TestTick[] = []
  for (const e of events) {
    if (e.type === 'tool_call') {
      const key = e.payload.callId
      const isTest = toolActivity(e.payload.tool, e.payload.summary) === 'test'
      if (e.payload.status === 'started') {
        if (isTest && key !== undefined) tests.set(key, e.ts)
      } else if (isTest || (key !== undefined && tests.has(key))) {
        if (key !== undefined) tests.delete(key)
        out.push({ ok: e.payload.status === 'done', at: e.ts })
      }
    } else if (e.type === 'tool_result') {
      const key = e.payload.callId
      if (key !== undefined && tests.has(key)) {
        tests.delete(key)
        out.push({ ok: e.payload.status !== 'failed', at: e.ts })
      }
    }
  }
  return out.filter((t) => now - t.at < TEST_WINDOW_MS).slice(-TEST_TICKS)
}

/** How long the agent has been thinking, unbroken, as of `now`: from its last status turn to thinking. */
export function thinkingFor(events: readonly AgentEvent[], status: AgentRecord['status'], now: number): number {
  if (status !== 'thinking') return 0
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!
    if (e.type === 'status' && e.payload !== 'thinking') break
    if (e.type === 'status' && e.payload === 'thinking') return Math.max(0, now - e.ts)
  }
  const first = events[0]
  return first === undefined ? 0 : Math.max(0, now - first.ts)
}

export function moteCount(thinkingMs: number): number {
  if (thinkingMs <= 0) return 0
  return Math.min(MOTE_MAX, 1 + Math.floor(thinkingMs / MOTE_EVERY_MS))
}

export interface MomentInput {
  record: Pick<AgentRecord, 'agentId' | 'status' | 'events' | 'lastTs'>
  /** When the store first saw this agent (the arrival column), if known. */
  firstSeenAt?: number
  /** Sub-agents main reports running for this agent's panel (subagent:state); added to the open delegations, not double-counted. */
  subagentsRunning?: number
  /** Handoffs touching this agent: who the other side is and when it fired. */
  handoffs?: readonly { from: string; to: string; firedAt: number | null }[]
  now: number
}

/** Everything one robot's moments draw, as of `now`. */
export function agentMoments(input: MomentInput): AgentMoments {
  const { record, now } = input
  const activity = activityOf(record, now)
  const playing: PlayingMoment[] = []
  if (input.firstSeenAt !== undefined && now - input.firstSeenAt < ARRIVE_MS) {
    playing.push({ kind: 'arrive', at: input.firstSeenAt, ms: ARRIVE_MS })
  }
  // A stop's sparks: the newest error event, while it is fresh.
  for (let i = record.events.length - 1; i >= 0; i--) {
    const e = record.events[i]!
    if (e.type === 'error' || (e.type === 'status' && e.payload === 'error')) {
      if (now - e.ts < SPARK_MS) playing.push({ kind: 'spark', at: e.ts, ms: SPARK_MS })
      break
    }
  }
  for (const h of input.handoffs ?? []) {
    if (h.firedAt === null || now - h.firedAt >= PACKET_MS || now < h.firedAt) continue
    if (h.from === record.agentId) playing.push({ kind: 'packet-out', at: h.firedAt, ms: PACKET_MS, peer: h.to })
    else if (h.to === record.agentId) playing.push({ kind: 'packet-in', at: h.firedAt, ms: PACKET_MS, peer: h.from })
  }
  playing.sort((a, b) => a.at - b.at)
  const delegations = openDelegations(record, now).length
  const drones = Math.max(delegations, input.subagentsRunning ?? 0)
  const ticks = testTicks(record.events, now)
  const testing = openCalls(record.events, now).some((c) => toolActivity(c.tool, c.summary) === 'test')
  return {
    agentId: record.agentId,
    activity,
    beacon: record.status === 'waiting_approval',
    // Hands on a call only while busy: a waiting, stopped or idle robot's last call is history, not work.
    hologram: record.status === 'thinking' || HANDS_FREE.has(record.status) ? null : hologramOf(record.events, now),
    drones,
    ticks,
    testing,
    motes: moteCount(thinkingFor(record.events, record.status, now)),
    playing: playing.slice(-MAX_PLAYING)
  }
}

/** A played moment's progress, 0 → 1, or null when it is over or has not begun. */
export function momentProgress(m: PlayingMoment, now: number): number | null {
  const t = (now - m.at) / m.ms
  return t < 0 || t > 1 ? null : t
}

/**
 * The sentence a screen reader hears for a moment worth announcing, in the
 * room's own verbs (never a panel state word: `verify:rail state.2`). Null for
 * motion nobody needs read out. The live region rate-limits; a wait is always said.
 */
export function momentSentence(name: string, m: Pick<AgentMoments, 'beacon' | 'playing'>): string | null {
  if (m.beacon) return `${name} is waiting for you.`
  const last = m.playing[m.playing.length - 1]
  if (last === undefined) return null
  switch (last.kind) {
    case 'arrive': return `${name} joined the room.`
    case 'spark': return `${name} stopped on an error.`
    case 'packet-out': return `${name} handed work over.`
    case 'packet-in': return `${name} picked up a handoff.`
    default: return null
  }
}

/** The fewest milliseconds between two announcements, unless the second is a wait. */
export const ANNOUNCE_GAP_MS = 3000
