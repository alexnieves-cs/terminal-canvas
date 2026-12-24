import type { Receipt } from '@shared/receipt'
import { sameReviewIdentity, type ReviewIdentity } from '@shared/review-identity'
import { ROOM_RULE_WORDS, handoverState, standingEvents, type AgentId, type HandoverEvent, type HandoverStage, type HandoverState } from '@shared/rooms'
import type { Mark } from '@renderer/eight'
import { markOfEvent } from './steps'
import { acceptOffer, verdictWords, type AcceptOffer } from '@renderer/decisions/decisions-model'

/**
 * M1141. The handover in words: who built it, who tried to break it, what they
 * found, who read it cold, and every step that did not happen. All of it from
 * the room's record. What an agent SAID is set in its own words and never as a
 * fact; what the app saw (a run, a change, a merge) is said by the app.
 *
 * Pure. `scripts/verify-one-proof-walk.cjs`.
 */
export interface Hop {
  /** Whose face. Absent: it was you, a rule, or nobody known. */
  agent?: AgentId
  /** Told by the app. */
  did: string
  /** Handed on to. */
  to?: AgentId
  /** In the agent's own words, or yours. */
  words: string[]
  /** What the app itself saw. */
  saw: string[]
  /** About a version that is not the one on the receipt. */
  earlier: boolean
  mark: Mark
}

const ran = (c: { command: string; exitCode: number }): string => `${c.command} ${c.exitCode === 0 ? 'passed' : 'failed'}`

/** What an event says, without who. Also the sentence a step of the walk is given. */
export function eventWords(e: HandoverEvent): { did: string; words: string[]; saw: string[] } {
  switch (e.kind) {
    case 'assigned': return { did: 'was given it', words: [], saw: [] }
    case 'built': return { did: 'built it', words: e.said ? [e.said] : [], saw: [] }
    case 'fixed': return { did: 'fixed it', words: e.said ? [e.said] : [], saw: [] }
    case 'found': return { did: 'broke it', words: e.findings, saw: e.check === undefined ? [] : [ran(e.check)] }
    case 'held': return { did: 'tried to break it and could not', words: e.said ? [e.said] : [], saw: e.checks.map(ran) }
    case 'read': return { did: e.clean ? 'read it cold and would accept it' : 'read it cold and would not accept it', words: [e.said], saw: [] }
    case 'changed': return { did: e.by === 'you' ? 'You changed it by hand' : e.agent === undefined ? 'It changed, and nobody saw who did it' : 'changed it', words: [], saw: [] }
    case 'updated': return { did: `${e.from} moved on, and this work now has it too`, words: [], saw: e.conflicts.map((f) => `a clash in ${f}`) }
    case 'blocked': return { did: `It stopped. ${e.why}`, words: [], saw: [] }
    case 'sent-back': return { did: 'You sent it back', words: [e.words], saw: [] }
    case 'accepted': return { did: e.by === 'you' ? `You accepted it into ${e.merged.into}` : e.by === 'rule' ? `The room's rule, ${ROOM_RULE_WORDS[e.rule]}, accepted it into ${e.merged.into}` : `It was merged into ${e.merged.into} outside this room`, words: [], saw: [] }
    case 'dropped': return { did: `${e.by === 'you' ? 'You' : 'The lead'} dropped it. ${e.why}`, words: [], saw: [] }
    case 'undone': return { did: `${e.by === 'you' ? 'You' : 'The lead'} took the last step back`, words: [], saw: [] }
  }
}

export const agentIn = (e: HandoverEvent): AgentId | undefined => ('agent' in e ? e.agent : undefined)

/** Being given it is told with what came before it: "Ada built it, then Bram had it". It stands alone only where nothing before says who had it next, and that agent has not answered. */
export function hopsOf(events: readonly HandoverEvent[], change: ReviewIdentity | undefined): Hop[] {
  const out: Hop[] = []
  events.forEach((e, i) => {
    const prev = events[i - 1]
    const next = events[i + 1]
    if (e.kind === 'assigned' && ((prev !== undefined && ['built', 'fixed', 'found', 'held', 'read'].includes(prev.kind)) || (next !== undefined && agentIn(next) === e.agent))) return
    const agent = agentIn(e)
    const about = 'change' in e ? e.change : undefined
    out.push({
      ...eventWords(e), ...(agent === undefined ? {} : { agent }),
      ...(next?.kind === 'assigned' && e.kind !== 'assigned' && agent !== undefined && next.agent !== agent ? { to: next.agent } : {}),
      earlier: about !== undefined && change !== undefined && e.kind !== 'accepted' && !sameReviewIdentity(about, change),
      mark: markOfEvent(e)
    })
  })
  return out
}

/** The steps that have not happened to THIS change, asked of the room's own rule for what an acceptance skips. */
export function stepsLeft(events: readonly HandoverEvent[], s: HandoverState, change: ReviewIdentity | undefined): HandoverStage[] {
  if (s.accepted !== undefined) return s.accepted.skipped
  if (s.stage === 'dropped') return []
  // The folder holds something the room has not checked, whatever its record says of the one before.
  if (s.change !== undefined && change !== undefined && !sameReviewIdentity(s.change, change)) return ['breaking', 'reading']
  const now = handoverState({ events: [...standingEvents(events), { kind: 'accepted', at: s.since, by: 'outside', merged: { into: '-', sha: '-', at: s.since } }] })
  return now.accepted?.skipped ?? ['building', 'breaking', 'reading']
}

