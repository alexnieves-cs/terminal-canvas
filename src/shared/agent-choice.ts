import { BACKENDS, BACKEND_IDS, backendOf, backendOffered, type AgentBackend } from './agent-backends'
import { changeEngine } from './agent-engine'
import { engineName, supportRow } from './agent-support'
import { planRoom, type EngineFacts, type EngineModel } from './plan-use'
import type { EngineChoice, PersistedTeammate } from './teammates'

/**
 * M1251. WHO SHOULD RUN ON WHAT. The judgment behind the lead's choice, and
 * what is wrong with an agent CLI before any work is given to it.
 *
 * The lead chooses for an agent once, when it hires it, and only for one nobody
 * has chosen for. Every choice has its reason in one line. What it goes by is
 * what the makers themselves say (`plan-use.ts`): no model is named here.
 *
 * Pure. `verify:one-agents-use`.
 */

export const factsOf = (facts: readonly EngineFacts[], backend: AgentBackend): EngineFacts | undefined => facts.find((f) => f.backend === backend)

export interface EngineProblem {
  why: string
  /** What the person can do about it, and the line to paste for it. */
  fix: string
  line?: string
  /** What to do when that was not enough. */
  then?: string
  /** It may work all the same: nothing that shows a sign-in was found, and the CLI was not asked. */
  maybe?: true
}

/** What is in the way of this CLI, or null. Nothing known is nothing wrong. */
export function engineProblem(facts: readonly EngineFacts[], backend: AgentBackend, optIn: boolean): EngineProblem | null {
  const f = factsOf(facts, backend), name = engineName(backend), cli = supportRow(BACKENDS[backend].binary)
  if (!backendOffered(backend, optIn)) return { why: `${name} is still being tried out and is switched off`, fix: 'Turn on more agents in the current app’s settings, or choose another' }
  if (f === undefined) return null
  if (!f.installed) return cli === null ? { why: 'No command is set for your own agent', fix: 'Set one in the current app’s settings' } : { why: `${name} is not installed`, fix: 'Paste this into a terminal to install it', line: cli.install, then: 'If it is still not found after that, open the app again' }
  if (cli === null || f.signedIn === true || (f.signedIn === undefined && f.signIn !== 'none')) return null
  const line = { fix: 'Paste this into a terminal and sign in', line: cli.signIn }
  return f.signedIn === false ? { why: `Nobody is signed in to ${name}`, ...line } : { why: `No sign-in to ${name} was found on this Mac`, ...line, maybe: true }
}

/** Ready beyond doubt: only then does the lead give it to an agent on its own. */
export const sure = (facts: readonly EngineFacts[], b: AgentBackend, optIn: boolean): boolean => {
  const f = factsOf(facts, b)
  return f !== undefined && engineProblem(facts, b, optIn) === null && (f.signedIn === true || f.signIn === 'found')
}

/** The maker says it is for small work. Words like "fast" alone are not that: makers say it of their main model too. */
const LIGHT = /\b(simple|simpler|easy|easier|quick|quicker|small|smaller|light|lighter)\s+(\w+\s+)?(tasks?|work|answers?|jobs?|edits?|changes?)\b/i
const OLD = /\b(legacy|previous|older)\b/i
/** The maker has a newer one in its place. */
export const isOld = (m: EngineModel): boolean => m.older === true || OLD.test(m.says)

/** The first current model the maker calls right for small work. None when the standard one already is that. */
export function lightModel(f: EngineFacts | undefined): EngineModel | undefined {
  if (f === undefined || f.models.kind === 'none' || !BACKENDS[f.backend].takesModel) return undefined
  const fits = (m: EngineModel): boolean => !isOld(m) && LIGHT.test(m.says)
  return f.models.models.some((m) => m.standard === true && fits(m)) ? undefined : f.models.models.find(fits)
}

/** The model an agent is on, as far as the list knows it: told nothing, the CLI runs its standard one. */
export function modelOf(facts: readonly EngineFacts[], mate: Pick<PersistedTeammate, 'engine'> | undefined): EngineModel | undefined {
  const f = factsOf(facts, backendOf(mate?.engine ?? {})), told = mate?.engine?.model
  if (f === undefined || f.models.kind === 'none') return told === undefined ? undefined : { value: told, name: told, says: '' }
  return told === undefined ? f.models.models.find((m) => m.standard) : f.models.models.find((m) => m.value === told || m.runs === told) ?? { value: told, name: told, says: '' }
}

