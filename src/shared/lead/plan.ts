import { isRecord } from '../guards'
import { typedCheckProblem, type RepoChecks } from './checks'

/**
 * M1130. FROM ONE SENTENCE TO A PLAN.
 *
 * The lead's plan is not M903's team plan. There, one task held several agents
 * in one lane. Here each task is one change in a lane of its own, and every
 * task is built by one agent, broken by a second and read by a third
 * (`@shared/rooms`). So the planner is asked for tasks that can each be merged
 * alone, and never for a tester or a reviewer: the room has those already.
 *
 * The answer is data. It passes one reader (`readPlan`), where the rules live,
 * and when no planner answers `planFromWords` makes a plan that goes the same
 * way. Nothing here starts anything.
 *
 * Pure, like everything in this folder. `verify:one-lead`.
 */

/** Each task is at least three agents' turns, so one goal is a handful of tasks. */
export const LEAD_TASKS_MAX = 6
export const LEAD_GOAL_MAX = 2000
const TITLE_MAX = 80
/** A task is read by an agent that sees nothing else, so cutting it short loses a requirement. */
const DETAIL_MAX = 2000
const LINE_MAX = 200

/** What the planner is told about the folder: names and script lines, never what is in a file. */
export interface LeadContext {
  scripts: string[]
  entries: string[]
  checks: RepoChecks
}

export interface LeadTask {
  /** Names it inside this plan only. */
  id: string
  title: string
  /** What to do, for the agent that builds it. */
  detail: string
  /** What is true when it is done. */
  done: string
  /** Tasks of this plan that are accepted before it starts. Always earlier in the list. */
  after: string[]
  checks: string[]
  /** The planner said one contained change with no design to decide. Absent is not known: a short text is not small work. */
  small?: true
}

export interface LeadPlan {
  /** One line: how the work is split, and why. It becomes the reason on the move. */
  why: string
  tasks: LeadTask[]
  /** `words`: no planner answered. */
  from: 'planner' | 'words'
  /** What was changed in the planner's answer, or could not be known. Sentences to show. */
  notes: string[]
  /** package.json's scripts, kept for `withTypedCheck`. */
  scripts: Record<string, string>
  /** What the planner's own run cost, when it said. */
  costUsd?: number
}

export interface LeadPlanRequest {
  goal: string
  /** The repository the room works in. */
  cwd?: string
  /** What the room is already about, when this adds to one. For the planner only: it is never a task. */
  about?: string
  /** A check the person named, for when the repository has none. Every task runs it. */
  check?: string
}

export type LeadPlanResult = { kind: 'plan'; plan: LeadPlan } | { kind: 'refused'; reason: string; costUsd?: number }

export const LEAD_SCHEMA = {
  type: 'object',
  required: ['why', 'tasks'],
  properties: {
    why: { type: 'string', description: 'One short sentence: how the work is split and why.' },
    tasks: {
      type: 'array',
      minItems: 1,
      maxItems: LEAD_TASKS_MAX,
      items: {
        type: 'object',
        required: ['id', 'title', 'detail', 'done', 'after', 'checks'],
        properties: {
          id: { type: 'string', description: 'Short kebab-case id, unique in the plan.' },
          title: { type: 'string', description: 'What changes, as a short verb phrase.' },
          detail: { type: 'string', description: 'What to do, in a few plain sentences, for an agent that sees only this task.' },
          done: { type: 'string', description: 'What is true when it is done, so somebody else can try to show it is not.' },
          after: { type: 'array', items: { type: 'string' }, description: 'Ids of tasks that must be merged before this one starts.' },
          checks: { type: 'array', items: { type: 'string' }, description: 'Extra checks for this task, copied exactly from the list you were given. Usually empty.' },
          small: { type: 'boolean', description: 'True only for one contained change that needs no design decision, such as a wording or a value. Leave it out when unsure.' }
        }
      }
    }
  }
} as const

