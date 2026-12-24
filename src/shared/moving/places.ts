import type { LayoutSnapshot, PersistedPanel, Workspace } from '../layout-schema'
import { insideDirectory, laneOfPath, normaliseScopePath } from '../work-scope'

/**
 * M1300. WHICH REPOSITORY something was about, from paths the app wrote down.
 * A folder nobody recorded as a repository stands for itself; it is never
 * guessed to be part of another one. No file is read, so a repository that has
 * since been moved or deleted still names the work that was done in it.
 */
export interface Places {
  /** The repository or folder a path belongs to, or undefined when it says nothing: no path, the home folder, the root. */
  of(path: string | undefined): string | undefined
  /** `owner/name` of a GitHub task, when exactly one known folder has that name. */
  named(repository: string): string | undefined
}

const HOME = /^\/(?:Users|home)\/(?!Shared(?:\/|$))[^/]+/
/** `~` and `/Users/me` are one place. Only when every home the layout names is the same one can that be said. */
function homeIn(paths: readonly string[]): string | undefined {
  const homes = new Set(paths.flatMap((p) => HOME.exec(p)?.[0] ?? []))
  return homes.size === 1 ? [...homes][0] : undefined
}

export function cwdOf(p: PersistedPanel): string | undefined {
  if (p.kind === undefined || p.kind === 'terminal') return p.cwd
  if (p.kind === 'chat') return p.chat.sandbox === true ? undefined : p.chat.cwd
  return undefined
}

export function placesIn(layout: LayoutSnapshot, ws: Workspace): Places {
  const cwds = ws.panels.flatMap((p) => cwdOf(p) ?? [])
  const subjects = ws.panels.flatMap((p) => (p.kind === 'review' ? [p.subject.repoRoot] : p.kind === 'memory' ? [p.source.root] : []))
  const known = [...layout.worktrees.map((w) => w.root), ...Object.values(layout.baselines).map((b) => b.root), ...subjects]
  const all = [...known, ...cwds, ...layout.worktrees.map((w) => w.path), ...layout.teammates.flatMap((t) => t.places), ...layout.recentDirectories]
  const home = homeIn(all)
  const full = (path: string): string | null => normaliseScopePath(home !== undefined && (path === '~' || path.startsWith('~/')) ? home + path.slice(1) : path)
  /** `~/x` with no home known is still one folder, and says so by its own spelling. */
  const spelt = (path: string): string | undefined => {
    const abs = full(path.trim())
    if (abs !== null) return abs === '/' || HOME.exec(abs)?.[0] === abs ? undefined : abs
    const own = path.trim().replace(/\/+$/, '')
    return own === '' || own === '~' || own === '.' ? undefined : own
  }
  const lanes = layout.worktrees.map((w) => ({ ...w, path: spelt(w.path) ?? w.path }))
  const roots = [...new Set(known.flatMap((r) => spelt(r) ?? []))].filter((r) => !lanes.some((l) => l.path === r))
  const of = (path: string | undefined): string | undefined => {
    let at = path === undefined ? undefined : spelt(path)
    // A lane can be cut from inside another one, so out of every lane it is in. Counted, because a file can say two are in each other.
    for (let i = 0; i <= lanes.length && at !== undefined; i += 1) {
      const lane = laneOfPath(at, lanes)
      if (lane === undefined) break
      at = spelt(lane.root)
    }
    if (at === undefined) return undefined
    const inside = at
    // The deepest one it is in: a repository inside another is its own.
    return roots.filter((r) => insideDirectory(r, inside)).sort((a, b) => b.length - a.length)[0] ?? inside
  }
  return {
    of,
    named: (repository) => {
      const name = repository.split('/').pop()?.toLowerCase()
      const hits = [...new Set([...roots, ...cwds.flatMap((c) => of(c) ?? [])])].filter((r) => r.split('/').pop()?.toLowerCase() === name)
      return name !== undefined && name !== '' && hits.length === 1 ? hits[0] : undefined
    }
  }
}

/** The shortest endings that tell these folders apart: `api` and `web`, or `a/api` and `b/api`. */
export function placeNames(places: readonly string[]): Map<string, string> {
  const tail = (p: string, n: number): string => p.split('/').filter((s) => s !== '').slice(-n).join('/') || p
  return new Map(places.map((p) => {
    let n = 1
    while (n < p.split('/').length && places.some((q) => q !== p && tail(q, n) === tail(p, n))) n += 1
    return [p, tail(p, n)]
  }))
}
