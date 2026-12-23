/**
 * M903. Draft a team for a goal: the ONE headless planner run behind it.
 *
 * The same contract as M252's tool generator (`tool-generate.ts`), for the
 * same reason: this is a single question whose answer is DATA, not a
 * conversation. So:
 *
 *   claude -p --output-format json --tools "" --strict-mcp-config --json-schema <schema>
 *          --append-system-prompt <how to plan> -- <goal and context>
 *
 * `--tools ""` gives the planner NO tools: it cannot read, write or run
 * anything, so all it can do is answer. What it knows about the folder is
 * what main reads here and puts in the prompt: the package.json script names
 * and commands, and the top-level entry names. Never a file's contents, and
 * nothing outside the folder.
 *
 * It RUNS in the person's home, never in that folder (M1003). `claude -p` asks
 * no trust question: started inside a clone, it obeys the clone's CLAUDE.md and
 * runs the hooks in its `.claude/settings.json`, and `--tools ""` stops neither.
 * `--tools ""` leaves the person's MCP servers on too, so `--strict-mcp-config`, with
 * no config named, turns those off: the prompt carries text a stranger wrote.
 *
 * The answer is a DRAFT. Nothing here starts an agent or runs a check: the
 * renderer shows the plan, the person edits it, and only their Run moves it.
 * When no planner can answer (no `claude`, a timeout, a malformed reply) the
 * refusal says why and the renderer drafts from the words alone instead.
 *
 * Over an injected `AgentRunner`, so `verify:goal-team` counts spawns with a
 * fake; the real `claudeCliRunner` is wired in bootstrap.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import type { AgentRunner } from './agent-runner'
import {
  parseTeamReply, teamPrompt, TEAM_GOAL_MAX, TEAM_SCHEMA, TEAM_SYSTEM_PROMPT,
  type TeamContext, type TeamDraftRequest, type TeamDraftResult
} from '../shared/goal-team'

export interface TeamHandlers {
  draft(req: TeamDraftRequest): Promise<TeamDraftResult>
}

export const INERT_TEAM: TeamHandlers = {
  draft: async () => ({ kind: 'refused', reason: 'drafting a team is not wired here' })
}

export const TEAM_TIMEOUT_MS = 120_000
const SCRIPTS_MAX = 12
const ENTRIES_MAX = 30

export function teamArgs(prompt: string): string[] {
  return ['-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--json-schema', JSON.stringify(TEAM_SCHEMA), '--append-system-prompt', TEAM_SYSTEM_PROMPT, '--', prompt]
}

/** What the planner is told about a folder: script lines and top-level names, never contents. */
export function readTeamContext(cwd: string): TeamContext {
  const scripts: string[] = []
  const entries: string[] = []
  try {
    const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as { scripts?: Record<string, unknown> }
    for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
      if (typeof command !== 'string') continue
      scripts.push(`${name}: ${command.length > 80 ? `${command.slice(0, 79)}…` : command}`)
      if (scripts.length >= SCRIPTS_MAX) break
    }
  } catch { /* no package.json, or not JSON: the planner plans without scripts */ }
  try {
    for (const name of readdirSync(cwd).sort()) {
      // Hidden entries say nothing about the work and can name secrets (.env).
      if (name.startsWith('.') || name === 'node_modules') continue
      entries.push(name)
      if (entries.length >= ENTRIES_MAX) break
    }
  } catch { /* unreadable folder: no entries */ }
  return { scripts, entries }
}

export interface TeamDrafterDeps {
  runner: AgentRunner
  command: () => string
  env: () => Record<string, string>
  timeoutMs?: number
  now?: () => number
}

export type PlannerAnswer = { kind: 'answered'; stdout: string } | { kind: 'refused'; reason: string; /** What it said before it failed. */ stdout?: string }

/** One headless run, from start to its whole answer. It never rejects, and it is stopped when it takes too long. Shared with `lead-planner.ts` (M1130). */
export function askPlanner(deps: Omit<TeamDrafterDeps, 'now'>, args: string[], cwd: string): Promise<PlannerAnswer> {
  const timeoutMs = deps.timeoutMs ?? TEAM_TIMEOUT_MS
  return new Promise((settle) => {
    let stdout = ''
    let done = false
    const finish = (value: PlannerAnswer): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      settle(value)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    let proc: ReturnType<AgentRunner>
    try {
      proc = deps.runner({ command: deps.command(), args, cwd, env: deps.env(), closeStdin: true })
    } catch (error: unknown) {
      finish({ kind: 'refused', reason: `the planner could not start: ${error instanceof Error ? error.message : String(error)}` })
      return
    }
    timer = setTimeout(() => {
      proc.kill()
      finish({ kind: 'refused', reason: `the planner took longer than ${Math.round(timeoutMs / 1000)}s and was stopped` })
    }, timeoutMs)
    proc.onData((chunk) => { stdout += chunk })
    proc.onExit((info) => {
      if (info.code === 0) finish({ kind: 'answered', stdout })
      else finish({ kind: 'refused', reason: `the planner could not answer: ${info.stderr?.trim().slice(0, 200) || `it exited with ${info.code ?? info.signal ?? 'no code'}`}`, stdout })
    })
  })
}

export function createTeamDrafter(deps: TeamDrafterDeps): TeamHandlers {
  const now = deps.now ?? Date.now
  return {
    async draft(req) {
      const goal = typeof req?.goal === 'string' ? req.goal.trim() : ''
      if (goal === '') return { kind: 'refused', reason: 'say what you want done first; a sentence is enough' }
      if (goal.length > TEAM_GOAL_MAX) return { kind: 'refused', reason: `say it in under ${TEAM_GOAL_MAX} characters` }
      const check = typeof req?.check === 'string' && req.check.trim() !== '' ? req.check.trim() : undefined
      const cwd = typeof req?.cwd === 'string' ? req.cwd : ''
      let isDir = false
      try { isDir = isAbsolute(cwd) && statSync(cwd).isDirectory() } catch { isDir = false }
      // No folder is still a plan: the planner just knows less about the project.
      const context = isDir ? readTeamContext(cwd) : undefined

      const outcome = await askPlanner(deps, teamArgs(teamPrompt(goal, context, check)), homedir())
      if (outcome.kind === 'refused') return { kind: 'refused', reason: outcome.reason }
      return parseTeamReply(outcome.stdout, { goal, ...(check === undefined ? {} : { check }), now: now() })
    }
  }
}
