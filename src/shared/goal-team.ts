import { isRecord } from './guards'
import { approvalRisk } from './approval-risk'
import {
  carryTaskPlan, parseTaskPlan, withStep, PLAN_STEPS_MAX,
  type PlanStep, type PlanStepView, type TaskPlan, type TeamRun
} from './task-plan'

/**
 * M903–M905. SAY THE GOAL, THE CANVAS STAFFS IT.
 *
 * A task plan (M327) already says who does what, what each step waits on and
 * what counts as done — but a person had to write it, and then start every
 * step by hand. This module adds the two halves that were missing:
 *
 * - **A DRAFT from a goal.** The person types an outcome; a planner agent
 *   (main's one headless run, `team-draft.ts`) answers with a team as DATA —
 *   never a running process. When no agent can answer, `heuristicTeam` drafts
 *   one from the words alone, so the door never dead-ends. Either way the
 *   result goes through ONE normaliser (`normalizeTeam`), which is where the
 *   rules live: at most `TEAM_AGENTS_MAX` agents, a check whose command is
 *   high risk loses the command, and the plan always ends in the person's
 *   review. A draft starts nothing (`TaskPlan.draft`).
 *
 * - **A RUN the person consents to once.** `armRun` is the only way a step
 *   starts without its own press. `autopilotMoves` reads the DERIVED step
 *   states (`planView`) and answers what to do next: start the ready agents,
 *   run the ready checks, or PAUSE with a sentence. It never decides past a
 *   failure: a failed check, a stopped agent, a cancelled step or the start
 *   cap each pause the run, and a failed check is continued only by the
 *   person's "Add a fix step" (`repairPlan`), so spending more is always
 *   asked. The review step is the person's and is never started for them.
 *
 * Pure: no DOM, no node, no React. `verify:goal-team`.
 */

/** Agents a drafted team may hold. More writers in one lane than this is a merge fight, not a team. */
export const TEAM_AGENTS_MAX = 4
export const TEAM_GOAL_MAX = 2000
/** Fix steps a run may add before the person has to rethink the plan. */
export const TEAM_REPAIRS_MAX = 3
const COMMAND_MAX = 200

/* ── What the planner is asked, and how its answer is read ─────────────── */

/** What main tells the planner about the folder, read by main (never the files' contents). */
export interface TeamContext {
  /** `name: command` for each package.json script, the first few. */
  scripts: string[]
  /** Top-level names in the folder, so the plan can name real places. */
  entries: string[]
}

export interface TeamDraftRequest {
  goal: string
  /** Where the team will work: the task's lane, or a folder. Main reads its context from here. */
  cwd?: string
  /** The task's declared check, offered to the plan's check step. */
  check?: string
}

export type TeamDraftResult =
  | { kind: 'team'; plan: TaskPlan; summary: string; dropped: string[] }
  | { kind: 'refused'; reason: string }

export const TEAM_SCHEMA = {
  type: 'object',
  required: ['summary', 'steps'],
  properties: {
    summary: { type: 'string', description: 'One sentence on how the team splits the work.' },
    steps: {
      type: 'array',
      maxItems: PLAN_STEPS_MAX,
      items: {
        type: 'object',
        required: ['id', 'title', 'kind', 'role', 'dependsOn', 'expected'],
        properties: {
          id: { type: 'string', description: 'Short kebab-case id, unique in the plan.' },
          title: { type: 'string', description: 'What the step does, as a short verb phrase.' },
          kind: { type: 'string', enum: ['agent', 'check', 'review'] },
          role: { type: 'string', description: 'Who does it, e.g. "backend agent", "test agent", "you".' },
          dependsOn: { type: 'array', items: { type: 'string' } },
          expected: { type: 'string', description: 'What done looks like for this step, concretely.' },
          command: { type: 'string', description: 'For a check step only: one shell command that exits 0 when the work is right.' }
        }
      }
    }
  }
} as const

export const TEAM_SYSTEM_PROMPT = [
  'You plan a small team of coding agents for one goal in one repository. You do not do the work; you answer with the plan as data.',
  `Use 1 to ${TEAM_AGENTS_MAX} agent steps. Give each agent a separate responsibility that touches different files, so agents running at the same time do not edit the same code.`,
  'Make an agent step wait for another (dependsOn) only when it truly needs the other\'s result, for example tests that need the code to exist.',
  'Add at least one check step whose command proves the work, using the project\'s own scripts when they exist (for example "npm test"). A check command is one line and never deletes, pushes, publishes or installs anything.',
  'End with exactly one review step (kind "review", role "you") that waits for the checks. The person reviews; never plan a merge or a deploy.',
  'Every "expected" says concretely what done looks like for that step.'
].join(' ')