const makerOf = (on: EngineChoice): string => BACKENDS[backendOf(on)].binary
const maker = (mate: Pick<PersistedTeammate, 'engine'>): string => makerOf(mate.engine ?? {})
const clip = (s: string): string => { const c = [...s]; return c.length > 60 ? `${c.slice(0, 59).join('').trimEnd()}…` : s }

export interface StaffInput {
  /** Everybody who will be in the room, those being hired among them. */
  hands: readonly PersistedTeammate[]
  tasks: readonly { title: string; small?: true }[]
  facts: readonly EngineFacts[]
  /** `labs.agents`. */
  optIn: boolean
  at: number
}

/** The teammates whose engine the lead chooses, to be saved. Those not returned stay as they are. */
export function staff(input: StaffInput): PersistedTeammate[] {
  const { facts, optIn, at } = input, changed = new Map<string, PersistedTeammate>()
  const team = (): PersistedTeammate[] => input.hands.map((h) => changed.get(h.id) ?? h)
  const open = (): PersistedTeammate[] => team().filter((h) => h.engine === undefined)
  const give = (h: PersistedTeammate, to: { backend: AgentBackend; model?: string }, why: string): void => {
    const r = changeEngine(h, to, { by: 'lead', at, why })
    if (r.ok) changed.set(h.id, r.teammate)
  }
  const ready = BACKEND_IDS.filter((b) => sure(facts, b, optIn) && planRoom(factsOf(facts, b)?.plan, at, modelOf(facts, { engine: { backend: b, by: 'lead', at } })).kind !== 'out')

  // What a hire would run on is not there: somebody who is, for everybody.
  const usual = backendOf({}), problem = engineProblem(facts, usual, optIn)
  if (problem !== null && problem.maybe !== true && ready[0] !== undefined) {
    const [one] = ready, two = ready.find((b) => BACKENDS[b].binary !== BACKENDS[one].binary), free = open()
    // The others count too: you may have chosen for one of them.
    const mixed = team().some((h) => h.engine !== undefined && maker(h) !== BACKENDS[one].binary && maker(h) !== BACKENDS[usual].binary)
    free.forEach((h, i) => { const b = two !== undefined && !mixed && input.hands.length >= 3 && i === free.length - 1 ? two : one; give(h, { backend: b }, `${problem.why}, so ${h.name} runs on ${engineName(b)}`) })
    return [...changed.values()]
  }

  // Whoever checks sees more when they are not of the maker that built.
  if (input.hands.length >= 3 && new Set(team().map(maker)).size === 1) {
    const other = ready.find((b) => BACKENDS[b].binary !== maker(team()[0])), last = open().at(-1)
    if (other !== undefined && last !== undefined) give(last, { backend: other }, `The others run on ${engineName(backendOf(team()[0]?.engine ?? {}))}. ${last.name} runs on ${engineName(other)}, because another maker’s agent finds other faults`)
  }

  // With three, the lighter one has to be right for all of it: everybody builds sooner or later.
  const small = input.tasks.filter((t) => t.small === true), first = open()[0], light = lightModel(factsOf(facts, usual))
  const has = team().some((h) => light !== undefined && h.engine?.model === light.value)
  if (light !== undefined && first !== undefined && !has && ready.includes(usual) && small.length > 0 && (input.hands.length > 3 || small.length === input.tasks.length)) {
    give(first, { backend: usual, model: light.value }, `“${clip((small[0] as { title: string }).title)}” is small, and ${engineName(usual)} describes ${light.name} as “${clip(light.says)}”`)
  }
  return [...changed.values()]
}

/**
 * Who of those free goes first, lower before higher. A preference and never a
 * refusal: with nobody better the same agents do it. `on` is what it would run on, and `builders` what those
 * conversations really ran on: a task can name a program for an agent nobody chose for.
 */
export function rankFor(on: EngineChoice, piece: { stage: string; small?: true; builders: readonly EngineChoice[] }, facts: readonly EngineFacts[]): number {
  const now = modelOf(facts, { engine: { by: 'lead', at: 0, ...on } }), light = now !== undefined && now.value === lightModel(factsOf(facts, backendOf(on)))?.value
  const builds = piece.stage === 'building' || piece.stage === 'fixing'
  const sameMaker = !builds && piece.builders.some((b) => makerOf(b) === makerOf(on))
  return (sameMaker ? 1 : 0) + (light ? (builds && piece.small === true ? -1 : 2) : 0)
}
