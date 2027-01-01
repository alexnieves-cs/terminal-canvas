/**
 * M840 (lane AG). ONE SUPPORT TABLE for the agent CLIs the app ships a preset
 * for. Before this, what each CLI gets lived in five places that agreed only
 * by hand: the guide's table (docs/guide/agents.md), the first-run doctor's
 * install and sign-in lines (onboarding.ts), the built-in presets
 * (main/presets.ts), the optional-CLI probe list (env-report.ts) and the
 * backend registry (agent-backends.ts). A sixth copy was coming with the
 * website's "works with" strip.
 *
 * The split is deliberate. What a CLI can DO in a chat panel is a measured
 * fact in `BACKENDS`, so those cells are DERIVED here and never restated: a
 * cell cannot promise a door the registry does not have. What only words can
 * say (the name, the install line, the sign-in line, the vendor's page) is
 * the row itself.
 *
 * Readers: onboarding.ts takes its install and sign-in lines from here;
 * `npm run agents:table` writes the guide's table from `supportTable()`; and
 * `verify:meta agent-support.1` / `.2` fail when the guide, the presets or
 * the probe list drift from the rows.
 *
 * Pure: no electron, no node. It imports the backend registry's VALUE, which
 * imports nothing back.
 */
import { BACKENDS, type AgentBackend } from './agent-backends'

export interface AgentSupportRow {
  /** The built-in preset's id and the probe's name. */
  id: string
  /** The name the guide and the website use. */
  label: string
  /** The binary on the login PATH. */
  command: string
  /** One line a person pastes to install it. Copied, never run by the app. */
  install: string
  /** What a person types once to sign in. Copied, never run by the app. */
  signIn: string
  /** The vendor's own page, which is where an install line is checked against. */
  docs: string
  /** A node beside the panel for each subagent the CLI starts. Only Claude Code writes what that reads. */
  subagents: boolean
}

export const AGENT_SUPPORT: readonly AgentSupportRow[] = [
  { id: 'claude', label: 'Claude Code', command: 'claude', install: 'npm install -g @anthropic-ai/claude-code', signIn: 'claude', docs: 'https://docs.anthropic.com/en/docs/claude-code', subagents: true },
  { id: 'codex', label: 'Codex', command: 'codex', install: 'npm install -g @openai/codex', signIn: 'codex login', docs: 'https://github.com/openai/codex', subagents: false },
  { id: 'copilot', label: 'GitHub Copilot CLI', command: 'copilot', install: 'npm install -g @github/copilot', signIn: 'copilot', docs: 'https://docs.github.com/en/copilot/how-tos/copilot-cli/install-copilot-cli', subagents: false },
  { id: 'gemini', label: 'Gemini CLI', command: 'gemini', install: 'npm install -g @google/gemini-cli', signIn: 'gemini', docs: 'https://github.com/google-gemini/gemini-cli', subagents: false },
  { id: 'opencode', label: 'OpenCode', command: 'opencode', install: 'curl -fsSL https://opencode.ai/install | bash', signIn: 'opencode auth login', docs: 'https://opencode.ai/docs/', subagents: false },
  { id: 'cursor-agent', label: 'Cursor Agent', command: 'cursor-agent', install: 'curl https://cursor.com/install -fsS | bash', signIn: 'cursor-agent login', docs: 'https://cursor.com/docs/cli/installation', subagents: false },
  { id: 'amp', label: 'Amp', command: 'amp', install: 'curl -fsSL https://ampcode.com/install.sh | bash', signIn: 'amp login', docs: 'https://ampcode.com/manual', subagents: false },
  { id: 'kimi', label: 'Kimi CLI', command: 'kimi', install: 'curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash', signIn: 'kimi', docs: 'https://www.kimi.com/code/docs/en/kimi-code-cli/getting-started', subagents: false }
]

export function supportRow(id: string): AgentSupportRow | null {
  return AGENT_SUPPORT.find((row) => row.id === id) ?? null
}

/** M1251. A row of the registry as a person is told of it: "Codex", "GitHub Copilot CLI (acp)". */
export function engineName(backend: AgentBackend): string {
  const row = BACKENDS[backend], cli = supportRow(row.binary)
  return cli === null ? row.label : `${cli.label}${row.label.slice(row.binary.length)}`
}

/**
 * An opt-in backend whose permission door has been SEEN working against the
 * real CLI. `copilot --acp` was (M119). `codex app-server` (M722) asks too,
 * but its one real turn is still owed (docs/manual/owed-checks.md), so it is
 * left out on purpose: the guide must not promise a door nobody has watched open.
 */
const PROVEN_OPT_IN: Readonly<Record<string, string>> = { acp: 'In ACP mode' }

export interface AgentSupportFacts {
  /** A chat panel exists for this CLI: the registry has a row named for its binary. */
  chat: boolean
  /** `yes`: the default chat door asks on the canvas. A sentence: only an opt-in door does. `no`: none does. */
  permissions: 'yes' | 'no' | string
  /** The inspector shows tokens and cost. */
  cost: boolean
  subagents: boolean
}

export function supportFacts(row: AgentSupportRow): AgentSupportFacts {
  // M847. An opt-in row that still owes its real turn is not counted: the
  // guide says what has been watched working, and nothing else.
  const doors = Object.values(BACKENDS).filter((backend) => backend.binary === row.command && backend.owed === undefined)
  const own = doors.find((backend) => backend.id === row.command)
  const optIn = doors.find((backend) => backend.id !== row.command && backend.asksPermission && PROVEN_OPT_IN[backend.id] !== undefined)
  return {
    chat: own !== undefined,
    permissions: own?.asksPermission === true ? 'yes' : optIn !== undefined ? PROVEN_OPT_IN[optIn.id] : 'no',
    cost: own?.reportsCost === true,
    subagents: row.subagents
  }
}

function pick(ids: readonly string[], field: 'install' | 'signIn'): Readonly<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const id of ids) {
    const row = supportRow(id)
    if (row !== null) out[id] = row[field]
  }
  return out
}

/** The install line for each of `ids` that has a row. */
export function installCommandsFor(ids: readonly string[]): Readonly<Record<string, string>> {
  return pick(ids, 'install')
}

/** The sign-in line for each of `ids` that has a row. */
export function signInCommandsFor(ids: readonly string[]): Readonly<Record<string, string>> {
  return pick(ids, 'signIn')
}

export const SUPPORT_TABLE_HEADER = ['Agent', 'Command', 'Runs in a terminal panel', 'Chat panel', 'Permission requests on the canvas', 'Tokens and cost', 'Subagent nodes'] as const

const yesNo = (value: boolean): string => (value ? 'Yes' : 'No')

/**
 * The guide's table, header first, as cells. The last row is the shell: any
 * command runs in a terminal panel, which is the promise the page opens with.
 */
export function supportTable(): string[][] {
  const rows = AGENT_SUPPORT.map((row) => {
    const facts = supportFacts(row)
    const permissions = facts.permissions === 'yes' ? 'Yes' : facts.permissions === 'no' ? 'No' : facts.permissions
    return [row.label, '`' + row.command + '`', 'Yes', yesNo(facts.chat), permissions, yesNo(facts.cost), yesNo(facts.subagents)]
  })
  return [[...SUPPORT_TABLE_HEADER], ...rows, ['Any shell', 'your login shell', 'Yes', 'No', 'No', 'No', 'No']]
}

/** The names for a "works with" line, in the table's order. */
export function supportedAgentNames(): string[] {
  return AGENT_SUPPORT.map((row) => row.label)
}