const LEFT_WORDS: Record<HandoverStage, [now: string, after: string]> = {
  building: ['No agent in this room has said it is built.', 'No agent in this room said it was built.'],
  breaking: ['No second agent has tried this version and failed to break it.', 'No second agent tried and failed to break it before it was accepted.'],
  fixing: ['What was found has not been answered.', 'What was found was not answered before it was accepted.'],
  reading: ['Nobody has read this version cold.', 'Nobody read it cold before it was accepted.'],
  deciding: ['', ''], accepted: ['', ''], dropped: ['', '']
}
export const leftWords = (left: readonly HandoverStage[], accepted: boolean): string[] => left.map((s) => LEFT_WORDS[s][accepted ? 1 : 0]).filter((w) => w !== '')

/* ── The line under the title ────────────────────────────────────────────── */

const DOING: Partial<Record<HandoverStage, { word: string; mark: Mark }>> = {
  building: { word: 'Being built', mark: 'build' },
  breaking: { word: 'Waiting for another agent to try to break it', mark: 'check' },
  fixing: { word: 'Being fixed', mark: 'build' },
  reading: { word: 'Waiting for a cold read', mark: 'check' }
}
const TONE_MARK: Record<string, Mark> = { done: 'done', exited: 'fail', 'needs-you': 'need', working: 'build' }

export function standing(receipt: Receipt, s: HandoverState, begun: boolean, left: readonly HandoverStage[], yours = true, inRoom = true): { word: string; mark: Mark } {
  const v = verdictWords(receipt)
  const own = { word: v.word, mark: TONE_MARK[v.tone] ?? 'build' }
  if (receipt.verdict === 'accepted') return { word: s.accepted?.by === 'rule' ? `${own.word} by the room's rule` : own.word, mark: 'done' }
  if (s.stage === 'dropped') return { word: 'Dropped', mark: 'idle' }
  if (receipt.verdict === 'failed') return own
  if (s.blocked !== undefined) return { word: `Stopped, and waiting for you: ${s.blocked}`, mark: 'need' }
  if (s.stuck) return { word: `It came back broken ${s.rounds} times, so it waits for you`, mark: 'need' }
  const passed = receipt.verdict === 'ready' || receipt.verdict === 'proven'
  if (!begun) return passed ? { word: !inRoom ? 'Its checks passed. No room has a record of who else looked at it.' : 'Its checks passed. Nobody in the room has tried to break it or read it.', mark: 'need' } : own
  if (s.stage !== 'deciding') return DOING[s.stage] ?? own
  if (left.length > 0) return { word: 'It changed after it was checked', mark: 'need' }
  return passed ? { word: `Proven on this exact change.${yours ? ' Yours to accept.' : ''}`, mark: 'done' } : own
}

/** Accept as Decisions offers it, and never as the plain answer while a step of the handover is missing. */
export function offerOf(receipt: Receipt, s: HandoverState, left: readonly HandoverStage[]): AcceptOffer {
  if (s.stage === 'dropped') return { offer: false, reason: 'it was dropped' }
  const own = acceptOffer(receipt)
  return own.offer && left.length > 0 ? { offer: true, anyway: true } : own
}

/** Why it cannot be sent back now, or null. The room takes an answer from you only at its last step. */
export function sendBackProblem(s: HandoverState): string | null {
  if (s.stage === 'deciding') return null
  if (s.stage === 'accepted') return 'it is already merged'
  if (s.stage === 'dropped') return 'it was dropped'
  if (s.blocked !== undefined) return 'it stopped before it reached this step, so what it waits for is answered in the room'
  if (s.stuck) return 'it is on its way back already, and the room asks you who should have it next'
  return s.stage === 'fixing' ? 'it is already being fixed' : 'it has not reached you yet'
}

/**
 * M1213. Why it can be trusted, at a glance: what a check said, who tried to
 * break it and who read it, each about THIS change. What did not happen is said
 * in the same place, so a gap is as easy to see as a pass.
 */
export function trustOf(receipt: Pick<Receipt, 'checks' | 'change'>, hops: readonly Hop[], left: readonly HandoverStage[], nameOf: (agent: AgentId) => string, room: boolean): Array<{ mark: 'done' | 'fail' | 'idle'; said: string }> {
  const newest = new Map(receipt.checks.filter((c) => c.onThisChange && (c.outcome === 'passed' || c.outcome === 'failed')).sort((a, b) => a.at - b.at).map((c) => [c.command, c]))
  const ran = [...newest.values()], bad = ran.filter((c) => c.outcome === 'failed')
  const count = (n: number, one: string): string => (n === 1 ? one : `${n} checks`)
  const checks = ran.length === 0 ? { mark: 'idle' as const, said: 'No check has run on it' }
    : bad.length > 0 ? { mark: 'fail' as const, said: `${count(bad.length, bad[0]?.command ?? '')} failed` } : { mark: 'done' as const, said: `${count(ran.length, ran[0]?.command ?? '')} passed` }
  if (!room) return [checks]
  const now = hops.filter((h) => !h.earlier && h.agent !== undefined)
  const who = (starts: string): string | null => { const h = now.filter((x) => x.did.startsWith(starts)).at(-1); return h?.agent === undefined ? null : nameOf(h.agent) }
  const broke = who('broke it'), held = left.includes('breaking') ? null : who('tried to break it'), no = who('read it cold and would not'), read = left.includes('reading') ? null : who('read it cold and would accept')
  return [checks,
    held !== null ? { mark: 'done', said: `${held} could not break it` } : broke !== null ? { mark: 'fail', said: `${broke} broke it` } : { mark: 'idle', said: 'Nobody has tried to break it' },
    read !== null ? { mark: 'done', said: `${read} would accept it` } : no !== null ? { mark: 'fail', said: `${no} would not accept it` } : { mark: 'idle', said: 'Nobody has read it cold' }]
}
