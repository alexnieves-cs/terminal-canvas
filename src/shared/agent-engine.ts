import { BACKEND_IDS, BACKENDS, backendOf, carryBackend, type AgentBackend } from './agent-backends'
import { MODEL_PATTERN, type AgentOptions } from './cost'
import { isRecord } from './guards'
import { insideDirectory } from './work-scope'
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

const chosen = (e: EngineChoice | undefined): e is EngineChoice => e !== undefined && (e.backend !== undefined || e.model !== undefined)

/** What was chosen for the agent itself, which comes before its task's. Undefined where nothing was. */
export const ownEngine = (mate: Mate): EngineChoice | undefined => (chosen(mate?.engine) ? mate.engine : undefined)

/**
 * What a new conversation is started with: the agent's own choice, or the task's, or the app's default.
 * `laneOptions` is the registry's: codex starts in a sandbox where it can change nothing, and an agent that was to
 * build there would say so politely and be done. Only in a lane, which is a copy: anywhere else that would be the
 * right to change the person's own files without asking.
 */
export function startOn(mate: Mate, item: Tasked, inLane: boolean): { backend?: AgentBackend; agentOptions?: AgentOptions } {
  const own = ownEngine(mate)
  const backend = backendOf(own ?? item), row = BACKENDS[backend], model = own?.model
  const agentOptions: AgentOptions = { ...(inLane ? row.laneOptions : {}), ...(model === undefined || !row.takesModel ? {} : { model }) }
  return { ...carryBackend({ backend }), ...(Object.keys(agentOptions).length === 0 ? {} : { agentOptions }) }
}

/**
 * A step of a task's plan. Its folder is typed into the plan, or the task's lane, or absent while the task has none:
 * then the conversation opens wherever the person was last, and that is not a lane.
 */
export function startStep(mate: Mate, item: Tasked, lane: string | undefined, cwd: string | undefined): ReturnType<typeof startOn> {
  return startOn(mate, item, lane !== undefined && lane !== '' && cwd !== undefined && insideDirectory(lane, cwd))
}

/**
 * The options where it really starts. A folder that is gone becomes the home folder (`resolveCwd`), and the right to
 * write was given for the folder that was asked for: it does not go along.
 */
export function optionsWhere<T extends { agentOptions?: AgentOptions }>(spec: T, sameFolder: boolean): T {
  return sameFolder || spec.agentOptions?.sandbox === undefined ? spec : { ...spec, agentOptions: { ...spec.agentOptions, sandbox: 'read-only' } }
}

export type Changed = { ok: true; teammate: PersistedTeammate } | { ok: false; reason: string }

const same = (a: EngineChoice, b: EngineChoice): boolean => chosen(a) === chosen(b) && backendOf(a) === backendOf(b) && a.model === b.model

/**
 * Another CLI or model for an agent. The lead may not touch one the person has
 * fixed, and only the person can fix one. `why` is the one line that is shown with it.
 */
export function changeEngine(mate: PersistedTeammate, to: EngineChoice, how: Pick<AgentEngine, 'by' | 'at' | 'why' | 'fixed'>): Changed {
  const row = BACKENDS[backendOf(to)], now = mate.engine
  if (how.by === 'lead' && now?.fixed === true) return { ok: false, reason: `You fixed what ${mate.name} runs on, so the lead leaves it` }
  if (to.model !== undefined && !row.takesModel) return { ok: false, reason: `${row.label} chooses its own model: the app has no way to tell it which` }
  if (to.model !== undefined && !MODEL_PATTERN.test(to.model)) return { ok: false, reason: `“${to.model.slice(0, 80)}” cannot be the name of a model` }
  const choice = carryChoice({ backend: backendOf(to), model: to.model }), was = now === undefined ? {} : { ...carryChoice(now), ...(now.fixed === true ? { fixed: true as const } : {}) }
  // Fixing what it already runs on is no other choice, so there is still the same one to go back to.
  const before = now !== undefined && same(now, choice) ? now.before : was
  return { ok: true, teammate: { ...mate, engine: { ...choice, by: how.by, at: how.at, ...(how.why === undefined ? {} : { why: how.why }), ...(how.by === 'you' && how.fixed === true ? { fixed: true as const } : {}), ...(before === undefined ? {} : { before }) } } }
}

/**
 * Back to what was chosen before, on the person's word. Once: what is undone has nothing before it. Back to nothing
 * chosen leaves the record that the person did it, so whoever chooses next can see it was taken back.
 */
export function undoEngine(mate: PersistedTeammate, at: number): Changed {
  const before = mate.engine?.before
  if (before === undefined) return { ok: false, reason: `There is no earlier choice for ${mate.name}` }
  return { ok: true, teammate: { ...mate, engine: { ...carryChoice(before), by: 'you', at, ...(before.fixed === true ? { fixed: true as const } : {}) } } }
}

/** One backend this build knows and a model that can be a name, or null: half a choice would run the agent on something nobody chose. */
function readChoice(raw: unknown): EngineChoice | null {
  if (!isRecord(raw)) return null
  const { backend, model } = raw
  if (backend !== undefined && !(BACKEND_IDS as readonly unknown[]).includes(backend)) return null
  if (model !== undefined && !(typeof model === 'string' && MODEL_PATTERN.test(model))) return null
  return carryChoice({ backend: backend as AgentBackend | undefined, model })
}

/** The record as it was saved, or null when it cannot be trusted. */
export function readEngine(raw: unknown): AgentEngine | null {
  const choice = readChoice(raw)
  if (choice === null || !isRecord(raw) || (raw.by !== 'you' && raw.by !== 'lead') || typeof raw.at !== 'number' || !Number.isFinite(raw.at)) return null
  const before = readChoice(raw.before), fixed = (r: unknown): { fixed?: true } => (isRecord(r) && r.fixed === true ? { fixed: true } : {})
  return { ...choice, by: raw.by, at: raw.at, ...(typeof raw.why === 'string' ? { why: raw.why } : {}), ...(raw.by === 'you' ? fixed(raw) : {}), ...(before === null ? {} : { before: { ...before, ...fixed(raw.before) } }) }
}
