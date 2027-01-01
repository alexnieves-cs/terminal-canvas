import { redactClip, redactCut, redactLines, redactSecrets, type CutEnds } from './redact'

/**
 * M96. THE ONE OUTWARD GATE.
 *
 * Pane content leaving the app — a plan's `read`, an agent's context, an
 * export, M103's browser-pane read — passes here and nowhere else. It is
 * `redactSecrets` (M39's scrubber, the one export already applies) plus a
 * note naming WHERE the content came from and how many placeholders were
 * written, so the caller can say so beside what it shows. One gate rather
 * than one call per reader, because a reader added later that forgets the
 * call has no symptom at all: the token simply goes with the text.
 *
 * Pure; `verify:verbs gate.1` plants a token in a real scrollback log and
 * reads it back through this.
 */
export interface Outward {
  text: string
  redacted: number
  /** `from panel p1 · 1 secret redacted`, or `from panel p1` when nothing was. */
  note: string
}

/** M1401. `cut`: which ends of the text were cut before it came here. Without it, half a key at a cut shows. */
export function outward(text: string, source: string, cut?: CutEnds): Outward {
  const { text: scrubbed, count } = cut === undefined ? redactSecrets(text) : redactCut(text, cut)
  const note = count === 0 ? `from ${source}` : `from ${source} · ${count} secret${count === 1 ? '' : 's'} redacted`
  return { text: scrubbed, redacted: count, note }
}

/** M1401. One short line from a text, scrubbed before it is clipped: `…` only where something was left out. */
export function outwardClip(text: string, max: number, end = '…'): string {
  return text.length > max ? `${redactClip(text, max - end.length).trimEnd()}${end}` : redactSecrets(text).text
}

/** M1401. Lines that are drawn one by one, such as a diff's: as many come back as went in, each at its own place. */
export function outwardLines(lines: readonly string[]): string[] {
  return redactLines(lines)
}
