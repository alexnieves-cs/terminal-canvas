import type { LensFacts } from './world-lens-layout'

/**
 * M711. THE DIRECTOR — the room filmed for you. Pure: it scores what is
 * happening as BEATS and decides when to CUT, and the bar (WorldDirectorBar)
 * only moves the camera through `CameraApi.focus` and writes the lower third.
 *
 * A beat's score is its kind's weight halved every `HALF_LIFE_MS` of age, so a
 * fresh finish outranks a stale stop; an open wait is always NOW (a person is
 * the one thing the room is waiting on). A shot is held at least
 * `SHOT_MIN_MS` so the eye can read it, and cut by `SHOT_MAX_MS` even when
 * nothing better happened, to the best beat about someone ELSE, so a quiet
 * room still tours.
 */

export type BeatKind = 'wait' | 'conflict' | 'stuck' | 'done' | 'handoff' | 'test' | 'arrive' | 'edit'

export const BEAT_SCORE: Readonly<Record<BeatKind, number>> = {
  wait: 100, conflict: 90, stuck: 80, done: 70, handoff: 60, test: 50, arrive: 40, edit: 20
}

export const HALF_LIFE_MS = 30_000
export const SHOT_MIN_MS = 4_000
export const SHOT_MAX_MS = 12_000
/** A better beat must beat the shot on screen by this much to cut it early. */
const CUT_MARGIN = 1.5

export interface Beat {
  kind: BeatKind
  at: number
  /** The agent the camera goes to. */
  subject: string
  /** What the caption names beside the agent: a file, a task, a peer. */
  detail?: string
}

export interface Shot {
  beat: Beat
  since: number
}

export function beatScore(beat: Pick<Beat, 'kind' | 'at'>, now: number): number {
  return BEAT_SCORE[beat.kind] * 0.5 ** (Math.max(0, now - beat.at) / HALF_LIFE_MS)
}

/** Every beat the facts hold, newest first per kind. */
export function beatsFrom({ facts, now }: { facts: LensFacts; now: number }): Beat[] {
  const out: Beat[] = []
  for (const a of facts.agents) if (a.status === 'waiting_approval') out.push({ kind: 'wait', at: now, subject: a.id })
  for (const f of facts.files) {
    if (!f.conflict) continue
    const last = f.touches.filter((t) => t.write).at(-1)
    if (last) out.push({ kind: 'conflict', at: last.at, subject: last.agentId, detail: f.name })
  }
  for (const e of facts.events) {
    if (e.activity === 'stuck') out.push({ kind: 'stuck', at: e.at, subject: e.agentId })
    else if (e.activity === 'test') out.push({ kind: 'test', at: e.at, subject: e.agentId })
    else if (e.activity === 'edit') out.push({ kind: 'edit', at: e.at, subject: e.agentId })
  }
  for (const d of facts.done) if (d.members[0] !== undefined) out.push({ kind: 'done', at: d.at, subject: d.members[0], detail: d.title })
  for (const h of facts.handoffs) if (h.firedAt !== null) out.push({ kind: 'handoff', at: h.firedAt, subject: h.to, detail: h.from })
  return out.sort((a, b) => beatScore(b, now) - beatScore(a, now))
}

/** The shot to show now: the current one while it must be held or is still the best; else the best beat. */
export function pickShot(beats: readonly Beat[], current: Shot | null, now: number): Shot | null {
  const ranked = [...beats].sort((a, b) => beatScore(b, now) - beatScore(a, now))
  const best = ranked[0]
  if (current === null) return best === undefined ? null : { beat: best, since: now }
  const held = now - current.since
  if (held < SHOT_MIN_MS) return current
  if (held >= SHOT_MAX_MS) {
    const other = ranked.find((b) => b.subject !== current.beat.subject) ?? best
    return other === undefined ? null : { beat: other, since: now }
  }
  if (best !== undefined && best.subject !== current.beat.subject && beatScore(best, now) > beatScore(current.beat, now) * CUT_MARGIN) return { beat: best, since: now }
  return current
}

/** The lower third, in the room's words. No panel state word is spelled (`verify:rail state.2`). */
export function caption(beat: Beat, name: string): string {
  switch (beat.kind) {
    case 'wait': return `${name} is waiting for you to decide`
    case 'conflict': return `${name} and another agent both wrote ${beat.detail ?? 'the same file'}`
    case 'stuck': return `${name} stopped on an error`
    case 'done': return `${name} finished ${beat.detail ?? 'a task'}`
    case 'handoff': return `${name} took a handoff`
    case 'test': return `${name} is running the tests`
    case 'arrive': return `${name} joined the room`
    default: return `${name} is editing`
  }
}
