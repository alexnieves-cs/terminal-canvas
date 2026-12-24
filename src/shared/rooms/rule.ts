import { approvalRisk, type ApprovalRisk } from '../approval-risk'
import { handoverState } from './handover'
import type { OwnWork } from './own-work'
import type { AgentId, Room, RoomRule, WorkRisk } from './types'

/**
 * M1030. WHEN A ROOM ASKS YOU: its three rules, what counts as waiting, and
 * the pause at two.
 *
 * "Risky" is `approval-risk.ts`'s `high` and nothing else. There is no list of
 * risky things here.
 *
 * *Ask me* is about what is accepted and what leaves an agent's own copy. What
 * stays inside it (`own-work.ts`) is asked under no rule (M1240).
 *
 * One line is not the rule's to move. A `high` request (delete, force push,
 * publish, pipe the network into a shell) is asked every time in this app
 * (M670), and a room's rule is a standing grant, so *Go ahead* does not answer
 * one either. What *Go ahead* adds over *Ask if risky* is the finished work:
 * it accepts it even when something risky, which you were asked about at the
 * time, was done on the way.
 *
 * An answer of `rule` here says the ROOM would not ask. It is not a licence to
 * merge: whoever lands the change still has to hold the facts `accept-rules.ts`
 * demands (nobody working in the folder, the branch at its tip, the checks
 * steady).
 */

export interface AgentRequest {
  tool: string
  input?: Record<string, unknown>
  /** M1110. It names a file outside the folder the work is in. Said by whoever knows the folder; a room is about its own work and nothing else. */
  outside?: true
  /** M1240. It only reads, runs a check its task names, or changes the agent's own copy (`own-work.ts`). Said by whoever knows the folder and the task. */
  own?: OwnWork
  /** The room's runner answers nobody there now: the agent is in your hands, has no work here, or the room stands still. Said by whoever knows. */
  alone?: true
}

export interface RuleAnswer { who: 'you' | 'rule'; risk: WorkRisk; why: string }

const RANK: Record<ApprovalRisk, number> = { low: 0, medium: 1, high: 2 }

/** The riskiest thing in the list. `null` is "not recorded", which is not "nothing". */
export function workRisk(requests: readonly AgentRequest[] | null): WorkRisk {
  if (requests === null) return 'unknown'
  return requests.map((r) => approvalRisk(r.tool, r.input)).reduce<ApprovalRisk>((a, b) => (RANK[b] > RANK[a] ? b : a), 'low')
}

const OWN: Record<OwnWork, string> = { reads: 'It only reads', checks: 'It runs a check this task names', edits: 'It changes its own copy' }

/** An agent asks to do something. Only permission requests: a question for a person is always the person's. */
export function answerRequest(rule: RoomRule, request: AgentRequest): RuleAnswer {
  const risk = approvalRisk(request.tool, request.input)
  if (risk === 'high') return { who: 'you', risk, why: 'High risk is asked every time' }
  if (request.outside === true) return { who: 'you', risk, why: 'It reaches outside the folder this work is in' }
  if (request.alone === true) return { who: 'you', risk, why: 'Nothing here answers for it now' }
  if (request.own !== undefined) return { who: 'rule', risk, why: OWN[request.own] }
  if (rule !== 'ask-risky' && rule !== 'go') return { who: 'you', risk, why: 'This room asks you' }
  return { who: 'rule', risk, why: 'Nothing risky in it' }
}

/** A finished piece of work: `requests` is everything the agents asked for or ran while making it. */
export function answerWork(rule: RoomRule, requests: readonly AgentRequest[] | null): RuleAnswer {
  const risk = workRisk(requests)
  if (rule === 'go') return { who: 'rule', risk, why: 'This room goes ahead' }
  if (rule !== 'ask-risky') return { who: 'you', risk, why: 'This room asks you' }
  if (risk === 'high') return { who: 'you', risk, why: 'Something risky was done on the way' }
  if (risk === 'unknown') return { who: 'you', risk, why: 'What was done on the way was not recorded' }
  return { who: 'rule', risk, why: 'Nothing risky in it' }
}

/* ── Waiting, and the pause ──────────────────────────────────────────────── */

export interface RoomFacts {
  /** Permission requests open right now, from agents working in this room. */
  requests: readonly (AgentRequest & { id: string; agentId: AgentId })[]
  /** Questions an agent has asked the person. */
  questions?: readonly { id: string; agentId: AgentId }[]
  /** What was asked for or run while a piece of work was made; null when that was not recorded. */
  requestsOf: (itemId: string) => readonly AgentRequest[] | null
}

export type WaitingItem =
  | { kind: 'decide'; itemId: string; since: number; why: string }
  /** Came back broken too often. */
  | { kind: 'stuck'; itemId: string; since: number; why: string }
  /** It cannot go on without you: no agent, no check, a merge that failed. */
  | { kind: 'blocked'; itemId: string; since: number; why: string }
  | { kind: 'request'; requestId: string; agentId: AgentId; why: string }
  | { kind: 'question'; questionId: string; agentId: AgentId }

export const PAUSE_AT = 2

/** Everything in the room that waits for you, oldest work first. */
export function waitingFor(room: Room, facts: RoomFacts): WaitingItem[] {
  const work: Extract<WaitingItem, { since: number }>[] = []
  // By the plan, not by the handovers: a task that left the plan waits for nobody.
  for (const { itemId } of room.plan) {
    const s = handoverState(room.handovers.find((h) => h.itemId === itemId))
    const item = { itemId, since: s.since }
    if (s.blocked !== undefined) work.push({ kind: 'blocked', ...item, why: s.blocked })
    else if (s.stuck) work.push({ kind: 'stuck', ...item, why: `It came back broken ${s.rounds} times` })
    else if (s.stage === 'deciding') {
      const a = answerWork(room.rule, facts.requestsOf(itemId))
      if (a.who === 'you') work.push({ kind: 'decide', ...item, why: a.why })
    }
  }
  const requests = facts.requests.flatMap((r): WaitingItem[] => {
    const a = answerRequest(room.rule, r)
    return a.who === 'you' ? [{ kind: 'request', requestId: r.id, agentId: r.agentId, why: a.why }] : []
  })
  return [...work.sort((a, b) => a.since - b.since), ...requests, ...(facts.questions ?? []).map((q): WaitingItem => ({ kind: 'question', questionId: q.id, agentId: q.agentId }))]
}

export const roomPaused = (waiting: readonly WaitingItem[]): boolean => waiting.length >= PAUSE_AT

/**
 * Why nothing new may start here, or null. A pause stops NEW work: what an
 * agent already has it finishes, so a pause never strands half a change.
 */
export function startProblem(room: Room, waiting: readonly WaitingItem[]): string | null {
  if (room.reviewed === false) return 'Nobody has looked this room over yet. Look it over first'
  if (room.stopped !== undefined) return 'You stopped everybody here'
  return roomPaused(waiting) ? `${waiting.length} things wait for you, so nothing new starts` : null
}
