/**
 * M48. The environment report's SHAPE, shared by main (which builds it) and
 * the renderer (which renders it). The builder stays in main/env-report.ts;
 * this file imports nothing, like every other shared contract, so the web
 * project can name the type without reaching into main.
 */
import type { VmProbe } from './vm-lane'

export type RequiredCli = 'claude' | 'codex' | 'git'
/**
 * M531 (G1). Agent CLIs a built-in preset runs, probed so their presets and
 * onboarding rows can say installed or not. OPTIONAL, unlike the three above:
 * most people have none of them, so a missing one is listed as missing and
 * never folded into probeOutcome's "not found — install it" sentence, which
 * would tell every user to install five tools they never asked for.
 */
export type AgentCli = 'gemini' | 'copilot' | 'opencode' | 'cursor-agent' | 'amp' | 'kimi'
export type CliName = RequiredCli | AgentCli
export const REQUIRED_CLIS: readonly RequiredCli[] = ['claude', 'codex', 'git']
// M841. copilot joined: its preset shipped (M119) before it was probed, so its
// row could say neither installed nor signed in.
export const AGENT_CLIS: readonly AgentCli[] = ['gemini', 'copilot', 'opencode', 'cursor-agent', 'amp', 'kimi']
export const REPORTED_CLIS: readonly CliName[] = [...REQUIRED_CLIS, ...AGENT_CLIS]

export function isRequiredCli(name: string): name is RequiredCli {
  return (REQUIRED_CLIS as readonly string[]).includes(name)
}

/**
 * M643. Whether main found EVIDENCE of a sign-in for an agent CLI: a
 * credentials file, a keychain item or an API-key variable NAME exists.
 * `none` is "looked and found nothing", never "signed out"; absent is "did
 * not look" (main/sign-in-evidence.ts). Existence only: no value crosses.
 */
export type SignInEvidence = 'found' | 'none'

export interface EnvReport {
  probedAt: number
  shell: { path: string; ok: boolean; reason?: string }
  pathEntries: string[]
  /**
   * `version` is what the CLI printed for `--version` (FR1): absent when it
   * was not found, did not answer in time, or printed nothing, so the card
   * says "version unknown" only when that is true.
   */
  clis: Array<{ name: CliName; path: string | null; version?: string; signIn?: SignInEvidence }>
  tmux: { kind: 'tmux' | 'direct'; reason: string; path: string | null }
  layout: { path: string; backupWritten: boolean }
  /** Sorted key names of the resolved login environment. Names, never values. */
  envKeys: string[]
  /** M54. The control socket and the `tc` launcher; null when this instance owns no door. */
  control: { socket: string; cliPath: string } | null
  /**
   * M107. What discovery DID: which shells were asked and which folders were
   * checked, and whether the shell answered at all. Absent on a report built
   * by an older main (a fixture); `probeOutcome` then reads the shell as
   * reported — and a shell that did not answer is never `not-found`.
   */
  probe?: { shells: string[]; folders: string[]; timedOut: boolean }
  /**
   * M550 (lane J). The VM runtimes a sandboxed lane could use. OPTIONAL like
   * the agent CLIs: none is ever a fault, and absent is an older main.
   */
  vm?: VmProbe
  /**
   * RL3. Whether the login environment's character locale is UTF-8, read the
   * way POSIX does (LC_ALL, then LC_CTYPE, then LANG). A word, never the
   * value: the report carries names only. `unset` is common on a Mac (a GUI
   * app's login shell often has no LANG) and is not a fault; `other` is a
   * locale set on purpose to something else, such as C.
   */
  locale?: 'utf8' | 'other' | 'unset'
  /**
   * RL3. Whether the volume holding the app's data folder has room to save
   * to. A word, never a size or a path. `full` is under DATA_DISK_FLOOR free:
   * on a Mac the app still opens on a full disk (its first writes fit, or
   * fail where nothing reads the error), and then every save is lost with
   * nothing said. Absent when it was not read.
   */
  disk?: 'ok' | 'full'
}

/** RL3. Below this much free space on the data folder's volume, saves cannot be trusted. */
export const DATA_DISK_FLOOR = 20 * 1024 * 1024

/** RL3. The volume's standing from its free bytes; undefined when they could not be read. */
export function diskOf(freeBytes: number | null | undefined): 'ok' | 'full' | undefined {
  if (typeof freeBytes !== 'number' || !Number.isFinite(freeBytes) || freeBytes < 0) return undefined
  return freeBytes < DATA_DISK_FLOOR ? 'full' : 'ok'
}

