import { BACKENDS, backendOf, carryBackend, type AgentBackend } from './agent-backends'
import { MODEL_PATTERN, type AgentOptions } from './cost'
import { carryChoice, type AgentEngine, type EngineChoice, type PersistedTeammate } from './teammates'

/**
 * M1250. WHAT AN AGENT RUNS ON: which CLI answers for it, and which model.
 *
 * It is kept with the agent and not with the task, so an agent is the same one
 * in every room. A conversation keeps what it was started with: a change is for
 * the agent's next piece of work, and `startOn` is the one place that turns the
 * choice into what a new conversation is started with.
 */

type Tasked = { backend?: AgentBackend }
type Mate = Pick<PersistedTeammate, 'engine'> | undefined

/** The agent's own, or the task's, or the app's default. */
export const runsOn = (mate: Mate, item: Tasked = {}): AgentBackend => backendOf(mate?.engine ?? item)

/**
 * What a new conversation in a lane is started with. `laneOptions` is the
 * registry's: codex starts in a sandbox where it can change nothing, and an
 * agent that was to build there would say so politely and be done.
 */
export function startOn(mate: Mate, item: Tasked = {}): { backend?: AgentBackend; agentOptions?: AgentOptions } {
  const backend = runsOn(mate, item), row = BACKENDS[backend], model = mate?.engine?.model
  const agentOptions: AgentOptions = { ...row.laneOptions, ...(model === undefined || !row.takesModel ? {} : { model }) }
  return { ...carryBackend({ backend }), ...(Object.keys(agentOptions).length === 0 ? {} : { agentOptions }) }
}

export type Changed = { ok: true; teammate: PersistedTeammate } | { ok: false; reason: string }

const same = (a: EngineChoice, b: EngineChoice): boolean => backendOf(a) === backendOf(b) && a.model === b.model

/**
 * Another CLI or model for an agent. The lead may not touch one the person has
 * fixed. `why` is the one line that is shown with it.
 */
export function changeEngine(mate: PersistedTeammate, to: EngineChoice, how: Pick<AgentEngine, 'by' | 'at' | 'why' | 'fixed'>): Changed {
  const row = BACKENDS[backendOf(to)], now = mate.engine
  if (how.by === 'lead' && now?.fixed === true) return { ok: false, reason: `You fixed what ${mate.name} runs on, so the lead leaves it` }
  if (to.model !== undefined && !row.takesModel) return { ok: false, reason: `${row.label} chooses its own model: the app has no way to tell it which` }
  if (to.model !== undefined && !MODEL_PATTERN.test(to.model)) return { ok: false, reason: `“${to.model.slice(0, 80)}” cannot be the name of a model` }
  const choice = carryChoice(to), was = now === undefined ? {} : carryChoice(now)
  // Fixing what it already runs on is no other choice, so there is still the same one to go back to.
  const before = now !== undefined && same(was, choice) ? now.before : was
  return { ok: true, teammate: { ...mate, engine: { ...choice, by: how.by, at: how.at, ...(how.why === undefined ? {} : { why: how.why }), ...(how.fixed === true ? { fixed: true as const } : {}), ...(before === undefined ? {} : { before }) } } }
}

/** Back to what it ran on before, on the person's word. Once: what is undone has nothing before it. */
export function undoEngine(mate: PersistedTeammate, at: number): Changed {
  const before = mate.engine?.before
  if (before === undefined) return { ok: false, reason: `There is no earlier choice for ${mate.name}` }
  return { ok: true, teammate: { ...mate, engine: { ...carryChoice(before), by: 'you', at } } }
}
