import { updateSentence, type UpdateState } from '@renderer/session/update-store'
import { isRequiredCli, type EnvReport } from '@shared/env-report'
import { VM_RUNTIME_NAME } from '@shared/vm-lane'
import { mcpClientSnippets } from '@shared/mcp-clients'
import type { Command } from '../palette-model'
import { withReason } from './with-reason'



/**
 * M48. The Environment scope: a door at rest, and one INFORMATION row per
 * fact of the report. Information rows run nothing — they exist so "why does
 * Claude not appear" has an answer one Cmd+K away, in the same surface every
 * other answer lives in. Exported so verify:palette drives it from a report
 * fixture; `null` (the invoke has not answered) yields the door alone,
 * disabled with a reason, never an absent door.
 */
export const REASON_NO_ENV_REPORT = 'the environment has not been read yet'

/**
 * M531. The door's count. Optional agents (gemini, opencode…) are counted
 * apart: "3 of 8 CLIs found" would read as five things wrong on a machine
 * that is set up exactly as it needs to be.
 */
export function environmentCount(report: EnvReport): string {
  const required = report.clis.filter((c) => isRequiredCli(c.name))
  const agents = report.clis.filter((c) => !isRequiredCli(c.name) && c.path !== null).length
  const base = `${required.filter((c) => c.path !== null).length} of ${required.length} CLIs found`
  return agents === 0 ? base : `${base} · ${agents} more agent${agents === 1 ? '' : 's'}`
}