export function teamPrompt(goal: string, context: TeamContext | undefined, check: string | undefined): string {
  const lines = [`Goal: ${goal.trim()}`]
  if (check !== undefined && check.trim() !== '') lines.push(`The task already declares this check: ${check.trim()}`)
  if (context !== undefined && context.scripts.length > 0) lines.push(`The project's scripts: ${context.scripts.join('; ')}`)
  if (context !== undefined && context.entries.length > 0) lines.push(`Top-level files and folders: ${context.entries.join(', ')}`)
  return lines.join('\n')
}

/** The answer of `claude -p --output-format json --json-schema …`: its structured output, or why not. */
export function parseTeamReply(raw: unknown, input: { goal: string; check?: string; now: number }): TeamDraftResult {
  if (typeof raw !== 'string' || raw.trim() === '') return { kind: 'refused', reason: 'the planner answered nothing' }
  let envelope: unknown
  try { envelope = JSON.parse(raw) } catch { envelope = undefined }
  if (!isRecord(envelope)) return { kind: 'refused', reason: 'the planner answered with something that is not a plan' }
  if (envelope.type === 'result' && envelope.is_error === true) {
    return { kind: 'refused', reason: `the planner could not answer: ${typeof envelope.result === 'string' ? envelope.result.slice(0, 200) : 'an error with no message'}` }
  }
  const obj = envelope.type === 'result' ? envelope.structured_output : envelope
  if (!isRecord(obj) || !Array.isArray(obj.steps)) return { kind: 'refused', reason: 'the planner answered with something that is not a plan' }
  const summary = typeof obj.summary === 'string' ? obj.summary.trim().slice(0, 300) : ''
  const team = normalizeTeam(obj.steps, input)
  if (team.kind === 'refused') return team
  return { kind: 'team', plan: team.plan, summary, dropped: team.dropped }
}

/* ── The one normaliser ─────────────────────────────────────────────────── */

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'step'

/** Why a check command may not run on its own, or undefined when it may. */
export function checkCommandRefusal(command: string): string | undefined {
  const c = command.trim()
  if (c === '') return 'it is empty'
  if (c.length > COMMAND_MAX) return `it is longer than ${COMMAND_MAX} characters`
  if (/[\r\n]/.test(c)) return 'it is more than one line'
  if (approvalRisk('Bash', { command: c }) === 'high') return 'it could delete, push or publish something'
  return undefined
}

/**
 * Field by field, then the team's rules. Everything an answer may not decide
 * (owners, start times, verified marks) is dropped: a draft has none of them.
 */
