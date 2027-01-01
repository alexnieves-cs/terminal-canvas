import type { AgentBackend } from './agent-backends'
import type { SignInEvidence } from './env-report'
import { isRecord } from './guards'
import type { RateLimitState } from './rate-limit'

/**
 * M1251. WHAT EACH AGENT CLI SAYS ABOUT ITSELF: the models it can run, whether
 * somebody is signed in, and how much of the plan is used.
 *
 * All of it is the CLI's own answer, with the time it was given. What a CLI
 * does not say is `silent` with a sentence, never a zero and never an
 * estimate: "we do not know" and "nothing is used" must not look the same.
 *
 * Pure. `main/plan-use.ts` does the asking. `verify:one-agents-use`.
 */

export interface EngineModel {
  /** What the CLI is told. */
  value: string
  name: string
  /** The maker's own words about it, as they came. */
  says: string
  /** The one it runs when it is told nothing. */
  standard?: true
  /** What the name stands for today, where the CLI says. */
  runs?: string
  /** The CLI keeps it out of its first list. */
  older?: true
}

export interface PlanWindow {
  /** "5 hours", "7 days". */
  name: string
  /** 0 to 1. The maker's figure. */
  used: number
  /** When it opens again, in ms. */
  resetsAt?: number
  /** It counts one model's use and no other's, by the name the maker gives it. */
  only?: string
  /** When it was said, where that is before the rest of the report. */
  at?: number
}

export type PlanUse =
  | { kind: 'reported'; at: number; plan?: string; windows: PlanWindow[]; /** The service itself says no more now. */ stopped?: true; /** And until when, in ms. */ opensAt?: number }
  | { kind: 'silent'; why: string }

export interface EngineFacts {
  backend: AgentBackend
  installed: boolean
  version?: string
  /** Evidence only (`sign-in-evidence.ts`): `none` is "no sign-in was found", not "signed out". */
  signIn?: SignInEvidence
  /** The CLI's own word, where it gives one. It outranks the evidence. */
  signedIn?: boolean
  models: { kind: 'list'; at: number; models: EngineModel[] } | { kind: 'none'; why: string }
  plan: PlanUse
}

/** What asking one CLI brought. A part it did not answer is absent. */
export interface EngineAnswer { models?: EngineModel[]; signedIn?: boolean; plan?: PlanUse }

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : [])
/** Both makers give a percentage. */
const share = (v: unknown): number | undefined => { const n = num(v); return n === undefined || n < 0 ? undefined : n / 100 }

/** "300" minutes as a person says it. */
export function spanWords(minutes: number): string {
  const [n, unit] = minutes % 1440 === 0 ? [minutes / 1440, 'day'] : minutes % 60 === 0 ? [minutes / 60, 'hour'] : [minutes, 'minute']
  return `${n} ${unit}${n === 1 ? '' : 's'}`
}

/* ── Claude Code: control requests on a process that is given no message ── */

/** `initialize`: its models, as `/model` lists them. */
export function claudeModels(raw: unknown): EngineModel[] | undefined {
  if (!isRecord(raw) || !Array.isArray(raw.models)) return undefined
  const all = list(raw.models).flatMap((m): EngineModel[] => {
    const value = str(m.value), runs = str(m.resolvedModel)
    return value === undefined ? [] : [{ value, name: str(m.displayName) ?? value, says: str(m.description) ?? '', ...(runs === undefined ? {} : { runs }), ...(m.overflow === true ? { older: true as const } : {}) }]
  })
  // "default" is not a model but the absence of a choice: the row it stands for is the standard one.
  const standing = all.find((m) => m.value === 'default')?.runs
  let marked = false
  return all.filter((m) => m.value !== 'default').map((m) => { const is = !marked && standing !== undefined && m.runs === standing; if (is) marked = true; return is ? { ...m, standard: true } : m })
}

