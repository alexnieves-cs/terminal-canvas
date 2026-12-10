import { basename } from 'node:path'
import { DEFAULT_PRESET_ID, type Preset } from '../shared/layout-schema'
import {
  IPC_EVENTS,
  type CapturedPanel,
  type PresetTemplate,
  type PresetListRow
} from '../shared/ipc-contract'
import type { AgentKind, AgentOptions } from '../shared/cost'
import { WORKTREE_PRESETS } from '../shared/recommended-presets'

/**
 * The preset helpers, and deliberately NOTHING that touches the disk, the
 * environment, or Electron.
 *
 * `resolveAvailability` takes a `which` function rather than importing
 * shell-env.ts, for the same reason layout-store.ts takes its file path as a
 * parameter: an import of anything impure here would drag verify:layout out of
 * the plain-node tier, where every check costs a process spawn instead of a
 * function call.
 */

/**
 * Built-ins are CODE, not data, and never written to layout.json.
 *
 * Persisting them would mean deleting one brings it back on the next launch —
 * a bug with no good explanation — and it would grow a file that layout-store
 * rewrites in full on every coalesced save.
 *
 * `shell` carries no command on purpose: absent means "the user's login
 * shell", which only main can resolve, and hardcoding /bin/zsh here would give
 * every bash and fish user the wrong program.
 */
export const BUILT_IN_PRESETS: Preset[] = [
  { id: DEFAULT_PRESET_ID, name: 'Login shell', cwd: '~', args: ['-l'] },
  { id: 'claude', name: 'Claude', cwd: '~', command: 'claude', args: [], agent: 'claude-code' },
  {
    id: 'claude-plan',
    name: 'Claude (plan mode)',
    cwd: '~',
    command: 'claude',
    args: [],
    agent: 'claude-code',
    // M20. The knobs ride in agentOptions rather than in `args` so they are
    // VALIDATED on the way in and READABLE on the way out — a hand-written
    // args entry spawns identically but shows nothing in the chrome, because
    // nothing can tell a permission mode from any other argument.
    //
    // `plan` and not bypassPermissions, deliberately: a built-in ships to
    // everyone and is the one preset a new user is most likely to try, so the
    // one that comes in the box is the one that CANNOT write. A
    // bypassPermissions built-in would be this app shipping an agent with no
    // permission checks as a default affordance.
    agentOptions: { permissionMode: 'plan' }
  },
  { id: 'codex', name: 'Codex', cwd: '~', command: 'codex', args: [], agent: 'codex' },
  // M118. The probe the chat doors read for copilot's availability (codex's rule), and a terminal running the interactive CLI.
  { id: 'copilot', name: 'Copilot', cwd: '~', command: 'copilot', args: [], agent: 'copilot' },
  // M531 (G1). More agents in the box: TermCanvas and Superset ship these,
  // and onboarding has offered Gemini since M180 with no way to start it.
  // Plain commands with no `agent` kind — AgentKind drives cost and
  // transcript parsing, which none of these have measured — so each is a
  // terminal running the CLI's own interactive mode. Disabled in the menu
  // and hidden in the palette until the CLI is on the login PATH.
  { id: 'gemini', name: 'Gemini CLI', cwd: '~', command: 'gemini', args: [] },
  { id: 'opencode', name: 'OpenCode', cwd: '~', command: 'opencode', args: [] },
  { id: 'cursor-agent', name: 'Cursor Agent', cwd: '~', command: 'cursor-agent', args: [] },
  { id: 'amp', name: 'Amp', cwd: '~', command: 'amp', args: [] },
  { id: 'kimi', name: 'Kimi CLI', cwd: '~', command: 'kimi', args: [] },
  // M37. The feature's door without a preset editor: presets are captured
  // from panels and there is no form, so a built-in is how a new user finds
  // "spawn in a fresh worktree" at all. `~` is the same cwd every built-in
  // has; a panel spawned from here in a directory that is not a repository is
  // refused a worktree and SAYS so in the inspector rather than failing.
  {
    id: 'claude-worktree',
    name: 'Claude in a fresh worktree',
    cwd: '~',
    command: 'claude',
    args: [],
    agent: 'claude-code',
    worktree: true
  },
  // M846 (AG6). The same for every other agent CLI: each is that CLI's
  // recommended preset (shared/recommended-presets.ts), marked in the sheet.
  ...WORKTREE_PRESETS
]

/** Built-ins first, so the menu order is stable as the user adds their own. */
export function allPresets(user: Preset[]): Preset[] {
  return [...BUILT_IN_PRESETS, ...user]
}

/**
 * The format layer only checks that defaultPresetId LOOKS like an id; only
 * here is the built-in list known, so only here can "names nothing" be
 * detected. Falling back rather than returning null because Cmd+N doing
 * nothing at all is the worse failure.
 */
