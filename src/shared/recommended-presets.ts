import type { Preset } from './layout-schema'

/* M846 (AG6). One recommended preset per agent CLI: that CLI, from ~, in a
   fresh worktree (so its edits land on their own branch and your checkout
   stays as it was), with its approval mode named in plain words. The spawn
   sheet marks it in its list and says the words under the choice.

   The approval words describe each CLI's OWN default as its vendor documents
   it (checked 10 December 2026; the m846 log lists the pages). The app passes
   no approval flag: a flag spelled for one version of a CLI is a spawn that
   fails on the next, and the default is what the guide's setup page tells a
   person to expect. Claude Code is the one whose requests also reach the
   canvas. A CLI whose default does not ask (OpenCode) says so: the worktree
   is what keeps its edits off your checkout. */

/** The worktree built-ins for the CLIs that had none; presets.ts appends these after `claude-worktree`. */
export const WORKTREE_PRESETS: Preset[] = [
  { id: 'codex-worktree', name: 'Codex in a fresh worktree', cwd: '~', command: 'codex', args: [], agent: 'codex', worktree: true },
  { id: 'copilot-worktree', name: 'Copilot in a fresh worktree', cwd: '~', command: 'copilot', args: [], agent: 'copilot', worktree: true },
  { id: 'gemini-worktree', name: 'Gemini CLI in a fresh worktree', cwd: '~', command: 'gemini', args: [], worktree: true },
  { id: 'opencode-worktree', name: 'OpenCode in a fresh worktree', cwd: '~', command: 'opencode', args: [], worktree: true },
  { id: 'cursor-agent-worktree', name: 'Cursor Agent in a fresh worktree', cwd: '~', command: 'cursor-agent', args: [], worktree: true },
  { id: 'amp-worktree', name: 'Amp in a fresh worktree', cwd: '~', command: 'amp', args: [], worktree: true },
  { id: 'kimi-worktree', name: 'Kimi CLI in a fresh worktree', cwd: '~', command: 'kimi', args: [], worktree: true }
]

export interface Recommendation {
  /** The CLI's binary, as agent-support.ts names it. */
  command: string
  presetId: string
  /** The approval mode, in plain words: what it does on its own and what it asks you first. */
  approval: string
}

export const RECOMMENDED: readonly Recommendation[] = [
  { command: 'claude', presetId: 'claude-worktree', approval: 'Asks you before each edit and each command, and the request shows on the canvas with Allow and Deny.' },
  { command: 'codex', presetId: 'codex-worktree', approval: 'Edits and runs commands inside the worktree on its own, and asks you before anything outside it or on the network.' },
  { command: 'copilot', presetId: 'copilot-worktree', approval: 'Reads on its own, and asks you in its terminal before each edit, command or web request.' },
  { command: 'gemini', presetId: 'gemini-worktree', approval: 'Reads on its own, and asks you in its terminal before each edit and each command.' },
  { command: 'opencode', presetId: 'opencode-worktree', approval: 'Edits and runs commands without asking, and asks only before it leaves the worktree. The worktree keeps your checkout as it was.' },
  { command: 'cursor-agent', presetId: 'cursor-agent-worktree', approval: 'Asks you in its terminal before it runs a command.' },
  { command: 'amp', presetId: 'amp-worktree', approval: 'Runs a few safe commands on its own, and asks you in its terminal before anything else.' },
  { command: 'kimi', presetId: 'kimi-worktree', approval: 'Reads on its own, and asks you in its terminal before each edit and each command.' }
]

export function recommendationFor(command: string): Recommendation | undefined {
  return RECOMMENDED.find((r) => r.command === command)
}

export function recommendationOfPreset(presetId: string): Recommendation | undefined {
  return RECOMMENDED.find((r) => r.presetId === presetId)
}

export function isRecommended(presetId: string): boolean {
  return recommendationOfPreset(presetId) !== undefined
}
