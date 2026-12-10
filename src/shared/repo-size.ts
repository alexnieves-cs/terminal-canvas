/**
 * M807. How big a repository is, said on the start sheet before a task copies it.
 *
 * A task works in its own git worktree, and `git worktree add` writes every
 * tracked file before the agent starts. On a Mac that is slow for a large tree:
 * measured on a GitHub macos runner (git 2.56.1, 100,000 files) the checkout
 * alone took 17 to 61 s and was all in `unpack_trees`; parallel checkout
 * (`checkout.workers`) helped by a third at best and never reached seconds.
 * In the app the same tree took over eight minutes. So the sheet says so
 * BEFORE the start, from a count that costs one index read, rather than
 * leaving a person watching an agent that has not been given its folder yet.
 * docs/build-log/m807-large-repo-start.md has the numbers.
 */

/** Past this many tracked files the copy takes long enough to be worth a sentence. */
export const LARGE_REPO_FILES = 20_000

/** The sheet's sentence, or null when the tree is small or its size is unknown. */
export function largeRepoLine(files: number | null | undefined): string | null {
  if (typeof files !== 'number' || !Number.isFinite(files) || files < LARGE_REPO_FILES) return null
  const n = Math.round(files / 1000).toLocaleString('en-US')
  return `This repository tracks about ${n},000 files. The task's own copy is written before the agent starts, which can take several minutes on a Mac.`
}