export function resolveDefault(user: Preset[], id: string): Preset {
  const found = allPresets(user).find((p) => p.id === id)
  // M253 (the critic, 2). Cmd+N spawns from the template this resolves, pushed
  // ahead of time — it never passes through `unreviewedPresetReason`. So an
  // unread pack preset is never the resolved default, however it came to be
  // named one (the palette row is disabled too, but a hand-edited layout or
  // an older build could still name it).
  return found !== undefined && found.reviewed !== false ? found : BUILT_IN_PRESETS[0]
}

/**
 * A preset as the renderer needs it — the panel id and the name stripped off.
 *
 * Absence is preserved by CONSTRUCTION rather than by copying the whole
 * object: spreading a preset would carry `command: undefined` into the
 * payload, which survives structured clone but reads as "explicitly none" to
 * any later `'command' in template` check.
 */
export function templateOf(preset: {
  cwd: string
  command?: string
  args: string[]
  w?: number
  h?: number
  agent?: AgentKind
  agentOptions?: AgentOptions
  worktree?: boolean
  env?: Record<string, string>
}): PresetTemplate {
  const template: PresetTemplate = { cwd: preset.cwd, args: [...preset.args] }
  if (preset.command !== undefined) template.command = preset.command
  if (preset.w !== undefined) template.w = preset.w
  if (preset.h !== undefined) template.h = preset.h
  if (preset.agent !== undefined) template.agent = preset.agent
  if (preset.agentOptions !== undefined) template.agentOptions = preset.agentOptions
  // M37. Same absent-stays-absent rule as every field above it.
  if (preset.worktree !== undefined) template.worktree = preset.worktree
  // M147. Same rule.
  if (preset.env !== undefined) template.env = { ...preset.env }
  return template
}

/**
 * Tell one renderer what Cmd+N should spawn from now on.
 *
 * It lives HERE, not inline in main/index.ts, so verify:panels can install the
 * very push production installs instead of a hand-written send in the harness
 * — the same reason panels-entry.cjs re-exports attachPtyLifecycle rather than
 * letting the suite write its own lambda. verify:panels 32 is the check that
 * depends on it, and a copy in the harness would have proven the harness
 * right and production still inert.
 *
 * `sender` and `store` are structural types on purpose: an electron import
 * here would drag this file (and verify:layout's preset checks with it) out of
 * the plain-node tier, exactly as an fs import would to layout-store.ts.
 */
export function pushDefaultPreset(
  sender: { send(channel: string, template: PresetTemplate): void },
  store: { presets(): Preset[]; defaultPresetId(): string }
): void {
  sender.send(
    IPC_EVENTS.PRESET_DEFAULT,
    templateOf(resolveDefault(store.presets(), store.defaultPresetId()))
  )
}

/** Checked against the built-ins too, so `u`-ids can never shadow `claude`. */
export function mintPresetId(user: Preset[]): string {
  const used = new Set(allPresets(user).map((p) => p.id))
  let n = 1
  while (used.has(`u${n}`)) n += 1
  return `u${n}`
}

/** Same trick as mintPresetId, and the same file, because ids are minted here. */
export function mintPromptId(existing: { id: string }[]): string {
  const used = new Set(existing.map((p) => p.id))
  let n = 1
  while (used.has(`p${n}`)) n += 1
  return `p${n}`
}

/**
 * M5a builds no modal, so a saved preset names itself. `~` becomes "home"
 * because basename('~') is '~', which reads as a typo rather than a place.
 */