/** `get_usage`. The SDK calls the shape unstable, so every part is read on its own and one that is not there is left out. */
export function claudePlan(raw: unknown, at: number): PlanUse {
  const silent: PlanUse = { kind: 'silent', why: 'Claude Code reports no plan limits for this sign-in' }
  if (!isRecord(raw) || raw.rate_limits_available !== true || !isRecord(raw.rate_limits)) return silent
  const limits = raw.rate_limits
  const read = (w: unknown, name: string, only?: string): PlanWindow[] => {
    if (!isRecord(w)) return []
    const used = share(w.utilization), when = str(w.resets_at), resetsAt = when === undefined ? NaN : Date.parse(when)
    return used === undefined ? [] : [{ name, used, ...(Number.isFinite(resetsAt) ? { resetsAt } : {}), ...(only === undefined ? {} : { only }) }]
  }
  const scoped = list(limits.model_scoped).flatMap((w) => { const only = str(w.display_name); return only === undefined ? [] : read(w, '7 days', only) })
  // Before it had that list it gave a model's share a key of its own: `seven_day_<model>`. One with more words in it is not a model's.
  const keyed = scoped.length > 0 ? [] : Object.keys(limits).flatMap((key) => { const only = /^seven_day_([a-z]+)$/.exec(key)?.[1]; return only === undefined ? [] : read(limits[key], '7 days', only.charAt(0).toUpperCase() + only.slice(1)) })
  const windows = [...read(limits.five_hour, '5 hours'), ...read(limits.seven_day, '7 days'), ...keyed, ...scoped]
  const plan = str(raw.subscription_type)
  return windows.length === 0 ? silent : { kind: 'reported', at, ...(plan === undefined ? {} : { plan }), windows }
}

/** What a running conversation was told in passing (`rate_limit_event`), which is newer than the last time anybody asked. */
export function claudeTold(state: RateLimitState): PlanUse | undefined {
  if (state.kind === 'none') return undefined
  const { five_hour: five, seven_day: seven } = state.windows
  const windows = ([['5 hours', five], ['7 days', seven]] as const).flatMap(([name, w]): PlanWindow[] => (w === undefined ? [] : [{ name, used: w.utilization, resetsAt: w.resetsAt * 1000 }]))
  // A no is a no and not a figure. A time that is not ahead of it was not given (`foldRateLimit` puts its own there).
  if (state.kind === 'limited') return { kind: 'reported', at: state.at, windows, stopped: true, ...(state.until * 1000 > state.at ? { opensAt: state.until * 1000 } : {}) }
  return windows.length === 0 ? undefined : { kind: 'reported', at: state.at, windows }
}

/**
 * What was asked for, and what a conversation was told in passing. The later one wins, but in passing only some of
 * the windows are named: the others stay, with the time they are from.
 */
export function laterPlan(asked: PlanUse, told: PlanUse | undefined): PlanUse {
  if (told === undefined || told.kind === 'silent') return asked
  if (asked.kind === 'silent') return told
  if (told.at <= asked.at) return asked
  const rest = asked.windows.filter((w) => !told.windows.some((t) => t.name === w.name && t.only === w.only)).map((w) => ({ ...w, at: w.at ?? asked.at }))
  return { ...told, ...(asked.plan === undefined ? {} : { plan: asked.plan }), windows: [...told.windows, ...rest] }
}

/* ── Codex: its app-server, asked without starting a thread ── */

/** `model/list`. */
export function codexModels(raw: unknown): EngineModel[] | undefined {
  if (!isRecord(raw) || !Array.isArray(raw.data)) return undefined
  return list(raw.data).flatMap((m): EngineModel[] => {
    const value = str(m.model) ?? str(m.id)
    return value === undefined || m.hidden === true ? [] : [{ value, name: str(m.displayName) ?? value, says: str(m.description) ?? '', ...(m.isDefault === true ? { standard: true as const } : {}) }]
  })
}

/** `account/read`: whether, never who. */
export const codexSignedIn = (raw: unknown): boolean | undefined => (!isRecord(raw) || !('account' in raw) ? undefined : isRecord(raw.account) || raw.requiresOpenaiAuth === false)