export const LEAD_SYSTEM_PROMPT = [
  'You lead a room of coding agents in one repository. You do not do the work; you answer with the plan as data.',
  `Split the goal into 1 to ${LEAD_TASKS_MAX} tasks. Use one task when the goal is one change: more tasks cost more and are not better.`,
  'Each task is one change, made in its own copy of the repository and merged on its own. One agent builds it, a second agent tries to break it, a third reads it. That happens for every task, so never plan a task that only tests, reviews, merges or deploys. Tests belong to the task whose change they test.',
  'Tasks that may run at the same time must touch different files. When one needs what another made, or edits the same files, put the other in "after".',
  'The checks named as always run are added for you. In "checks", add only commands copied exactly from the list of others, and only when the task needs them. When none of the checks that always run runs tests and one on the list does, add that one. Never write a command of your own.',
  'If the goal is unclear, plan what it most plainly says, and do not add work nobody asked for.'
].join(' ')

export function leadPrompt(goal: string, context: LeadContext | undefined, about = ''): string {
  const lines = [`Goal: ${goal.trim()}`]
  if (about.trim() !== '') lines.push(`This adds to work that is already planned, so do not plan that again. ${line(about, 4000)}`)
  if (context === undefined) return lines.join('\n')
  /** A file's name may hold a line break, and would then write a line of its own here. */
  const l = (s: string): string => line(s, s.length + 1)
  if (context.scripts.length > 0) lines.push(`The project's scripts: ${context.scripts.map(l).join('; ')}`)
  if (context.entries.length > 0) lines.push(`Top-level files and folders: ${context.entries.map(l).join(', ')}`)
  if (context.checks.always.length > 0) lines.push(`Checks every task always runs: ${context.checks.always.join('; ')}`)
  if (context.checks.more.length > 0) lines.push(`Other checks a task may add: ${context.checks.more.join('; ')}`)
  return lines.join('\n')
}

/** An agent's words on one line, with nothing in them that is not seen: they are shown to a person who decides by them. */
const line = (v: unknown, max: number): string => {
  if (typeof v !== 'string') return ''
  const t = v.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
  return [...t].length > max ? `${[...t].slice(0, max - 1).join('').trimEnd()}…` : t
}
const cut = (v: unknown, max: number): boolean => typeof v === 'string' && line(v, max) !== line(v, v.length + 1)
const words = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
const slug = (s: string): string => words(s).slice(0, 24)
const upper = (s: string): string => (s === '' ? s : (s[0] as string).toUpperCase() + s.slice(1))
const costOf = (v: unknown): { costUsd?: number } => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? { costUsd: v } : {})

/** `claude -p --output-format json --json-schema …`: the plan in it, or why there is none. What it cost is kept either way. */
export function parseLeadReply(raw: string, checks: RepoChecks): LeadPlanResult {
  let e: unknown
  try { e = JSON.parse(raw) } catch { e = undefined }
  if (!isRecord(e)) return { kind: 'refused', reason: 'the planner did not answer with a plan' }
  const cost = costOf(e.total_cost_usd)
  if (e.is_error === true) return { kind: 'refused', reason: `the planner could not answer: ${line(e.result, LINE_MAX) || 'it did not say why'}`, ...cost }
  const r = readPlan(e.type === 'result' ? e.structured_output : e, checks)
  return r.kind === 'plan' ? { kind: 'plan', plan: { ...r.plan, ...cost } } : { ...r, ...cost }
}

