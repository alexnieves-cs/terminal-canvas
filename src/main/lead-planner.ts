/**
 * M1130. THE LEAD'S PLANNER: one headless run with NO tools, asked for a plan
 * as data (`shared/lead/plan.ts`), and a plan from the words alone when it
 * cannot answer. So a goal always ends in a plan or in a sentence saying what
 * to do, never in an error.
 *
 * The planner is told names and script lines (`readTeamContext`). Main reads
 * more than that to find the repository's checks, and what it reads stays
 * here: a manifest's text never reaches the prompt.
 *
 * The same run as M903's team draft (`askPlanner`), over an injected runner.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { detectSetup } from '../shared/repo-setup'
import {
  LEAD_GOAL_MAX, LEAD_SCHEMA, LEAD_SYSTEM_PROMPT, leadPrompt, parseLeadReply, planFromWords, repoChecks, typedCheckProblem,
  type LeadContext, type LeadPlanRequest, type LeadPlanResult, type RepoChecks
} from '../shared/lead'
import type { TokenTotals } from '../shared/cost'
import { askPlanner, readTeamContext, type PlannerAnswer, type TeamDrafterDeps } from './team-draft'

export interface LeadPlanner { plan(req: LeadPlanRequest): Promise<LeadPlanResult> }

export const INERT_LEAD: LeadPlanner = { plan: async () => ({ kind: 'refused', reason: 'The lead is not wired here' }) }

export interface LeadPlannerDeps extends Omit<TeamDrafterDeps, 'now'> {
  /** The checks a person saved for this folder's repository (M312), or null when nobody has. */
  savedChecks?: (cwd: string) => Promise<readonly string[] | null>
  /** M1133. What a run read and wrote, for each model: counted where every agent's is, so the app's own totals hold it. */
  spent?: (byModel: Record<string, TokenTotals>) => void
}

/** Tokens and no price, as the ledger keeps them: the window prices every row the same way, by the model's plain name. */
export function tokensOf(stdout: string): Record<string, TokenTotals> | undefined {
  let raw: unknown
  try { raw = JSON.parse(stdout) } catch { return undefined }
  const models: unknown = typeof raw === 'object' && raw !== null ? (raw as { modelUsage?: unknown }).modelUsage : undefined
  if (typeof models !== 'object' || models === null) return undefined
  const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
  const rows: Record<string, TokenTotals> = {}
  for (const [named, v] of Object.entries(models) as [string, unknown][]) {
    if (typeof v !== 'object' || v === null) continue
    const u = v as Record<string, unknown>
    const t = { input: n(u['inputTokens']), output: n(u['outputTokens']), cacheWrite: n(u['cacheCreationInputTokens']), cacheRead: n(u['cacheReadInputTokens']) }
    if (t.input + t.output + t.cacheWrite + t.cacheRead === 0) continue
    // One model can be there under both of its names.
    const model = named.replace(/\[1m\]$/, ''), had = Object.hasOwn(rows, model) ? rows[model] : undefined
    rows[model] = had === undefined ? t : { input: had.input + t.input, output: had.output + t.output, cacheWrite: had.cacheWrite + t.cacheWrite, cacheRead: had.cacheRead + t.cacheRead }
  }
  return Object.keys(rows).length === 0 ? undefined : rows
}

/** No tools, and none of the person's MCP servers either: each would be started for a run that cannot call it. */
export function leadArgs(prompt: string): string[] {
  return ['-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--json-schema', JSON.stringify(LEAD_SCHEMA), '--append-system-prompt', LEAD_SYSTEM_PROMPT, '--', prompt]
}

const text = (path: string): string | undefined => {
  try { return statSync(path).size <= 1024 * 1024 ? readFileSync(path, 'utf8') : undefined } catch { return undefined }
}
const names = (path: string): string[] => { try { return readdirSync(path) } catch { return [] } }

export interface FolderFacts { context: LeadContext; scripts: Record<string, string> }

/**
 * What decides that work in this folder is done. Saved checks win: a person
 * chose them. Otherwise the ones its own files name, and `detectSetup`'s two
 * guesses (`pytest` for any Python project, `make test` for any Makefile) are
 * kept only when the repository shows it has such tests. A setup file that
 * came with a clone and nobody has read is not used (M854).
 */
