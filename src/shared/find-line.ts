/**
 * M853 (WF3). Where a search hit's line sits in a terminal's own buffer.
 *
 * The search answers from MAIN's durable log, and its `lineIndex` counts lines
 * in that file, not rows in the panel's xterm buffer: the log outlives a
 * relaunch, a clear and a rationed scrollback, and a long line the log keeps
 * whole is several rows on screen. So the panel is asked for the TEXT, and the
 * newest row holding it wins (the search itself reads newest first, so the
 * row shown is the one the person picked, not an older repeat).
 *
 * Compared trimmed and case-blind, like the search. A wrapped line only fits
 * its head in one row, so a row that is a long enough start of the hit counts
 * too. Imports nothing; plain-node tier (verify:workflow-fit wf3.find.1).
 */

/** Shortest head of a wrapped hit line a row may match on (shorter heads match too much). */
const MIN_HEAD = 24

const norm = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase()

export function findLineRow(rows: readonly string[], line: string): number | null {
  const needle = norm(line)
  if (needle === '') return null
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = norm(rows[i] ?? '')
    if (row === '') continue
    if (row.includes(needle)) return i
    if (row.length >= MIN_HEAD && needle.startsWith(row)) return i
  }
  return null
}
