import type { ReplayBlob, ReplayCommit, ReplayGit, ReplayGitRequest, ReplayGitResult } from '../shared/replay'
import type { GitRunner } from './review-engine'

/**
 * M1211. WHAT GIT KNOWS ABOUT HOW A CHANGE WAS MADE: every file of it at the
 * commit it began from, at each commit made on the way, and at the end.
 *
 * A room commits the work at every hand-over, so these are the files as each
 * agent left them. They stay in the repository after the lane's folder is
 * removed, because the merge that accepted the work holds them.
 *
 * Only read. Nothing is written to the repository, no ref and no object.
 */

/** A file larger than this is not walked through by anybody. */
const BLOB_MAX = 1024 * 1024
/** All of it together: git's answer has to fit the runner's 64 MB, one byte to a character. */
const ALL_MAX = 48 * 1024 * 1024
const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/
const NONE = /^0+$/

export interface ReplayGitDeps {
  run: GitRunner
  /** The folders whose repository could hold the work, when its own folder is gone. */
  roots: () => readonly string[]
}

const slash = (p: string): string => p.replace(/(.)\/+$/, '$1')

/**
 * The folders the edits were made in. The lane's own when it is known, and by
 * either of its names (`/private/var` is `/var` on a Mac). A lane that is gone
 * is found by its files: the folder under which most of the edited paths are
 * files of this change.
 */
export function foldersOf(lane: string | undefined, edited: readonly string[], changed: ReadonlySet<string>): string[] {
  const twin = (p: string): string => (p.startsWith('/private/') ? p.slice('/private'.length) : `/private${p}`)
  if (lane !== undefined && lane !== '') return [slash(lane), twin(slash(lane))]
  const votes = new Map<string, number>()
  for (const path of new Set(edited)) {
    // The longest end that is a file of this change, so `a/src/x.ts` never counts as `src/x.ts` of a folder `a` that is part of the work.
    for (let i = path.indexOf('/', 0); i !== -1; i = path.indexOf('/', i + 1)) {
      if (!changed.has(path.slice(i + 1))) continue
      const at = path.slice(0, i)
      votes.set(at, (votes.get(at) ?? 0) + 1)
      break
    }
  }
  const best = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0]
  return best === undefined ? [] : [best, twin(best)]
}

export const underFolder = (path: string, folders: readonly string[]): string | null => {
  const at = folders.find((f) => path.startsWith(`${f}/`))
  const rel = at === undefined ? path.startsWith('/') ? null : path : path.slice(at.length + 1)
  return rel === null || rel === '' || rel.split('/').includes('..') ? null : rel
}