/** `account/rateLimits/read`. */
export function codexPlan(raw: unknown, at: number): PlanUse {
  const silent: PlanUse = { kind: 'silent', why: 'Codex reports no plan limits for this sign-in' }
  // An error, which says nothing about the sign-in: the line may only have been down.
  if (!isRecord(raw)) return { kind: 'silent', why: 'Codex did not say how much of a plan is used' }
  const by = isRecord(raw.rateLimitsByLimitId) ? Object.values(raw.rateLimitsByLimitId).filter(isRecord) : []
  const buckets = by.length > 0 ? by : isRecord(raw.rateLimits) ? [raw.rateLimits] : []
  const windows = buckets.flatMap((b) => [b.primary, b.secondary].flatMap((w): PlanWindow[] => {
    if (!isRecord(w)) return []
    const used = share(w.usedPercent), mins = num(w.windowDurationMins), at = num(w.resetsAt), only = b.limitId === 'codex' || by.length < 2 ? undefined : str(b.limitName) ?? str(b.limitId)
    return used === undefined ? [] : [{ name: mins === undefined ? 'plan' : spanWords(mins), used, ...(at === undefined ? {} : { resetsAt: at * 1000 }), ...(only === undefined ? {} : { only }) }]
  }))
  const plan = str(buckets[0]?.planType), stopped = raw.ordinaryUsageAllowed === false
  return windows.length === 0 && !stopped ? silent : { kind: 'reported', at, ...(plan === undefined ? {} : { plan }), windows, ...(stopped ? { stopped: true as const } : {}) }
}

/* ── What it means for the next piece of work ── */

/** From here a window counts as nearly used. */
export const NEAR = 0.85

export type PlanRoom =
  /** Nothing in the way, or nothing is known: only a figure that was reported may slow anybody down. */
  | { kind: 'open' }
  | { kind: 'near'; window: PlanWindow }
  /** No more until then. `until` is absent when the maker did not say. */
  | { kind: 'out'; window?: PlanWindow; until?: number }

/** Whether a window counts this model's use. A window for one model says nothing about an agent on another. */
const counts = (w: PlanWindow, model: EngineModel | undefined): boolean => w.only === undefined || (model !== undefined && [model.name, model.value, model.runs ?? ''].some((n) => n.toLowerCase().includes((w.only as string).toLowerCase())))

/** How long a no without a time stands, where no window it named is still ahead. Nothing else might ever take it back: no work is given, so nobody hears a yes. */
const NO_STANDS = 30 * 60_000
/** Whether the service's own no still counts. */
export const noStands = (use: Extract<PlanUse, { kind: 'reported' }>, now: number): boolean =>
  // With every window it named open again, that word is old.
  use.stopped === true && (use.opensAt !== undefined ? use.opensAt > now : use.windows.some((w) => w.resetsAt !== undefined && w.resetsAt > now) || (now - use.at < NO_STANDS && (use.windows.length === 0 || use.windows.some((w) => w.resetsAt === undefined))))

export function planRoom(use: PlanUse | undefined, now: number, model?: EngineModel): PlanRoom {
  if (use === undefined || use.kind === 'silent') return { kind: 'open' }
  // A window that has opened again since it was reported says nothing about now.
  const live = use.windows.filter((w) => counts(w, model) && (w.resetsAt === undefined || w.resetsAt > now))
  const full = live.filter((w) => w.used >= 1).sort((a, b) => (b.resetsAt ?? Infinity) - (a.resetsAt ?? Infinity))[0]
  if (full !== undefined) return { kind: 'out', window: full, ...(full.resetsAt === undefined ? {} : { until: full.resetsAt }) }
  if (use.opensAt !== undefined && noStands(use, now)) return { kind: 'out', until: use.opensAt }
  const worst = [...live].sort((a, b) => b.used - a.used)[0]
  if (use.opensAt === undefined && noStands(use, now)) return { kind: 'out', ...(worst === undefined ? {} : { window: worst, ...(worst.resetsAt === undefined ? {} : { until: worst.resetsAt }) }) }
  return worst !== undefined && worst.used >= NEAR ? { kind: 'near', window: worst } : { kind: 'open' }
}
