import { outward, outwardLines } from '@shared/outward'
import type { ReviewDiff, ReviewFile } from '@shared/review'
import { readPatch, type ChangeFile } from '../depth/change'

/**
 * M1214. A file's diff as the review door gives it, for `<ChangeDepth>`. Null
 * where that would count wrong: the door stops after some hundred lines, and a
 * card that adds up what it was given would say that less was changed.
 */
export function asChange(file: ReviewFile, diff: ReviewDiff): ChangeFile[] | null {
  if (diff.kind !== 'diff' || diff.truncated > 0) return null
  // Scrubbed without its sign, which has to stay: the lines are counted by it.
  const own = (kind: string): boolean => kind === 'add' || kind === 'del' || kind === 'context'
  const shown = outwardLines(diff.lines.map((l) => (own(l.kind) ? l.text.slice(1) : l.text)))
  const path = outward(file.path, 'a file name').text
  const read = readPatch(diff.lines.map((l, i) => (own(l.kind) ? l.text.slice(0, 1) : '') + (shown[i] ?? '')).join('\n'), path)
  const one = read[0]
  // Only ever one file, by the name the list has: git names a new one after nothing at all.
  return read.length !== 1 || one === undefined ? null : [{ ...one, path, ...(file.untracked ? { is: 'added' as const } : {}) }]
}