/** A plan as data, field by field, then the plan's rules. What had to be changed is said, never done quietly. */
export function readPlan(raw: unknown, checks: RepoChecks): LeadPlanResult {
  if (!isRecord(raw) || !Array.isArray(raw.tasks)) return { kind: 'refused', reason: 'the planner did not answer with a plan' }
  const notes: string[] = [...checks.notes]
  const all: (LeadTask & { asked: string[] })[] = []
  /** The planner's name for a task, to ours. */
  const named = new Map<string, string>()
  /** The same by how it reads: `Cart API`, `cart-api` or its title. */
  const alike = new Map<string, string>()
  const find = (x: string): string | undefined => named.get(x) ?? alike.get(words(x))
  let blank = 0
  for (const t of raw.tasks) {
    const title = isRecord(t) ? upper(line(t.title, TITLE_MAX)) : ''
    if (!isRecord(t) || title === '') { blank += 1; continue }
    const base = slug(typeof t.id === 'string' ? t.id : '') || slug(title) || 'task'
    let id = base
    for (let n = 2; all.some((x) => x.id === id); n += 1) id = `${base}-${n}`
    if (typeof t.id === 'string' && !named.has(t.id)) named.set(t.id, id)
    for (const k of [base, words(typeof t.id === 'string' ? t.id : ''), words(title)]) if (k !== '' && !alike.has(k)) alike.set(k, id)
    const offered = Array.isArray(t.checks) ? t.checks.filter((c): c is string => typeof c === 'string').map((c) => c.trim()).filter((c) => c !== '') : []
    const extra = offered.filter((c) => checks.more.includes(c))
    if (offered.some((c) => !checks.more.includes(c) && !checks.always.includes(c))) notes.push(`A check the planner wrote for “${title}” is not one of this repository's, so it was left out.`)
    if (cut(t.detail, DETAIL_MAX) || cut(t.done, DETAIL_MAX)) notes.push(`What “${title}” says was longer than ${DETAIL_MAX} characters, so its end was cut.`)
    all.push({
      id, title, detail: line(t.detail, DETAIL_MAX) || title, done: line(t.done, DETAIL_MAX), after: [],
      asked: Array.isArray(t.after) ? t.after.filter((x): x is string => typeof x === 'string') : [],
      checks: [...new Set([...checks.always, ...extra])], ...(t.small === true ? { small: true as const } : {})
    })
  }
  if (blank > 0) notes.push(`${blank} ${blank === 1 ? 'task had no name and was' : 'tasks had no name and were'} left out.`)
  if (all.length === 0) return { kind: 'refused', reason: 'the plan had no task in it' }
  for (const t of all) {
    t.after = [...new Set(t.asked.flatMap((x) => { const id = find(x); return id === undefined || id === t.id ? [] : [id] }))]
    if (t.asked.some((x) => find(x) === undefined)) notes.push(`“${t.title}” was to wait for something that is not in the plan, so it does not. Check that it can go when it does.`)
  }

  const { order, freed } = inOrder(all)
  for (const [a, b] of freed) notes.push(`“${a.title}” and “${b.title}” ended up waiting for each other, so “${a.title}” no longer waits for it.`)
  // Cut after ordering, so nothing that stays waits for something that went.
  const kept = order.slice(0, LEAD_TASKS_MAX)
  if (order.length > kept.length) notes.push(`The plan had ${order.length} tasks. The first ${kept.length} are here: ask for the rest when these are done.`)
  return {
    kind: 'plan',
    plan: { why: line(raw.why, LINE_MAX) || (kept.length === 1 ? 'This is one change, so it is one task' : `This is ${kept.length} changes that can each be merged alone`), tasks: kept.map(({ asked: _a, ...t }) => t), from: 'planner', notes, scripts: checks.scripts }
  }
}

/**
 * Every task after the ones it waits for, otherwise as written. In a ring, the
 * first one written lets go of the next one round it, and of nothing else: a
 * task that only waits for the ring keeps its wait.
 */
