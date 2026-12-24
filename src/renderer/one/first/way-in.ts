import { agentRows, probesFromReport, signInCommand } from '@shared/onboarding'
import type { EnvReport } from '@shared/env-report'

/**
 * M1291. What this computer needs before a first room can work, from what main
 * found. Rooms run Claude Code (`LANE_ENGINE`), so that is the program asked
 * for. A sign-in nobody could find is a guess (sign-in-evidence.ts), so it
 * always leaves a way past.
 */
export type WayIn =
  | { kind: 'looking' }
  | { kind: 'ready'; line: string }
  | { kind: 'sign-in'; title: string; why: string; command: string }
  | { kind: 'install'; title: string; why: string; command: string }
  /** The computer did not answer. Starting is still offered: a guess never blocks. */
  | { kind: 'unsure'; line: string }

/**
 * Anthropic's own installer, which needs nothing else, and then the sign-in, so
 * one line is all there is to paste. npm (the setup card's line) needs Node.js,
 * and a new Mac has none.
 */
const INSTALLED = '~/.local/bin/claude'
export const INSTALL_AND_SIGN_IN = `curl -fsSL https://claude.ai/install.sh | bash && ${INSTALLED} auth login`

const listed = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

export function wayIn(report: EnvReport | null | undefined): WayIn {
  if (report === undefined) return { kind: 'looking' }
  const rows = agentRows(probesFromReport(report), [])
  const claude = rows.rows.find((r) => r.id === 'claude')
  if (claude === undefined || claude.phase === 'unknown') return { kind: 'unsure', line: 'This computer did not say which agents it has. Starting works if Claude Code is installed.' }
  if (claude.phase === 'missing') {
    const others = rows.rows.filter((r) => r.phase === 'found').map((r) => r.label)
    return {
      kind: 'install', title: 'Get Claude Code first', command: INSTALL_AND_SIGN_IN,
      why: `${others.length === 0 ? 'It is the agent that does the work.' : `You have ${listed(others)}. A room works with Claude Code for now.`} Paste this line in the Terminal app. It installs Claude Code, then helps you sign in.`
    }
  }
  if (claude.signIn === 'none') {
    // Its own installer leaves that folder off PATH, so the short name can be unknown in Terminal while this app finds it.
    const own = report?.clis.find((c) => c.name === 'claude')?.path?.endsWith('/.local/bin/claude') === true
    return { kind: 'sign-in', title: 'Sign in to Claude Code', command: `${own ? INSTALLED : signInCommand('claude') ?? 'claude'} auth login`, why: 'It is installed, but no sign-in was found. Paste this line in the Terminal app and follow what it says.' }
  }
  return { kind: 'ready', line: `Claude Code${claude.version === undefined ? '' : ` ${/\d[\w.-]*/.exec(claude.version)?.[0] ?? ''}`.trimEnd()} is here${claude.signIn === 'found' ? ' and signed in' : ''}.` }
}