export function autoName(
  spec: { command?: string; cwd: string },
  existing: Preset[]
): string {
  const command = spec.command ? basename(spec.command) : 'login shell'
  const where = spec.cwd === '~' ? 'home' : basename(spec.cwd)
  const base = `${command} — ${where}`
  const taken = new Set(existing.map((p) => p.name))
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base} ${n}`)) n += 1
  return `${base} ${n}`
}

/**
 * The one place a captured panel becomes a preset.
 *
 * Both save surfaces call this: the menu's focused-panel path and M8c's
 * preset:save-panel invoke from the inspector. It is main's because both of
 * its decisions are main's — `mintPresetId` has to see every existing id
 * including the built-ins, and `autoName` has to see every existing NAME to
 * de-duplicate. A renderer-side reconstruction would see neither.
 *
 * Rebuilt field by field rather than spread, the fourth site to obey the
 * absent-command rule: spreading `captured` would carry `command: undefined`
 * into the object, where `'command' in preset` then reads TRUE — a different
 * fact from the field being absent, and the one that survives an IPC
 * structured clone. Every command-less preset would start spawning a
 * hardcoded shell instead of the user's real login shell.
 */
export function presetFromCapture(user: Preset[], captured: CapturedPanel): Preset {
  return {
    id: mintPresetId(user),
    name: autoName(captured, allPresets(user)),
    cwd: captured.cwd,
    ...(captured.command !== undefined ? { command: captured.command } : {}),
    args: [...captured.args],
    w: captured.w,
    h: captured.h,
    ...(captured.agent !== undefined ? { agent: captured.agent } : {}),
    ...(captured.agentOptions !== undefined ? { agentOptions: captured.agentOptions } : {}),
    // M147. A captured panel's ENVIRONMENT is never saved: it holds the
    // secrets the login shell exported (#31), and a preset is a file.
    // M37. A panel that asked for a worktree saves as a preset that asks for
    // one — its cwd is the repository cwd, never the worktree path (see
    // PersistedTerminalPanel.worktree), so the preset spawns a NEW worktree.
    ...(captured.worktree !== undefined ? { worktree: captured.worktree } : {})
  }
}

export interface PresetAvailability {
  preset: Preset
  available: boolean
}

/**
 * A preset whose command is not on the resolved login PATH must not be
 * spawnable: it would open a panel that dies instantly with "command not
 * found", which reads as the app being broken rather than the CLI being
 * missing. Same loud-fallback posture as shell-env.ts and probeTmux.
 *
 * Cached per command because several presets commonly share one binary, and
 * `which` hits the filesystem once per PATH entry.
 */
export function resolveAvailability(
  presets: Preset[],
  which: (command: string) => string | null
): PresetAvailability[] {
  const cache = new Map<string, boolean>()
  return presets.map((preset) => {
    // No command means the login shell, which always exists.
    if (!preset.command) return { preset, available: true }
    let available = cache.get(preset.command)
    if (available === undefined) {
      available = which(preset.command) !== null
      cache.set(preset.command, available)
    }
    return { preset, available }
  })
}

/** Says WHY it is disabled. A greyed-out row with no reason is a bug report. */
export function menuLabel(entry: PresetAvailability): string {
  // M253. Before availability: an unread preset will not spawn even when its
  // command is on the PATH, and the reason a person can act on is "read it".
  if (entry.preset.reviewed === false) return `${entry.preset.name} — from a pack, not read yet`
  return entry.available ? entry.preset.name : `${entry.preset.name} — not found on PATH`
}

/**
 * The palette's view of the presets. Built HERE rather than in the renderer
 * because two of the four fields are main's alone: availability comes from the
 * login PATH, and "built-in" is knowable only where BUILT_IN_PRESETS is.
 *
 * The subtitle is what makes a preset searchable by directory, which is the
 * second thing anyone types into a palette after the name.
 */
export function presetRows(entries: PresetAvailability[], defaultId: string): PresetListRow[] {
  const builtIn = new Set(BUILT_IN_PRESETS.map((p) => p.id))
  return entries.map(({ preset, available }) => ({
    id: preset.id,
    name: preset.name,
    available,
    builtIn: builtIn.has(preset.id),
    isDefault: preset.id === defaultId,
    // "the user's login shell" spelled out, because only main can resolve an
    // absent command and the renderer must not guess (it would get zsh).
    subtitle: `${preset.command ?? 'login shell'} — ${preset.cwd}`,
    cwd: preset.cwd,
    ...(preset.command !== undefined ? { command: preset.command } : {}),
    ...(preset.agent !== undefined ? { agent: preset.agent } : {}),
    ...(preset.agentOptions !== undefined ? { agentOptions: { ...preset.agentOptions } } : {}),
    // M37. Absent stays absent, so the palette's toggle row can say "off"
    // for a preset that never asked and "on" for one that did.
    ...(preset.worktree !== undefined ? { worktree: preset.worktree } : {}),
    // M253. Carried so the palette can say WHY a row will not spawn and offer
    // "I've read this" beside it, rather than a row that silently does nothing.
    ...(preset.reviewed === false ? { reviewed: false as const } : {})
  }))
}

/**
 * M253. THE one refusal sentence for a preset that arrived in a pack and has
 * not been read. Every spawn path that resolves a user preset asks this —
 * the menu, the palette, the spawn sheet and `tc spawn` — so none can reach
 * a stranger's command by a door the others guard.
 */
export function unreviewedPresetReason(preset: { name: string; reviewed?: false }): string | null {
  if (preset.reviewed !== false) return null
  return `"${preset.name}" came from a pack and has not been read yet; open it in ⌘K › Presets and choose "I've read this" before spawning it`
}

/**
 * M440. Agents the person turned on become presets. The first one is ⌘N
 * (`defaultId`). None turned on leaves the login shell, which is already the
 * built-in default. Gemini has no `AgentKind`, so its preset carries no
 * `agent` — a kind map, not a comparison against a backend literal.
 */
const PRESET_AGENT: Readonly<Record<string, AgentKind>> = {
  claude: 'claude-code',
  codex: 'codex',
  copilot: 'copilot'
}

export function presetsFromEnabledAgents(enabled: readonly { id: string; label: string; command?: string }[]): { presets: Preset[]; defaultId: string } {
  const presets = enabled.map((agent): Preset => {
    const kind = PRESET_AGENT[agent.id]
    return {
      id: agent.id,
      name: agent.label,
      cwd: '~',
      command: agent.command ?? agent.id,
      args: [],
      ...(kind === undefined ? {} : { agent: kind })
    }
  })
  return { presets, defaultId: presets[0] === undefined ? DEFAULT_PRESET_ID : presets[0].id }
}
