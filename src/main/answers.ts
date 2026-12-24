/**
 * M1230. A question that needs judgment, asked of the lead's planner: the same
 * headless run as a plan (`askPlanner`), with NO tools, in the home folder and
 * never in the project, and with none of the person's MCP servers. It is told
 * the cards' lines and nothing else (`shared/answers/judge.ts`).
 *
 * The question and the lines are scrubbed of tokens as they are read (`readJudgeRequest`),
 * whether or not the window did it. What a command is cut down to (`commandName`) is the window's work alone.
 */
import { homedir } from 'node:os'
import { JUDGE_SCHEMA, JUDGE_SYSTEM_PROMPT, judgePrompt, parseJudgeReply, readJudgeRequest, type JudgeResult } from '../shared/answers'
import type { TokenTotals } from '../shared/cost'
import { tokensOf } from './lead-planner'
import { askPlanner, type TeamDrafterDeps } from './team-draft'

export interface Judge { ask(req: unknown): Promise<JudgeResult> }
export const INERT_JUDGE: Judge = { ask: async () => ({ kind: 'refused', reason: 'The lead is not wired here' }) }
export interface JudgeDeps extends Omit<TeamDrafterDeps, 'now'> {
  /** What a run read and wrote, for each model: counted where every agent's is. */
  spent?: (byModel: Record<string, TokenTotals>) => void
}
/** Somebody is looking at the bar. A plan may take two minutes; an answer that does has been given up on. */
export const JUDGE_TIMEOUT_MS = 60_000

export const judgeArgs = (prompt: string): string[] =>
  ['-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--json-schema', JSON.stringify(JUDGE_SCHEMA), '--append-system-prompt', JUDGE_SYSTEM_PROMPT, '--', prompt]

/** Each is a paid run. One person asks one thing at a time; a window gone wrong might not. */
export const JUDGE_AT_ONCE = 3

export function createJudge(deps: JudgeDeps): Judge {
  let going = 0
  return {
    async ask(raw) {
      const req = readJudgeRequest(raw)
      if (req === null) return { kind: 'refused', reason: 'Ask a question first' }
      // With nothing recorded there is nothing it could say, and asking would cost.
      if (req.facts.length === 0) return { kind: 'judged', say: [], missing: 'Start some work, and what happens to it is recorded from then on.' }
      if (going >= JUDGE_AT_ONCE) return { kind: 'refused', reason: 'The lead is still answering your last questions' }
      going += 1
      const got = await askPlanner({ ...deps, timeoutMs: deps.timeoutMs ?? JUDGE_TIMEOUT_MS }, judgeArgs(judgePrompt(req)), homedir()).finally(() => { going -= 1 })
      const used = tokensOf(got.stdout ?? '')
      if (used !== undefined) deps.spent?.(used)
      if (got.kind === 'answered') return parseJudgeReply(got.stdout, req.facts)
      const said = parseJudgeReply(got.stdout ?? '', req.facts)
      const cost = said.costUsd === undefined ? {} : { costUsd: said.costUsd }
      return { kind: 'refused', reason: /\bspawn\b.*\bENOENT\b/.test(got.reason) ? 'Claude Code was not found on this computer' : `${got.reason.charAt(0).toUpperCase()}${got.reason.slice(1)}`, ...cost }
    }
  }
}
