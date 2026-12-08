import { execFile } from 'node:child_process'
import { parseLsFiles, parseNumstat, repoShape, type RepoShape } from '../shared/repo-shape'

/**
 * M709. `git:shape` — the City lens's map of a repository (shared/repo-shape.ts).
 * Read-only: `ls-files`, `rev-parse HEAD` and `diff --numstat HEAD`, never a
 * file's contents, never a write, never a fetch. Cached per root and HEAD for
 * a few seconds so a room refreshing its city does not fork git each time.
 */

const CACHE_MS = 5_000
const cache = new Map<string, { head: string; at: number; shape: RepoShape }>()

function git(cwd: string, args: readonly string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('git', [...args], { cwd, maxBuffer: 32 * 1024 * 1024, timeout: 10_000 }, (err, stdout) => resolve(err ? null : stdout))
  })
}

export async function readRepoShape(root: unknown, now: number = Date.now()): Promise<RepoShape | null> {
  if (typeof root !== 'string' || !root.startsWith('/')) return null
  const head = (await git(root, ['rev-parse', 'HEAD']))?.trim() ?? null
  if (head === null) return null
  const hit = cache.get(root)
  if (hit !== undefined && hit.head === head && now - hit.at < CACHE_MS) return hit.shape
  const [ls, numstat] = await Promise.all([git(root, ['ls-files']), git(root, ['diff', '--numstat', 'HEAD'])])
  if (ls === null) return null
  const shape = repoShape(parseLsFiles(ls), parseNumstat(numstat ?? ''))
  cache.set(root, { head, at: now, shape })
  return shape
}
