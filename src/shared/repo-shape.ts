/**
 * M709. The repository's SHAPE for the World's City lens: every tracked path
 * and how many lines changed in it since HEAD — never a line of content.
 * Pure (both parsers and the cap), so `verify:world-lens wl.shape.1` checks it
 * in plain node; main's `repo-shape.ts` runs git and caches by HEAD.
 *
 * The cap is the City's budget, not git's: past 20k files a district grid is
 * a carpet, and the answer says `truncated` rather than pretend it is whole.
 */

export const REPO_SHAPE_MAX = 20_000

export interface RepoShapeFile {
  path: string
  /** Lines added plus removed since HEAD; 0 for an unchanged or binary file. */
  lines: number
}

export interface RepoShape {
  files: RepoShapeFile[]
  truncated: boolean
}

/** `git ls-files` output → paths, blanks dropped. */
export function parseLsFiles(text: string): string[] {
  return text.split('\n').map((l) => l.trim()).filter((l) => l !== '')
}

/** `git diff --numstat HEAD` output → lines changed per path; a binary (`-`) counts 0. */
export function parseNumstat(text: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const line of text.split('\n')) {
    const [add, del, ...rest] = line.split('\t')
    const path = rest.join('\t')
    if (path === '' || add === undefined || del === undefined) continue
    const n = (Number.parseInt(add, 10) || 0) + (Number.parseInt(del, 10) || 0)
    out.set(path, add === '-' ? 0 : n)
  }
  return out
}

export function repoShape(paths: readonly string[], lines: ReadonlyMap<string, number>, max: number = REPO_SHAPE_MAX): RepoShape {
  const kept = paths.slice(0, max)
  return { files: kept.map((path) => ({ path, lines: lines.get(path) ?? 0 })), truncated: paths.length > max }
}
