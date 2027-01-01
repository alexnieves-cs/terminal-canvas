import { outward, outwardLines } from '@shared/outward'
import type { ReviewDiff, ReviewFile } from '@shared/review'
import { readPatch, tallyOf, type ChangeFile } from '../depth/change'

/**
 * M1214. A file's diff as the review door gives it, for `<ChangeDepth>`. Null
 * where that would tell it wrong: the door stops after some hundred lines, and
 * it knows a renamed file by its new name only, as if all of it were new. What
 * git counted in the file is the measure.
 */
export function asChange(file: ReviewFile, diff: ReviewDiff): ChangeFile[] | null {
  if (diff.kind !== 'diff' || diff.truncated > 0 || file.renamedFrom !== undefined) return null
  // Scrubbed without its sign, which has to stay: the lines are counted by it. What is a line of the file is counted too, as the
  // last line of a key that was taken out begins with dashes of its own.
  let old = 0, now = 0
  const signs = diff.lines.map(({ text }) => {
    const c = text[0] ?? ' '
    if (old > 0 || now > 0) { if (c === '\\') return ''; if (c !== '+') old -= 1; if (c !== '-') now -= 1; return c }
    const h = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(text)
    if (h !== null) { old = Number(h[1] ?? 1); now = Number(h[2] ?? 1) }
    return ''
  })
  const raw = diff.lines.map((l, i) => l.text.slice((signs[i] ?? '').length)), shown = outwardLines(raw)
  // One key in place of another reads the same here, and the same line twice would be told as no change, or as one of its spaces.
  const even = (t: string | undefined): string => (t ?? '').replace(/\s+/g, ' ').trim()
  const gone = new Map<string, Set<string>>()
  signs.forEach((s, i) => { if (s === '-' && shown[i] !== raw[i]) gone.set(even(shown[i]), (gone.get(even(shown[i])) ?? new Set()).add(even(raw[i]))) })
  const text = (i: number): string => { const t = shown[i] ?? '', was = signs[i] === '+' && t !== raw[i] ? gone.get(even(t)) : undefined; return was === undefined || was.has(even(raw[i])) ? t : `${t} (another one, hidden here)` }
  const path = outward(file.path, 'a file name').text
  const read = readPatch(signs.map((s, i) => s + text(i)).join('\n'), path)
  const one = read[0]
  // Only ever one file, by the name the list has: git names a new one after nothing at all.
  if (read.length !== 1 || one === undefined) return null
  const much = tallyOf(read)
  if (!file.untracked && (much.added !== file.added || much.gone !== file.removed)) return null
  return [{ ...one, path, ...(file.untracked ? { is: 'added' as const } : {}) }]
}