/** RL3. What to tell a person whose disk is full; the boot box's sentence (crash-guard.ts), so the two never disagree. */
export function diskSentence(report: Pick<EnvReport, 'disk'>): string | null {
  if (report.disk !== 'full') return null
  return 'Your disk is full, so Terminal Canvas cannot save its data. Free up space, then open the app again.'
}

/** RL3. The character locale a process started from `env` would use. */
export function localeOf(env: Record<string, string | undefined>): 'utf8' | 'other' | 'unset' {
  const value = [env['LC_ALL'], env['LC_CTYPE'], env['LANG']].find((v) => v !== undefined && v !== '')
  if (value === undefined) return 'unset'
  return /utf-?8/i.test(value) ? 'utf8' : 'other'
}

/** RL3. What to tell a person whose locale is set to something other than UTF-8; null when there is nothing to say. */
export function localeSentence(report: Pick<EnvReport, 'locale'>): string | null {
  if (report.locale !== 'other') return null
  return 'Your login shell sets a locale that is not UTF-8, so agents may print accented letters and symbols as "?". Set LANG=en_US.UTF-8 (and no LC_ALL) in ~/.zprofile, then Check again.'
}

export type ProbeOutcome =
  | { kind: 'found'; sentence: string }
  | { kind: 'not-found'; sentence: string }
  | { kind: 'no-answer'; sentence: string }

/**
 * M107. THREE STATES, NEVER TWO. A shell that timed out or never answered is
 * `no-answer` — a slow or prompting `~/.zshrc` — and says the `~/.zprofile`
 * fix; only a shell that ANSWERED and still had no CLI is `not-found`.
 * Collapsing the two sends a user to reinstall a CLI that is installed.
 */
export function probeOutcome(report: EnvReport): ProbeOutcome {
  const found = report.clis.filter((c) => c.path !== null).map((c) => c.name)
  // M531. Only a required CLI can be missing in this sentence; an absent optional agent is not a fault.
  const missing = report.clis.filter((c) => c.path === null && isRequiredCli(c.name)).map((c) => c.name)
  const shells = report.probe?.shells ?? (report.shell.path === '' ? [] : [report.shell.path])
  const folders = report.probe?.folders ?? report.pathEntries
  const asked = `asked ${shells.length === 0 ? 'no shell' : shells.join(', ')} · checked ${folders.length} folder${folders.length === 1 ? '' : 's'}`
  if (!report.shell.ok || report.probe?.timedOut === true) {
    return { kind: 'no-answer', sentence: `the shell didn't answer (${report.shell.reason ?? 'no reply'}), likely a slow or prompting ~/.zshrc; put PATH edits in ~/.zprofile, then Check again · ${asked}` }
  }
  if (missing.length === 0) return { kind: 'found', sentence: `${found.join(', ')} found · ${asked}` }
  return { kind: 'not-found', sentence: `${missing.join(', ')} not found. Install ${missing.length === 1 ? 'it' : 'them'} so ${missing.length === 1 ? 'it is' : 'they are'} on the login PATH · ${asked}` }
}

/** For harnesses that register the handler without a real probe behind it. */
/**
 * M440. One binary, three answers. A timeout is `unknown` — discovery did not
 * answer — and is never reported as missing. `versionWords` says so when the
 * binary was found and printed no version.
 */
export const BINARY_PROBE_TIMEOUT_MS = 5000

export type BinaryProbeClass = 'found' | 'missing' | 'unknown'

export function classifyBinaryProbe(probe: { path: string | null; timedOut?: boolean }): BinaryProbeClass {
  if (probe.timedOut === true) return 'unknown'
  if (probe.path === null || probe.path === '') return 'missing'
  return 'found'
}

export function versionWords(version: string | null | undefined): string {
  if (version === undefined || version === null || version.trim() === '') return 'version unknown'
  return version.trim()
}

export function probeWithin<T>(
  work: Promise<T>,
  ms: number,
  timer: { set(fn: () => void, ms: number): unknown; clear(id: unknown): void }
): Promise<T | { timedOut: true }> {
  return new Promise((resolve) => {
    let settled = false
    const id = timer.set(() => {
      if (settled) return
      settled = true
      resolve({ timedOut: true })
    }, ms)
    work.then((value) => {
      if (settled) return
      settled = true
      timer.clear(id)
      resolve(value)
    }, () => {
      if (settled) return
      settled = true
      timer.clear(id)
      resolve({ timedOut: true })
    })
  })
}

export const INERT_ENV_REPORT: EnvReport = {
  probedAt: 0,
  shell: { path: '', ok: true },
  pathEntries: [],
  clis: REPORTED_CLIS.map((name) => ({ name, path: null })),
  tmux: { kind: 'direct', reason: 'not probed', path: null },
  layout: { path: '', backupWritten: false },
  envKeys: [],
  control: null
}
