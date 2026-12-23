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
}

export interface LeadPlan {
  /** One line: how the work is split, and why. It becomes the reason on the move. */
  why: string
  tasks: LeadTask[]
  /** `words`: no planner answered. */
  from: 'planner' | 'words'
  /** What was changed in the planner's answer, or could not be known. Sentences to show. */
  notes: string[]
  /** What the planner's own run cost, when it said. */
  costUsd?: number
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
          checks: { type: 'array', items: { type: 'string' }, description: 'Extra checks for this task, copied exactly from the list you were given. Usually empty.' }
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

export function leadPrompt(goal: string, context: LeadContext | undefined): string {
  const lines = [`Goal: ${goal.trim()}`]
  if (context === undefined) return lines.join('\n')
  if (context.scripts.length > 0) lines.push(`The project's scripts: ${context.scripts.join('; ')}`)
  if (context.entries.length > 0) lines.push(`Top-level files and folders: ${context.entries.join(', ')}`)
  if (context.checks.always.length > 0) lines.push(`Checks every task always runs: ${context.checks.always.join('; ')}`)
  if (context.checks.more.length > 0) lines.push(`Other checks a task may add: ${context.checks.more.join('; ')}`)
  return lines.join('\n')
}

/** An agent's words on one line, with nothing in them that is not seen: they are shown to a person who decides by them. */
const line = (v: unknown, max: number): string => {
  if (typeof v !== 'string') return ''
  const t = v.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()
  return t.length > max ? `${[...t].slice(0, max - 1).join('').trimEnd()}…` : t
}
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)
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
  const notes: string[] = []
  const all: (LeadTask & { asked: string[] })[] = []
  /** The planner's name for a task, to ours. */
  const named = new Map<string, string>()
  let blank = 0
  for (const t of raw.tasks) {
    const title = isRecord(t) ? upper(line(t.title, TITLE_MAX)) : ''
    if (!isRecord(t) || title === '') { blank += 1; continue }
    const base = slug(typeof t.id === 'string' ? t.id : '') || slug(title) || 'task'
    let id = base
    for (let n = 2; all.some((x) => x.id === id); n += 1) id = `${base}-${n}`
    if (typeof t.id === 'string' && !named.has(t.id)) named.set(t.id, id)
    const offered = Array.isArray(t.checks) ? t.checks.filter((c): c is string => typeof c === 'string').map((c) => c.trim()).filter((c) => c !== '') : []
    const extra = offered.filter((c) => checks.more.includes(c))
    if (offered.some((c) => !checks.more.includes(c) && !checks.always.includes(c))) notes.push(`A check the planner wrote for “${title}” is not one of this repository's, so it was left out.`)
    all.push({
      id, title, detail: line(t.detail, DETAIL_MAX) || title, done: line(t.done, DETAIL_MAX), after: [],
      asked: Array.isArray(t.after) ? t.after.filter((x): x is string => typeof x === 'string') : [],
      checks: [...new Set([...checks.always, ...extra])]
    })
  }
  if (blank > 0) notes.push(`${blank} ${blank === 1 ? 'task had no name and was' : 'tasks had no name and were'} left out.`)
  if (all.length === 0) return { kind: 'refused', reason: 'the plan had no task in it' }
  for (const t of all) t.after = [...new Set(t.asked.flatMap((x) => { const id = named.get(x); return id === undefined || id === t.id ? [] : [id] }))]

  const { order, ring } = inOrder(all)
  if (ring) notes.push('Some tasks waited for each other, so they go in the order they were written.')
  // Cut after ordering, so nothing that stays waits for something that went.
  const kept = order.slice(0, LEAD_TASKS_MAX)
  if (order.length > kept.length) notes.push(`The plan had ${order.length} tasks. The first ${kept.length} are here: ask for the rest when these are done.`)
  return {
    kind: 'plan',
    plan: { why: line(raw.why, LINE_MAX) || (kept.length === 1 ? 'This is one change, so it is one task' : `This is ${kept.length} changes that can each be merged alone`), tasks: kept.map(({ asked: _a, ...t }) => t), from: 'planner', notes }
  }
}

/** Every task after the ones it waits for, otherwise as written. In a ring, the first one written stops waiting. */
function inOrder<T extends { id: string; after: string[] }>(tasks: readonly T[]): { order: T[]; ring: boolean } {
  const order: T[] = []
  const left = [...tasks]
  let ring = false
  while (left.length > 0) {
    const placed = (id: string): boolean => order.some((o) => o.id === id)
    let i = left.findIndex((t) => t.after.every(placed))
    if (i === -1) { ring = true; i = 0 }
    const [t] = left.splice(i, 1) as [T]
    order.push({ ...t, after: t.after.filter(placed) })
  }
  return { order, ring }
}

/**
 * A plan from the words alone. Only a list the person wrote as a list is
 * split: "search and replace" is one thing, and a second sentence is usually
 * about the first. Nobody has looked at which files the parts touch, so they
 * go one after another: slower, and never two agents in one file.
 */
export function planFromWords(goal: string, checks: RepoChecks, why: string): LeadPlanResult {
  const text = goal.trim()
  if (text === '') return { kind: 'refused', reason: 'Say what you want done first. A sentence is enough' }
  const items = text.split('\n').flatMap((l) => { const m = /^\s*(?:[-*•]|\d+[.)])\s+(\S.*)$/.exec(l); return m === null ? [] : [m[1] as string] })
  const parts = items.length > 1 ? items : [text]
  const r = readPlan({
    why: parts.length > 1 ? 'One task for each line of your list, one after another' : 'One task, in your own words',
    tasks: parts.map((p, i) => ({ id: `part-${i + 1}`, title: p.split('\n')[0], detail: p, done: '', after: i === 0 ? [] : [`part-${i}`], checks: [] }))
  }, checks)
  return r.kind === 'plan' ? { kind: 'plan', plan: { ...r.plan, from: 'words', notes: [`This plan is made from your words alone, because ${why}.`, ...r.plan.notes] } } : r
}

/** The same plan with the person's own check on every task: the answer to "how do I check this?". */
export function withTypedCheck(plan: LeadPlan, command: string, scripts?: Readonly<Record<string, string>>): LeadPlanResult {
  const why = typedCheckProblem(command, scripts)
  if (why !== null) return { kind: 'refused', reason: why }
  return { kind: 'plan', plan: { ...plan, tasks: plan.tasks.map((t) => ({ ...t, checks: [...new Set([...t.checks, command.trim()])] })) } }
}

/** The most tasks that can be worked on at once, by how many waits are in front of each. */
export function widthOf(tasks: readonly LeadTask[]): number {
  const depth = new Map<string, number>()
  const at: number[] = []
  for (const t of tasks) {
    const d = t.after.length === 0 ? 0 : 1 + Math.max(...t.after.map((x) => depth.get(x) ?? 0))
    depth.set(t.id, d)
    at[d] = (at[d] ?? 0) + 1
  }
  return Math.max(0, ...at.map((n) => n ?? 0))
}