export async function readFolder(cwd: string, savedChecks?: LeadPlannerDeps['savedChecks']): Promise<FolderFacts> {
  const files = names(cwd)
  const pkg = text(join(cwd, 'package.json'))
  let scripts: Record<string, string> = {}
  try {
    const raw = (JSON.parse(pkg ?? '{}') as { scripts?: unknown }).scripts
    if (typeof raw === 'object' && raw !== null) scripts = Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string'))
  } catch { /* not JSON: no scripts */ }
  const saved = await savedChecks?.(cwd).catch(() => null) ?? null
  const detected = detectSetup(cwd, files, pkg).checks.filter((c) => {
    if (c === 'make test') return /^test\s*:(?!=)/m.test(text(join(cwd, 'Makefile')) ?? '')
    if (c !== 'python3 -m pytest') return true
    const isTest = (n: string): boolean => /^test_.*\.py$|_test\.py$/.test(n)
    return files.includes('conftest.py') || files.includes('pytest.ini') || files.some(isTest) ||
      ['tests', 'test'].some((d) => names(join(cwd, d)).some((n) => isTest(n) || n === 'conftest.py')) ||
      ['pyproject.toml', 'requirements.txt', 'requirements-dev.txt', 'setup.cfg', 'tox.ini'].some((f) => /\bpytest\b/.test(text(join(cwd, f)) ?? ''))
  })
  const pm = files.includes('pnpm-lock.yaml') ? 'pnpm' : files.includes('yarn.lock') ? 'yarn' : files.includes('bun.lockb') || files.includes('bun.lock') ? 'bun' : 'npm'
  const run = (name: string): string => (name === 'test' ? `${pm} ${pm === 'bun' ? 'run ' : ''}test` : `${pm} run ${name}`)
  return { context: { ...readTeamContext(cwd), checks: repoChecks(saved !== null && saved.length > 0 ? saved : detected, scripts, run) }, scripts }
}

/** A run that failed may still have said why, and what it cost, in the reply it printed. */
function readAnswer(answer: PlannerAnswer, checks: RepoChecks): LeadPlanResult {
  if (answer.kind === 'answered') return parseLeadReply(answer.stdout, checks)
  const said = parseLeadReply(answer.stdout ?? '', checks)
  if (said.kind === 'plan' || said.costUsd !== undefined) return said
  return { kind: 'refused', reason: /\bspawn\b.*\bENOENT\b/.test(answer.reason) ? 'Claude Code was not found on this computer' : answer.reason }
}

export function createLeadPlanner(deps: LeadPlannerDeps): LeadPlanner {
  return {
    async plan(req) {
      const goal = typeof req?.goal === 'string' ? req.goal.replace(/^(?:[^\S\n]*\n)+/, '').trimEnd() : '' // the first line keeps its indent: it may be a list's
      if (goal.trim() === '') return { kind: 'refused', reason: 'Say what you want done first. A sentence is enough' }
      if (goal.length > LEAD_GOAL_MAX) return { kind: 'refused', reason: `Say it in under ${LEAD_GOAL_MAX} characters` }
      const cwd = typeof req.cwd === 'string' ? req.cwd : ''
      let isDir = false
      try { isDir = isAbsolute(cwd) && statSync(cwd).isDirectory() } catch { isDir = false }
      const facts = isDir ? await readFolder(cwd, deps.savedChecks) : undefined
      const typed = typeof req.check === 'string' ? req.check.trim() : ''
      if (typed !== '') {
        const why = typedCheckProblem(typed, facts?.scripts ?? {})
        if (why !== null) return { kind: 'refused', reason: why }
      }
      const checks = facts?.context.checks ?? { always: [], more: [], notes: [], scripts: {} }
      const known = typed === '' ? checks : { ...checks, always: [...new Set([typed, ...checks.always])], more: checks.more.filter((c) => c !== typed) }
      // Never IN the folder: a run there reads its CLAUDE.md and obeys its `.claude/settings.json`, whose hooks
      // are commands, and this may be a clone nobody has looked at. All it may know is in the prompt.
      const answer = await askPlanner(deps, leadArgs(leadPrompt(goal, facts === undefined ? undefined : { ...facts.context, checks: known }, typeof req.about === 'string' ? req.about : '')), homedir())
      // Paid for whether or not it made a plan.
      const used = tokensOf(answer.stdout ?? '')
      if (used !== undefined) deps.spent?.(used)
      const read = readAnswer(answer, known)
      if (read.kind === 'plan') return read
      const words = planFromWords(goal, known, read.reason)
      return words.kind === 'plan' && read.costUsd !== undefined ? { kind: 'plan', plan: { ...words.plan, costUsd: read.costUsd } } : words
    }
  }
}