export function normalizeTeam(rawSteps: readonly unknown[], input: { goal: string; check?: string; now: number }): { kind: 'team'; plan: TaskPlan; dropped: string[] } | { kind: 'refused'; reason: string } {
  const warnings: string[] = []
  const decisions = rawSteps.filter(isRecord).map((s) => ({
    id: typeof s.id === 'string' && s.id.trim() !== '' ? slug(s.id) : typeof s.title === 'string' ? slug(s.title) : '',
    title: s.title, kind: s.kind, role: s.role, dependsOn: s.dependsOn, expected: s.expected,
    ...(typeof s.command === 'string' ? { command: s.command } : {})
  }))
  const parsed = parseTaskPlan({ steps: decisions, createdAt: input.now }, warnings)
  const dropped = [...warnings]
  let steps: PlanStep[] = parsed?.steps ?? []

  // Too many writers: keep the first ones, and nothing waits on a step that is gone.
  const agents = steps.filter((s) => s.kind === 'agent')
  if (agents.length > TEAM_AGENTS_MAX) {
    const cut = new Set(agents.slice(TEAM_AGENTS_MAX).map((s) => s.id))
    dropped.push(`${cut.size} more agent step${cut.size === 1 ? '' : 's'} (a team is at most ${TEAM_AGENTS_MAX} agents)`)
    steps = steps.filter((s) => !cut.has(s.id))
  }
  if (!steps.some((s) => s.kind === 'agent')) return { kind: 'refused', reason: 'the plan had no agent doing the work' }

  // A check command is one a run may start on its own, so it must be safe to.
  steps = steps.map((s) => {
    if (s.kind !== 'check') { const { command: _c, ...rest } = s; return rest }
    const command = s.command?.trim()
    if (command === undefined) return input.check !== undefined && input.check.trim() !== '' ? { ...s, command: input.check.trim() } : s
    const why = checkCommandRefusal(command)
    if (why === undefined) return { ...s, command }
    dropped.push(`${s.title}'s command, because ${why}`)
    const { command: _c, ...rest } = s
    return input.check !== undefined && input.check.trim() !== '' && checkCommandRefusal(input.check) === undefined ? { ...rest, command: input.check.trim() } : rest
  })

  // Only the person reviews, once, last.
  const reviews = steps.filter((s) => s.kind === 'review')
  if (reviews.length > 1) dropped.push(`${reviews.length - 1} extra review step${reviews.length === 2 ? '' : 's'}`)
  steps = steps.filter((s) => s.kind !== 'review')
  const idsLeft = new Set(steps.map((s) => s.id))
  steps = steps.map((s) => ({ ...s, dependsOn: s.dependsOn.filter((d) => idsLeft.has(d)) }))

  if (!steps.some((s) => s.kind === 'check') && input.check !== undefined && checkCommandRefusal(input.check) === undefined) {
    const sinks = steps.filter((s) => !steps.some((o) => o.dependsOn.includes(s.id))).map((s) => s.id)
    steps.push({ id: uniqueId(steps, 'check'), title: 'Run the checks', kind: 'check', role: 'check', dependsOn: sinks, expected: 'The check exits 0 in the lane with every change in it.', command: input.check.trim() })
  }
  const sinks = steps.filter((s) => !steps.some((o) => o.dependsOn.includes(s.id))).map((s) => s.id)
  const prior = reviews[reviews.length - 1]
  steps.push({
    id: prior?.id !== undefined && !idsLeft.has(prior.id) ? prior.id : uniqueId(steps, 'review'),
    title: prior?.title ?? 'Review the result', kind: 'review', role: 'you', dependsOn: sinks,
    expected: prior !== undefined && prior.expected.trim() !== '' ? prior.expected : 'The changes and the check evidence, read and then accepted or sent back.'
  })
  if (steps.length > PLAN_STEPS_MAX) return { kind: 'refused', reason: `the plan had more than ${PLAN_STEPS_MAX} steps` }

  const plan = carryTaskPlan({ createdAt: input.now, steps, goal: input.goal.trim().slice(0, TEAM_GOAL_MAX), draft: true })
  return { kind: 'team', plan, dropped }
}

function uniqueId(steps: readonly PlanStep[], base: string): string {
  if (!steps.some((s) => s.id === base)) return base
  for (let n = 2; ; n += 1) if (!steps.some((s) => s.id === `${base}-${n}`)) return `${base}-${n}`
}

/* ── A draft with no planner ───────────────────────────────────────────── */

/**
 * The goal's parts, as a person listed them: bullet or numbered lines first,
 * then sentences, then a top-level "and". At most `TEAM_AGENTS_MAX - 1`, so
 * a test agent still fits beside them.
 */
export function goalParts(goal: string): string[] {
  const clean = (s: string): string => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/[.;]+$/, '').trim()
  const lines = goal.split('\n').map(clean).filter((l) => l.length > 2)
  let parts = lines.length > 1 ? lines : goal.split(/(?<=[.;])\s+/).map(clean).filter((l) => l.length > 2)
  if (parts.length <= 1) parts = goal.split(/,?\s+and\s+(?=[a-z])/i).map(clean).filter((l) => l.length > 2)
  if (parts.length <= 1) return [clean(goal)].filter((l) => l !== '')
  return parts.slice(0, TEAM_AGENTS_MAX - 1)
}

const sentence = (s: string): string => (s.length === 0 ? s : s[0]!.toUpperCase() + s.slice(1))
const short = (s: string, max = 60): string => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s)

