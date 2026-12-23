/**
 * M1040. The One zoom colours for a reader that cannot see a stylesheet, and the
 * one mapping from the app's state to them.
 *
 * WebGL needs numbers, so the hexes tokens.css declares are said again here and
 * `verify:eight:material eight.palette.1` holds the two equal.
 *
 * NOT A SECOND SET OF STATES. What a panel is doing is still derived once, by
 * `panels/panel-state.ts`; a mark is how that answer is painted here. The one thing
 * a Tone does not carry is WHICH job a working agent has, because in a room one
 * agent builds while another checks it. The room knows that, so it is passed in.
 */
import type { Tone } from '@renderer/panels/panel-state'

/** How an agent is painted: blue, violet, amber, green, red, or resting. */
export type Mark = 'build' | 'check' | 'need' | 'done' | 'fail' | 'idle'
export const MARKS: readonly Mark[] = ['build', 'check', 'need', 'done', 'fail', 'idle']

/** What a room has asked an agent to do. Breaking and reading are both checking. */
export type Job = 'build' | 'fix' | 'break' | 'read'

const MARK_OF: Record<Tone, Mark> = {
  working: 'build',
  starting: 'build',
  'needs-you': 'need',
  done: 'done',
  exited: 'fail',
  idle: 'idle',
  asleep: 'idle',
  none: 'idle',
  kind: 'idle'
}

/** The job only splits WORK: an agent told to check that is asking you something still needs you. */
export function markOf(tone: Tone, job?: Job): Mark {
  const mark = MARK_OF[tone]
  return mark === 'build' && (job === 'break' || job === 'read') ? 'check' : mark
}

export type EightTheme = 'light' | 'dark'

export const MARK_HEX: Record<EightTheme, Record<Mark, string>> = {
  light: { build: '#2f7bf6', check: '#8b5cf6', need: '#f2a100', done: '#1fa463', fail: '#dc3b30', idle: '#a3abbd' },
  dark: { build: '#7cacf8', check: '#b69cff', need: '#fbc02d', done: '#5fd39a', fail: '#ff8a80', idle: '#6b7182' }
}

export type Rgb = readonly [number, number, number]

/** `#rrggbb` as 0..1 sRGB. */
export function rgbOf(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