export function buildEnvironmentRows(report: EnvReport | null, update: UpdateState | null = null): Command[] {
  const rows: Command[] = []
  const info = (id: string, title: string, subtitle: string, searchText: string): Command => ({
    id, title, subtitle, group: 'manage', scope: 'environment', hiddenAtRest: true, searchText, run: () => {}
  })
  rows.push(
    withReason(
      {
        id: 'manage.environment',
        title: 'Environment…',
        subtitle: report === null
          ? 'what the app found at startup'
          : `${environmentCount(report)} · ${report.tmux.kind === 'tmux' ? 'tmux' : 'no tmux'}`,
        group: 'manage',
        entersScope: 'environment',
        searchText: 'environment path claude codex git tmux shell found not found install report',
        run: () => {}
      },
      report === null ? REASON_NO_ENV_REPORT : undefined
    )
  )
  if (report === null) return rows
  rows.push(info('env.shell',
    report.shell.ok ? `Login shell read: ${report.shell.path || 'default'}` : `Login shell could not be read: ${report.shell.path || 'default'}`,
    report.shell.ok
      ? `${report.pathEntries.length} PATH entries resolved from it`
      : `${report.shell.reason ?? 'the probe failed'}, so CLIs installed through your shell's rc files may not be found`,
    'shell zsh bash login probe failed'))
  const INSTALL: Record<string, string> = {
    claude: 'install the Claude Code CLI so `claude` is on your PATH',
    codex: 'install the Codex CLI so `codex` is on your PATH',
    git: 'install git (Xcode command line tools, or Homebrew)',
    // M531. Optional agents: the subtitle says what installing one gives, not that it is needed.
    gemini: 'optional; install Gemini CLI to get its preset',
    copilot: 'optional; install GitHub Copilot CLI to get its preset',
    opencode: 'optional; install OpenCode to get its preset',
    'cursor-agent': 'optional; install Cursor Agent to get its preset',
    amp: 'optional; install Amp to get its preset',
    kimi: 'optional; install Kimi CLI to get its preset'
  }
  for (const cli of report.clis) {
    rows.push(info(`env.cli.${cli.name}`,
      // M841. The sign-in evidence main gathered (existence only). No word
      // for "did not look": plain `found` is what main could not tell.
      cli.path === null ? `${cli.name}: not found`
        : cli.signIn === 'found' ? `${cli.name}: installed and signed in`
          : cli.signIn === 'none' ? `${cli.name}: installed, no sign-in found`
            : `${cli.name}: found`,
      cli.path ?? INSTALL[cli.name] ?? 'not on PATH',
      `${cli.name} cli found missing install path sign in signed login`))
  }
  // M550 (lane J). One row for the VM runtimes, optional like the agents:
  // "none" is a plain fact, never a fault, and it says what would give one.
  if (report.vm !== undefined) {
    const chosen = report.vm.chosen
    rows.push(info('env.vm',
      chosen === null ? 'Sandboxed lanes: no VM runtime' : `Sandboxed lanes: ${VM_RUNTIME_NAME[chosen]}`,
      report.vm.runtimes.length === 0
        ? 'not probed'
        : report.vm.runtimes.map((r) => `${VM_RUNTIME_NAME[r.id]}: ${r.why}`).join(' · '),
      'vm sandbox sandboxed container docker orbstack apple runtime lane'))
  }
  rows.push(info('env.tmux',
    report.tmux.kind === 'tmux' ? 'tmux: in use' : 'tmux: not in use, so sessions end with the window',
    report.tmux.path ? `${report.tmux.path} — ${report.tmux.reason}` : report.tmux.reason,
    'tmux backend session survive'))
  rows.push(info('env.path', `PATH: ${report.pathEntries.length} entries`, report.pathEntries.join(' · ') || '(empty)', 'path entries'))
  rows.push(info('env.layout',
    report.layout.backupWritten ? 'Layout file: a newer file was preserved as .bak' : 'Layout file',
    report.layout.path || '(not yet written)', 'layout file json bak'))
  // M54. The door. The launcher is on PATH inside every panel already; the
  // subtitle is the one line that puts it on PATH outside.
  // `?? null`: a report built by an older main (or a fixture) has no key at
  // all, and absent reads as null rather than as a crash.
  const control = report.control ?? null
  rows.push(info('env.tc',
    control === null ? 'tc: not available in this instance' : `tc: ${control.cliPath}`,
    control === null
      ? 'another instance of this build owns the control socket'
      : `on PATH inside every panel; for every other terminal, Terminal Canvas menu, Put tc on the PATH…`,
    'tc cli command line socket url scheme'))
  // M851 (WF8). One row per MCP client, each COPYING its setup, built from
  // the path above so nothing needs editing after a paste (the guide's
  // version says "replace YOU"). These are the scope's only rows with a verb
  // besides the door: copying is the answer to "how do I add this", and a
  // row that only showed a JSON file in a subtitle would be unreadable.
  // No tc in this instance, no rows: a snippet pointing at a socket another
  // instance owns would set a client up against the wrong app.
  if (control !== null) {
    for (const s of mcpClientSnippets(control.cliPath)) {
      rows.push({
        id: `env.mcp.${s.id}`,
        title: `Set up MCP in ${s.client}`,
        subtitle: `copies the setup: ${s.where}`,
        group: 'manage',
        scope: 'environment',
        hiddenAtRest: true,
        searchText: `mcp server tc ${s.client} ${s.id} copy config setup add`,
        run: () => { void navigator.clipboard?.writeText(s.text) }
      })
    }
  }
    rows.push(info('env.probed', `Read at ${new Date(report.probedAt).toLocaleTimeString()}`,
    'once, at launch. A CLI installed since is not seen until relaunch', 'probed at time relaunch'))
  // M123. FOUR sentences for the update notice — not checked, up to date,
  // newer, could not check — and `not checked` is the rest state: the
  // launch check is off by default, and "never asked" must not read as
  // "up to date". Never a fifth row for `newer` with a verb: the
  // information rows do nothing on Enter (their `run` is a no-op by the
  // scope's rule); the door with the verb is `Check for updates…`.
  const u = update ?? EMPTY_UPDATE
  rows.push(info('env.update',
    `Update: ${updateSentence(u)}`,
    u.result === null
      ? 'Check for updates… asks GitHub by hand; the launch check is a setting, off by default'
      : u.result.kind === 'newer'
        ? `${u.result.url}. Nothing is downloaded or installed; download the release by hand`
        : u.result.kind === 'current'
          ? `read at ${new Date(u.at).toLocaleTimeString()} from the releases feed`
          : 'the releases feed was asked and did not answer usefully; try again later',
    'update release version newer github check'))
  return rows
}
const EMPTY_UPDATE: UpdateState = { result: null, checking: false, at: 0 }