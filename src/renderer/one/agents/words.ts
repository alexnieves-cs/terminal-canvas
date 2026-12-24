import { BACKENDS, backendOf, type AgentBackend } from '@shared/agent-backends'
import { modelOf } from '@shared/agent-choice'
import { engineName } from '@shared/agent-support'
import type { EngineFacts, PlanWindow } from '@shared/plan-use'
import type { AgentEngine, EngineChoice } from '@shared/teammates'
import { dollars, type Spent } from './record'

/** M1252. What a profile says, apart from how it is drawn. Pure. `verify-one-agents-profile.cjs`. */

const clock = (at: number): string => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
/** "at 14:02", and the day where it is not today. */
export function when(at: number, now: number): string {
  const d = new Date(at)
  return d.toDateString() === new Date(now).toDateString() ? `at ${clock(at)}` : `on ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} at ${clock(at)}`
}

/** "Claude Code, Sonnet". Without a model it is the program's own choice, by name where the list says which that is. */
export function engineWords(choice: EngineChoice | undefined, facts: readonly EngineFacts[]): string {
  const model = modelOf(facts, choice === undefined ? undefined : { engine: { by: 'you', at: 0, ...choice } })
  return `${engineName(backendOf(choice ?? {}))}${model === undefined ? '' : `, ${model.name}`}`
}

/** Who chose it, and why. */
export function choseWords(engine: AgentEngine | undefined, now: number): string {
  if (engine === undefined) return 'Nobody has chosen for it. A task that names another program gets that one.'
  const nothing = engine.backend === undefined && engine.model === undefined
  if (engine.by === 'lead') return `The lead chose this ${when(engine.at, now)}.${engine.why === undefined ? '' : ` ${engine.why.replace(/[.]?$/, '.')}`}`
  return nothing ? `You took the last choice back ${when(engine.at, now)}.` : `You chose this ${when(engine.at, now)}${engine.fixed === true ? ', for good. The lead leaves it alone.' : '.'}`
}

/**
 * What it is at work on is still on what its conversation began with: a choice is for the next piece of work.
 * Undefined when there is nothing in its hands, or it is the same.
 */
export function stillWords(now: { backend?: AgentBackend } | undefined, engine: EngineChoice | undefined, changedAt: number | undefined, startedAt: number | undefined): string | undefined {
  if (now === undefined) return undefined
  if (backendOf(now) !== backendOf(engine ?? {})) return `What it has in hand stays on ${engineName(backendOf(now))}. This is for its next piece of work.`
  return changedAt !== undefined && startedAt !== undefined && changedAt > startedAt ? 'What it has in hand stays as it was. This is for its next piece of work.' : undefined
}

export const windowWords = (w: PlanWindow): string => `${w.name}${w.only === undefined ? '' : `, ${w.only}`}`
/** Never more than whole percents: the makers give no more. */
export const percent = (used: number): string => `${Math.round(used * 100)}%`
export function opensWords(w: PlanWindow, now: number): string {
  if (w.resetsAt === undefined) return ''
  return w.resetsAt <= now ? 'It has opened again since' : `Opens again ${when(w.resetsAt, now)}`
}

const conversations = (n: number): string => (n === 1 ? '1 conversation' : `${n} conversations`)
/** What it has cost, or that nobody says. Never a guess and never "free". */
export function costWords(spent: Spent, backend: AgentBackend): string {
  const more = spent.unknown === 0 ? '' : `. ${spent.unknown} more ${spent.unknown === 1 ? 'is' : 'are'} not counted, because what ${spent.unknown === 1 ? 'it' : 'they'} cost is not known here`
  if (spent.said + spent.silent === 0) return spent.unknown === 0 ? 'Nothing yet: it has had no conversation' : `What its ${spent.unknown === 1 ? 'conversation' : 'conversations'} cost is not known here`
  if (spent.usd === undefined) return `${BACKENDS[backend].reportsCost ? 'No figure yet. It comes with the end of a turn' : `${engineName(backend)} does not say what it costs`}${more}`
  return `${dollars(spent.usd)} over ${conversations(spent.said)}${spent.silent === 0 ? '' : `. ${conversations(spent.silent)} gave no figure`}${more}`
}
