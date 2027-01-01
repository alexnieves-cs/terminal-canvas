import type { WorktreeListRow } from '@shared/ipc-contract'
import { insideDirectory } from '@shared/work-scope'

type Copy = Pick<WorktreeListRow, 'path' | 'root'>

/** An agent's own copy is not a repository to start in: work begun there would be built on a branch nobody has accepted. */
export function repositoryOf(dir: string, copies: readonly Copy[]): string {
  let at = dir
  // A copy may have been made from another copy. Never more steps than there are copies, however the list is broken.
  for (let n = 0; n < copies.length; n += 1) {
    const copy = copies.find((c) => insideDirectory(c.path, at))
    if (copy === undefined || copy.root === at) break
    at = copy.root
  }
  return at
}

/** M1237. The repository most of these folders are in, each agent's copy counted for the one it was made from. */
export async function likelyRepository(dirs: readonly string[], rootOf: (dir: string) => Promise<string | null>, listCopies: () => Promise<readonly Copy[]>): Promise<string | undefined> {
  // Without the list a copy cannot be told from a repository, so there is no guess: it is asked.
  const copies = await listCopies().catch(() => null)
  if (copies === null) return undefined
  const counts = new Map<string, number>()
  for (const d of dirs) { const at = repositoryOf(d, copies); counts.set(at, (counts.get(at) ?? 0) + 1) }
  for (const [dir] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
    const root = await rootOf(dir).catch(() => null)
    // Again: git names a folder by its real path, and the panel may have had another.
    if (root !== null) return repositoryOf(root, copies)
  }
  return undefined
}
