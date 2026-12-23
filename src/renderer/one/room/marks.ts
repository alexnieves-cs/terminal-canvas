import type { ReviewDiff, ReviewDiffRequest, ReviewResult, ReviewSubject } from '@shared/review'

interface Review { at(subject: ReviewSubject): Promise<ReviewResult>; diff(req: ReviewDiffRequest): Promise<ReviewDiff> }

/**
 * M1111. The files where git left both versions when it brought `base` in: of `only`, or of all that changed since.
 *
 * The last mark of a clash names the commit that was brought in, and the app brings it in by its full name. So a file
 * that is about such marks is not taken for one that has them.
 */
export async function filesWithMarks(review: Review, path: string, base: string, only?: readonly string[]): Promise<string[]> {
  const mark = new RegExp(`^\\+?>+ ${base}`)
  let files = only
  if (files === undefined) {
    const all = await review.at({ subjectId: '', repoRoot: path, baselineSha: base, label: '' })
    if (all.kind !== 'clean' && all.kind !== 'changes' && all.kind !== 'shared') throw new Error('git could not read the folder')
    files = all.kind === 'clean' ? [] : all.files.map((f) => f.path)
  }
  const has = await Promise.all(files.map(async (file) => {
    const d = await review.diff({ repoRoot: path, baselineSha: base, path: file, untracked: false })
    return d.kind === 'diff' && d.lines.some((x) => x.kind === 'add' && mark.test(x.text))
  }))
  return files.filter((_, i) => has[i])
}
