import { BACKEND_IDS, BACKENDS, backendOf, type AgentBackend } from '@shared/agent-backends'
import { engineProblem, factsOf, isOld, modelOf, rankFor, sure } from '@shared/agent-choice'
import { changeEngine } from '@shared/agent-engine'
import { engineName } from '@shared/agent-support'
import { planRoom, type EngineFacts, type PlanRoom } from '@shared/plan-use'
import type { EngineChoice, PersistedTeammate } from '@shared/teammates'
import type { Ready } from '../room/run'
import { percent, when, windowWords } from './words'

/**
 * M1253. WHETHER AN AGENT CAN TAKE A PIECE OF WORK NOW, asked before it is given any.
 *
 * Near the end of a plan the room goes one at a time. At the end of it an agent goes on with another model or
 * program where that is allowed, and otherwise the work waits until the plan opens again. Only a figure the service
 * reported slows anybody down: with none, work goes on as if there were no plan.
 *
 * Pure. `verify-one-agents-ready.cjs`. What holds it to the window is `keep-ready.ts`.
 */

/** The latest to look again where nobody gave a time: somebody finishes, or the service changes its mind. The runner looks far sooner. */
export const AGAIN = 60_000
export const ASK_LATER = 15 * 60_000
/** A window that opens this soon is waited for. Another program has to read itself in first. */
export const SOON = 10 * 60_000

export interface Asked {
  mate: PersistedTeammate
  /** The task's own program, which holds where nobody chose for the agent. */
  item: EngineChoice
  /** It has a side of this already, in a conversation that runs on this. A choice made since is for its next piece. */
  goesOn?: EngineChoice
  /** `builders`: what the conversations that built it ran on. */
  piece: { stage: string; small?: true; builders: readonly EngineChoice[] }
  facts: readonly EngineFacts[]
  /** `labs.agents`. */
  optIn: boolean
  /** What the other agents at work now run on. */
  busy: readonly AgentBackend[]
  now: number
}

export const chosen = (mate: PersistedTeammate): EngineChoice | undefined => (mate.engine?.backend === undefined && mate.engine?.model === undefined ? undefined : mate.engine)
/** A clock here may be a little ahead of the service's, and an agent is told to go on only once. */
export const LATE = 60_000
const roomOf = (facts: readonly EngineFacts[], c: EngineChoice, now: number): PlanRoom => planRoom(factsOf(facts, backendOf(c))?.plan, now - LATE, modelOf(facts, { engine: { by: 'lead', at: 0, ...c } }))
const plan = (b: AgentBackend): string => BACKENDS[b].binary

/** What it goes on with when its plan is used up, or undefined. Never for one you chose for, nor where the task names the program. */
export function otherwise(a: Asked): PersistedTeammate | undefined {
  const { mate, facts, now } = a, on = chosen(mate) ?? a.item, backend = backendOf(on), out = roomOf(facts, on, now)
  if (a.goesOn !== undefined || out.kind !== 'out' || mate.engine?.by === 'you' || (chosen(mate) === undefined && a.item.backend !== undefined)) return undefined
  if (out.until !== undefined && out.until - now < SOON) return undefined
  const f = factsOf(facts, backend), models = f?.models.kind === 'list' ? f.models.models : []
  // Where only one model's share is used up, the same program has others.
  const model = out.window?.only === undefined ? undefined : models.find((m) => !isOld(m) && roomOf(facts, { backend, model: m.value }, now).kind === 'open')
  const other = BACKEND_IDS.find((b) => plan(b) !== plan(backend) && sure(facts, b, a.optIn) && roomOf(facts, { backend: b }, now).kind === 'open')
  const to: EngineChoice | undefined = model !== undefined ? { backend, model: model.value } : other === undefined ? undefined : { backend: other }
  if (to === undefined) return undefined
  const changed = changeEngine(mate, to, { by: 'lead', at: now, why: `${spent(backend, out)}${out.until === undefined ? '' : `, which opens again ${when(out.until, now)}`}` })
  return changed.ok ? changed.teammate : undefined
}

const spent = (b: AgentBackend, r: PlanRoom & { kind: 'out' }): string => (r.window === undefined || r.window.used < 1 ? `${engineName(b)} says it takes no more for now` : `${engineName(b)} has no more of your ${windowWords(r.window)}`)

/** When its plan takes nothing more: what the room says, and when it goes on. */
export function full(mate: Pick<PersistedTeammate, 'name'>, on: EngineChoice, facts: readonly EngineFacts[], now: number): { until: number; why: string } | null {
  const room = roomOf(facts, on, now)
  if (room.kind !== 'out') return null
  const until = room.until === undefined ? now + ASK_LATER : room.until + LATE
  return { until, why: `${spent(backendOf(on), room)}. ${mate.name} goes on ${room.until === undefined ? 'as soon as it takes work again' : when(until, now)}` }
}

export function ready(a: Asked): Ready {
  const { mate, facts, now } = a, on = a.goesOn ?? chosen(mate) ?? a.item, backend = backendOf(on)
  const problem = engineProblem(facts, backend, a.optIn)
  if (problem !== null && problem.maybe !== true) return { kind: 'no', why: `${mate.name} cannot start: ${problem.why}. ${problem.fix}${problem.line === undefined ? '' : `: ${problem.line}`}${problem.then === undefined ? '' : `. ${problem.then}`}` }
  const over = full(mate, on, facts, now)
  if (over !== null) return { kind: 'wait', ...over }
  const room = roomOf(facts, on, now)
  if (room.kind === 'near' && a.busy.some((b) => plan(b) === plan(backend))) {
    const { used, resetsAt } = room.window
    return { kind: 'wait', until: Math.min(now + AGAIN, resetsAt ?? Infinity), why: `${percent(used)} of your ${windowWords(room.window)} with ${engineName(backend)} is used, so its agents go one at a time${resetsAt === undefined ? '' : `. It opens again ${when(resetsAt, now)}`}` }
  }
  return { kind: 'now', rank: rankFor(on, a.piece, facts) }
}