export function createReplayGit(deps: ReplayGitDeps): (req: ReplayGitRequest) => Promise<ReplayGitResult> {
  const line = async (args: string[]): Promise<string | null> => { const r = await deps.run(args); return r.ok ? r.stdout.trim() : null }

  async function rootWith(req: ReplayGitRequest, wanted: string): Promise<string | null> {
    for (const root of new Set([...(req.lane === undefined || req.lane === '' ? [] : [req.lane]), ...deps.roots()].filter((r) => r.startsWith('/')))) {
      if (await line(['-C', root, 'cat-file', '-e', `${wanted}^{commit}`]) !== null && await line(['-C', root, 'cat-file', '-e', `${req.base}^{commit}`]) !== null) return root
    }
    return null
  }

  /** The end of the work: what was merged, and not the merge, which also holds whatever landed beside it. */
  async function tipOf(root: string, req: ReplayGitRequest): Promise<{ tip: string; squashed: boolean } | null> {
    if (req.merged === undefined) {
      const head = req.lane === undefined ? null : await line(['-C', req.lane, 'rev-parse', '--verify', 'HEAD^{commit}'])
      return head === null ? null : { tip: head, squashed: false }
    }
    const said = await line(['-C', root, 'rev-list', '--no-walk', '--parents', req.merged])
    if (said === null) return null
    const [own, , second, more] = said.split(' ')
    if (own === undefined) return null
    if (second !== undefined && more === undefined && await line(['-C', root, 'merge-base', '--is-ancestor', req.base, second]) !== null) return { tip: second, squashed: false }
    return { tip: own, squashed: second === undefined }
  }

  /** `path -> blob` for these paths at a commit. A path that is not there is not in the answer. */
  async function treeAt(root: string, sha: string, paths: readonly string[]): Promise<Map<string, { blob: string; mode: string }> | null> {
    const out = new Map<string, { blob: string; mode: string }>()
    for (let i = 0; i < paths.length; i += 500) {
      const r = await deps.run(['-C', root, '--literal-pathspecs', 'ls-tree', '-r', '-z', '--full-tree', sha, '--', ...paths.slice(i, i + 500)])
      if (!r.ok) return null
      for (const row of r.stdout.split('\0')) {
        const m = /^(\d+) (\w+) ([0-9a-f]+)\t([\s\S]+)$/.exec(row)
        if (m !== null) out.set(m[4] as string, { blob: m[3] as string, mode: m[1] as string })
      }
    }
    return out
  }

  async function blobsOf(root: string, wanted: ReadonlyMap<string, string>): Promise<Record<string, ReplayBlob> | null> {
    const out: Record<string, ReplayBlob> = {}
    const ask: string[] = []
    for (const [sha, mode] of wanted) { if (mode === '160000') out[sha] = { not: 'link' }; else ask.push(sha) }
    if (ask.length === 0) return out
    const sizes = await deps.run(['-C', root, 'cat-file', '--batch-check=%(objectname) %(objectsize)'], { input: `${ask.join('\n')}\n` })
    if (!sizes.ok) return null
    const take: string[] = []
    let all = 0
    // The last ones first: where there is too much, how it ended matters more than how it began.
    for (const row of sizes.stdout.trim().split('\n').reverse()) {
      const [sha, n] = row.split(' ') as [string, string]
      const size = Number(n)
      if (!Number.isInteger(size)) { out[sha] = { not: 'unread' }; continue }
      if (size > BLOB_MAX || all + size > ALL_MAX) { out[sha] = { not: 'large' }; continue }
      all += size
      take.push(sha)
    }
    if (take.length === 0) return out
    // One byte to a character, so git's sizes count what is here.
    const r = await deps.run(['-C', root, 'cat-file', '--batch'], { input: `${take.join('\n')}\n`, bytes: true })
    if (!r.ok) return null
    let at = 0
    while (at < r.stdout.length) {
      const end = r.stdout.indexOf('\n', at)
      const [sha, , n] = r.stdout.slice(at, end).split(' ') as [string, string, string]
      const from = end + 1, size = Number(n)
      if (end === -1 || !Number.isInteger(size)) break
      const raw = r.stdout.slice(from, from + size)
      out[sha] = raw.includes('\0') ? { not: 'binary' } : textOf(raw)
      at = from + size + 1
    }
    for (const sha of take) out[sha] ??= { not: 'unread' }
    return out
  }

  return async (req) => {
    const gone = (reason: string): ReplayGitResult => ({ kind: 'gone', reason })
    if (!SHA.test(req.base) || (req.merged !== undefined && !SHA.test(req.merged)) || (req.lane !== undefined && req.lane !== '' && !req.lane.startsWith('/'))) return gone('the record does not say which commits these were')
    const root = await rootWith(req, req.merged ?? req.base)
    if (root === null) return gone('the repository no longer has the commits it was made in')
    const end = await tipOf(root, req)
    if (end === null) return gone('git could not say how it ended')
    const base = await line(['-C', root, 'merge-base', req.base, end.tip])
    if (base === null || !SHA.test(base)) return gone('git could not say where it began')

    // `--first-parent`: a merge on the way is one step, told as what it did to the work and not as everybody else's commits.
    const log = await deps.run(['-C', root, '-c', 'core.quotePath=false', 'log', '--first-parent', '--diff-merges=first-parent', '--reverse', '--raw', '--no-renames', '--no-abbrev', '-z', '--format=%x01%H %ct %P', `${base}..${end.tip}`])
    if (!log.ok) return gone('git could not read the commits it was made in')
    const commits: Array<ReplayCommit & { parents: string[]; modes: Map<string, string> }> = []
    for (const part of log.stdout.split('\x01').slice(1)) {
      const fields = part.split('\0')
      const [sha, ct, ...parents] = (fields[0] as string).trim().split(' ') as [string, string, ...string[]]
      const files: Record<string, string | null> = {}
      const modes = new Map<string, string>()
      for (let i = 1; i < fields.length; i++) {
        const m = /^\s*:(\d+) (\d+) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])/.exec(fields[i] as string)
        const path = fields[i + 1]
        if (m === null || path === undefined) continue
        i++
        const blob = NONE.test(m[4] as string) ? null : m[4] as string
        files[path] = blob
        if (blob !== null) modes.set(blob, m[2] as string)
      }
      commits.push({ sha, at: Number(ct) * 1000, files, parents, modes })
    }

    // Landed without a merge, other people's commits may lie between, and none of them says what the lane held: only the last one is known to be ours.
    if (end.squashed) commits.splice(0, commits.length - 1)

    // The files of THIS change. What a merge brought in is somebody else's, unless the work has that file too.
    const ours = new Set<string>()
    for (const c of commits) if (c.parents.length < 2) for (const p of Object.keys(c.files)) ours.add(p)
    for (const c of commits) {
      if (c.parents.length < 2) continue
      const both = await deps.run(['-C', root, 'diff-tree', '-c', '-r', '-z', '--name-only', '--no-commit-id', c.sha])
      if (!both.ok) return gone('git could not read a merge it was made with')
      for (const p of both.stdout.split('\0')) if (p !== '') ours.add(p)
    }
    const folders = foldersOf(req.lane, req.edited, ours)
    for (const p of req.edited) { const rel = underFolder(p, folders); if (rel !== null) ours.add(rel) }
    const paths = [...ours].sort()

    const wanted = new Map<string, string>()
    const at = async (sha: string): Promise<Record<string, string | null> | null> => {
      const tree = await treeAt(root, sha, paths)
      if (tree === null) return null
      const files: Record<string, string | null> = {}
      for (const p of paths) { const f = tree.get(p); files[p] = f?.blob ?? null; if (f !== undefined) wanted.set(f.blob, f.mode) }
      return files
    }
    const began = await at(base)
    if (began === null) return gone('git could not read the commit it began from')
    const out: ReplayCommit[] = []
    for (const c of commits) {
      const files: Record<string, string | null> = {}
      for (const [p, blob] of Object.entries(c.files)) {
        if (!ours.has(p)) continue
        files[p] = blob
        if (blob !== null) wanted.set(blob, c.modes.get(blob) ?? '100644')
      }
      const brought = c.parents[1] === undefined ? undefined : await at(c.parents[1])
      if (brought === null) return gone('git could not read a commit that was brought in')
      out.push({ sha: c.sha, at: c.at, files, ...(brought === undefined ? {} : { base: brought }) })
    }
    const blobs = await blobsOf(root, wanted)
    if (blobs === null) return gone('git could not read the files')
    const read: ReplayGit = { base, tip: end.tip, squashed: end.squashed, folders, files: began, commits: out, blobs }
    return { kind: 'read', ...read }
  }
}

/** Text only when nothing is lost by reading it as text. */
function textOf(raw: string): ReplayBlob {
  const bytes = Buffer.from(raw, 'latin1')
  const text = bytes.toString('utf8')
  return Buffer.from(text, 'utf8').equals(bytes) ? { text } : { not: 'binary' }
}