function inOrder<T extends { id: string; after: string[] }>(tasks: readonly T[]): { order: T[]; freed: [T, T][] } {
  const order: T[] = []
  const freed: [T, T][] = []
  const placed = new Set<string>()
  const left = tasks.map((t) => ({ ...t, after: [...t.after] }))
  while (left.length > 0) {
    const i = left.findIndex((t) => t.after.every((x) => placed.has(x)))
    if (i !== -1) {
      const [t] = left.splice(i, 1) as [T]
      placed.add(t.id)
      order.push(t)
      continue
    }
    // Nothing can go, so following what each waits for comes round to where it has been: that is the ring.
    const next = (t: T): T => left.find((x) => !placed.has(x.id) && t.after.includes(x.id)) as T
    const seen: T[] = []
    let t = left[0] as T
    while (!seen.includes(t)) { seen.push(t); t = next(t) }
    const ring = seen.slice(seen.indexOf(t))
    const first = left.find((x) => ring.includes(x)) as T
    const second = next(first)
    first.after = first.after.filter((x) => x !== second.id)
    freed.push([first, second])
  }
  return { order, freed }
}

/**
 * A plan from the words alone. Only a list the person wrote as a list is
 * split, and what is under a line stays with it: "search and replace" is one thing, and a second sentence is usually
 * about the first. Nobody has looked at which files the parts touch, so they
 * go one after another: slower, and never two agents in one file.
 */
export function planFromWords(goal: string, checks: RepoChecks, why: string): LeadPlanResult {
  const text = goal.trim()
  if (text === '') return { kind: 'refused', reason: 'Say what you want done first. A sentence is enough' }
  const items: { indent: number; lines: string[] }[] = []
  let intro = ''
  for (const l of goal.split('\n')) {
    const m = /^(\s*)(?:[-*•]|\d+[.)])\s+(\S.*)$/.exec(l)
    const top = items[0]?.indent ?? (m?.[1] ?? '').length
    if (m !== null && (m[1] as string).length <= top) items.push({ indent: (m[1] as string).length, lines: [m[2] as string] })
    else if (items.length > 0) items[items.length - 1]?.lines.push(l)
    else if (l.trim() !== '') intro = l.trim()
  }
  // "Add login" and then a list is one thing with conditions. "For the shop:" and then a list is a list.
  const parts = items.length > 1 && (intro === '' || intro.endsWith(':')) ? items.map((i) => i.lines.join('\n').trim()) : [text]
  const r = readPlan({
    why: parts.length > 1 ? 'One task for each line of your list, one after another' : 'One task, in your own words',
    tasks: parts.map((p, i) => ({ id: `part-${i + 1}`, title: p.split('\n')[0], detail: p, done: '', after: i === 0 ? [] : [`part-${i}`], checks: [] }))
  }, checks)
  return r.kind === 'plan' ? { kind: 'plan', plan: { ...r.plan, from: 'words', notes: [`This plan is made from your words alone, because ${line(why, LINE_MAX)}.`, ...r.plan.notes] } } : r
}

/** The same plan with the person's own check on every task: the answer to "how do I check this?". */
export function withTypedCheck(plan: LeadPlan, command: string): LeadPlanResult {
  const why = typedCheckProblem(command, plan.scripts)
  if (why !== null) return { kind: 'refused', reason: why }
  return { kind: 'plan', plan: { ...plan, tasks: plan.tasks.map((t) => ({ ...t, checks: [...new Set([...t.checks, command.trim()])] })) } }
}

/** The most tasks that can be worked on at once: the largest set in which none waits for another. A plan is a handful, so every set is tried. */
export function widthOf(tasks: readonly LeadTask[]): number {
  const before = new Map<string, Set<string>>()
  for (const t of tasks) before.set(t.id, new Set(t.after.flatMap((x) => [x, ...(before.get(x) ?? [])])))
  const some = tasks.slice(0, 2 * LEAD_TASKS_MAX)
  const most = (from: number, chosen: LeadTask[]): number => {
    if (from === some.length) return chosen.length
    const t = some[from] as LeadTask
    const without = most(from + 1, chosen)
    return chosen.some((c) => before.get(t.id)?.has(c.id) === true || before.get(c.id)?.has(t.id) === true) ? without : Math.max(without, most(from + 1, [...chosen, t]))
  }
  return most(0, [])
}

/** A task whose words are yours now. What the planner called small was its own wording of it, so that is not known any more. */
export const reworded = ({ small: _s, ...t }: LeadTask): LeadTask => t