/** A team from the goal's words alone: one builder per part, a test agent, the check, the review. */
export function heuristicTeam(input: { goal: string; check?: string; now: number }): { kind: 'team'; plan: TaskPlan; dropped: string[] } | { kind: 'refused'; reason: string } {
  const parts = goalParts(input.goal)
  if (parts.length === 0) return { kind: 'refused', reason: 'say what you want done first; a sentence is enough' }
  const builders = parts.map((part, i) => ({
    id: parts.length === 1 ? 'build' : `build-${i + 1}`,
    title: parts.length === 1 ? 'Build it' : sentence(short(part)),
    kind: 'agent', role: parts.length === 1 ? 'implementation agent' : `agent for part ${i + 1}`, dependsOn: [],
    expected: parts.length === 1
      ? `${sentence(short(part, 160))}, committed in the lane, with a plain account of what changed.`
      : `This part done and committed in the lane, touching only what it needs: ${short(part, 160)}.`
  }))
  const steps: Record<string, unknown>[] = [
    ...builders,
    { id: 'tests', title: 'Write the tests', kind: 'agent', role: 'test agent', dependsOn: builders.map((b) => b.id), expected: 'Tests that fail without the change and pass with it, committed in the lane.' },
    { id: 'check', title: 'Run the checks', kind: 'check', role: 'check', dependsOn: ['tests'], expected: 'The check exits 0 in the lane with every change in it.' }
  ]
  return normalizeTeam(steps, input)
}

/* ── The picture: the team as columns, in the order it works ───────────── */

/** Step ids by how many waits sit in front of them; a cycle's steps go last together. */
export function teamColumns(plan: TaskPlan): string[][] {
  const byId = new Map(plan.steps.map((s) => [s.id, s]))
  const depth = new Map<string, number>()
  const visiting = new Set<string>()
  const of = (id: string): number => {
    const known = depth.get(id)
    if (known !== undefined) return known
    if (visiting.has(id)) return plan.steps.length
    visiting.add(id)
    const deps = (byId.get(id)?.dependsOn ?? []).filter((d) => byId.has(d))
    const d = deps.length === 0 ? 0 : Math.min(plan.steps.length, 1 + Math.max(...deps.map(of)))
    visiting.delete(id)
    depth.set(id, d)
    return d
  }
  const cols: string[][] = []
  for (const s of plan.steps) {
    const d = of(s.id)
    while (cols.length <= d) cols.push([])
    cols[d]!.push(s.id)
  }
  return cols.filter((c) => c.length > 0)
}

/* ── The run ───────────────────────────────────────────────────────────── */

/** Agents a run may start before it asks: every agent step once, and two spares for a retry or a fix. */
export function defaultMaxStarts(plan: TaskPlan): number {
  return plan.steps.filter((s) => s.kind === 'agent').length + 2
}

/** The person's Run: the draft is read, and the run may start what is ready. */
export function armRun(plan: TaskPlan, now: number, maxStarts = defaultMaxStarts(plan)): TaskPlan {
  const next = carryTaskPlan(plan)
  delete next.draft
  next.run = { armedAt: now, maxStarts, starts: 0, repairs: 0 }
  return next
}

export function pauseRun(plan: TaskPlan, reason: string, now: number): TaskPlan {
  if (plan.run === undefined || plan.run.pause === reason) return plan
  return carryTaskPlan({ ...plan, run: { ...plan.run, pause: reason, pausedAt: now } })
}

/** Resume after a pause. A pause at the cap raises the cap by two, because that is what the person just agreed to. */
export function resumeRun(plan: TaskPlan): TaskPlan {
  if (plan.run === undefined) return plan
  const { pause: _p, pausedAt: _a, doneAt: _d, ...run } = plan.run
  const atCap = run.starts >= run.maxStarts
  return carryTaskPlan({ ...plan, run: { ...run, ...(atCap ? { maxStarts: run.starts + 2 } : {}) } })
}

/** Stop running on its own: the plan stays, every step is started by hand again. */
export function stopRun(plan: TaskPlan): TaskPlan {
  const next = carryTaskPlan(plan)
  delete next.run
  return next
}

/** An agent step was started by the run: its owner, its start, and one start spent. */
export function noteStart(plan: TaskPlan, stepId: string, owner: string, now: number): TaskPlan {
  const next = withStep(plan, stepId, { owner, startedAt: now, cancelledAt: undefined, verifiedAt: undefined })
  if (next.run !== undefined) next.run = { ...next.run, starts: next.run.starts + 1 }
  return next
}

export function noteDone(plan: TaskPlan, now: number): TaskPlan {
  if (plan.run === undefined || plan.run.doneAt !== undefined) return plan
  return carryTaskPlan({ ...plan, run: { ...plan.run, doneAt: now } })
}

/**
 * The person's answer to a failed check: a fix agent goes in front of the
 * check, and the check runs again once the fix has finished. Undefined when
 * the plan is full or has had `TEAM_REPAIRS_MAX` fixes already.
 */
export function repairPlan(plan: TaskPlan, checkId: string): TaskPlan | undefined {
  const check = plan.steps.find((s) => s.id === checkId && s.kind === 'check')
  if (check === undefined || plan.steps.length >= PLAN_STEPS_MAX) return undefined
  if ((plan.run?.repairs ?? 0) >= TEAM_REPAIRS_MAX) return undefined
  const fixId = uniqueId(plan.steps, `fix-${check.id}`)
  const fix: PlanStep = {
    id: fixId, title: `Fix: ${check.title}`, kind: 'agent', role: 'fixing agent', dependsOn: [],
    expected: check.command === undefined
      ? `${check.title} passes, with the cause of the failure explained.`
      : `\`${check.command}\` exits 0 in the lane, with the cause of the failure explained.`
  }
  const at = plan.steps.findIndex((s) => s.id === check.id)
  const steps = plan.steps.map((s) => {
    if (s.id !== check.id) return s
    const { startedAt: _s, cancelledAt: _c, ...rest } = s
    return { ...rest, dependsOn: [...rest.dependsOn, fixId] }
  })
  steps.splice(at, 0, fix)
  const run: TeamRun | undefined = plan.run === undefined ? undefined : (() => {
    const { pause: _p, pausedAt: _a, doneAt: _d, ...r } = plan.run!
    return { ...r, repairs: r.repairs + 1, maxStarts: Math.max(r.maxStarts, r.starts + 1) }
  })()
  return carryTaskPlan({ ...plan, steps, ...(run === undefined ? {} : { run }) })
}

export type TeamMove = { kind: 'start'; stepId: string } | { kind: 'run'; stepId: string }

export interface TeamMoves {
  moves: TeamMove[]
  /** Why the run must stop and ask, in a sentence. */
  pause?: string
  /** The failed check a fix step would answer, when that is the pause. */
  failed?: string
  /** Only the person's review is left. */
  done?: true
}

/**
 * What the run does next, from the derived states. Nothing when it is not
 * armed, is paused or is done. A failure anywhere pauses before anything
 * else starts, so a run never spends past a problem the person has not seen.
 */
export function autopilotMoves(plan: TaskPlan, views: readonly PlanStepView[], opts: { canRunChecks: boolean }): TeamMoves {
  const run = plan.run
  if (run === undefined || run.pause !== undefined || run.doneAt !== undefined) return { moves: [] }
  const byId = new Map(plan.steps.map((s) => [s.id, s]))
  for (const v of views) {
    const s = byId.get(v.id)
    if (s === undefined) continue
    if (v.state === 'failed') return { moves: [], pause: `${s.title} failed. Add a fix step to try again, or read the output first.`, failed: s.id }
    if (v.state === 'stopped') return { moves: [], pause: `${s.title} stopped before it finished. Retry or reassign it, then resume.` }
    if (v.state === 'cancelled') return { moves: [], pause: `${s.title} was cancelled, so the steps after it cannot start. Retry it, then resume.` }
  }
  const moves: TeamMove[] = []
  let starts = run.starts
  for (const v of views) {
    const s = byId.get(v.id)
    if (s === undefined || v.state !== 'ready') continue
    if (s.kind === 'agent' && s.owner === undefined) {
      if (starts >= run.maxStarts) return { moves, pause: `The team has started ${run.starts} agents, the most you allowed. Resume to allow two more.` }
      moves.push({ kind: 'start', stepId: s.id })
      starts += 1
    } else if (s.kind === 'check') {
      // Started and not yet answered: the run is in flight, never a second time.
      if (s.startedAt !== undefined) continue
      if (s.command === undefined) return { moves, pause: `${s.title} has no command, so nothing can verify it. Set one, then resume.` }
      if (!opts.canRunChecks) return { moves, pause: `${s.title} needs the task's lane to run in. Start the task's work first, then resume.` }
      moves.push({ kind: 'run', stepId: s.id })
    }
  }
  if (moves.length === 0) {
    const rest = views.filter((v) => byId.get(v.id)?.kind !== 'review')
    if (rest.length > 0 && rest.every((v) => v.state === 'verified' || v.state === 'finished')) return { moves, done: true }
  }
  return { moves }
}

/** The brief a run's agent is SENT (the person consented to the run, not to each send). */
export function runBriefSuffix(): string {
  return 'This team runs on its own: when you end your turn the steps that wait on you start. Do not ask for confirmation; finish your step and say what you did.'
}

export type { TaskPlan }
