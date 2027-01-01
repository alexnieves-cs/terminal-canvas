import { lstat, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tidyPath, underFolder, type ReplayBlob, type ReplayCommit, type ReplayGit, type ReplayGitRequest, type ReplayGitResult } from '../shared/replay'
import type { GitRunner } from './review-engine'

/**
 * M1211. WHAT GIT KNOWS ABOUT HOW A CHANGE WAS MADE: every file of it at the
 * commit it began from, at each commit made on the way, and at the end.
 *
 * A room commits the work at every hand-over, so these are the files as each
 * agent left them. They stay in the repository after the lane's folder is
 * removed, because the merge that accepted the work holds them.
 *
 * While the work is open its folder is read too: what is not committed yet is
 * part of it all the same.
 *
 * Only read. Nothing is written to the repository, no ref and no object.
 */

/** A file larger than this is not walked through by anybody. */
const BLOB_MAX = 1024 * 1024
/** All of it together: git's answer has to fit the runner's 64 MB, one byte to a character. */
const ALL_MAX = 48 * 1024 * 1024
/** More new files than this lying about are not the work: somebody forgot a `.gitignore`. */
const LOOSE_MAX = 2000
const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/
const NONE = /^0+$/

export interface ReplayGitDeps {
  run: GitRunner
  /** The folders of the repositories this app works in. No other repository is read, whatever is asked. */
  roots: () => readonly string[]
}

/** This many git processes side by side: a lane that brought main in sixty times asks sixty of them. */
const WIDE = 8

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

export function createReplayGit(deps: ReplayGitDeps): (req: ReplayGitRequest) => Promise<ReplayGitResult> {
  const line = async (args: string[]): Promise<string | null> => { const r = await deps.run(args); return r.ok ? r.stdout.trim() : null }

  /** Where a folder's repository keeps its commits: the same for a lane and for the folder it was cut from. */
  const storeOf = (folder: string): Promise<string | null> => line(['-C', folder, 'rev-parse', '--path-format=absolute', '--git-common-dir'])

  async function rootWith(req: ReplayGitRequest, wanted: string): Promise<string | null> {
    const roots = [...new Set(deps.roots())].filter((r) => r.startsWith('/'))
    // The page names the lane, so it is only taken for one when its repository is one of the app's own.
    let own: string[] = []
    if (req.lane !== undefined && req.lane !== '') {
      const store = await storeOf(req.lane)
      if (store !== null) for (const r of roots) if (r === req.lane || await storeOf(r) === store) { own = [req.lane]; break }
    }
    for (const root of new Set([...own, ...roots])) {
      if (await line(['-C', root, 'cat-file', '-e', `${wanted}^{commit}`]) !== null && await line(['-C', root, 'cat-file', '-e', `${req.base}^{commit}`]) !== null) return root
    }
    return null
  }

  /** The end of the work: what was merged, and not the merge, which also holds whatever landed beside it. */
  async function tipOf(root: string, req: ReplayGitRequest): Promise<{ tip: string; squashed: boolean } | null> {
    if (req.merged === undefined) {
      const head = req.lane !== undefined && root === req.lane ? await line(['-C', req.lane, 'rev-parse', '--verify', 'HEAD^{commit}']) : null
      return head === null ? null : { tip: head, squashed: false }
    }
    const said = await line(['-C', root, 'rev-list', '--no-walk', '--parents', req.merged])
    if (said === null) return null
    const [own, , second, more] = said.split(' ')
    if (own === undefined) return null
    // Landed without a merge of its own, on a commit that had brought the other branch in: that is the end, and not what it brought.
    // Not told by the lane's folder, which stands on the merge too once it has caught up with it.
    if (second !== undefined && req.from !== undefined && await line(['-C', root, 'merge-base', '--is-ancestor', second, req.from]) !== null) return { tip: own, squashed: false }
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
    for (const [sha, mode] of wanted) { if (mode === '160000' || mode === '120000') out[sha] = { not: 'link' }; else ask.push(sha) }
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

  /** Of these files with Windows line ends in the folder, the ones git itself would commit with plain ones. */
  async function plainIn(lane: string, top: string, paths: readonly string[]): Promise<Set<string>> {
    if (paths.length === 0) return new Set()
    const auto = (await line(['-C', lane, 'config', 'core.autocrlf']))?.toLowerCase(), out = new Set<string>()
    for (let i = 0; i < paths.length; i += 500) {
      const r = await deps.run(['-C', top, '--literal-pathspecs', 'ls-files', '--eol', '-z', '-c', '-o', '--', ...paths.slice(i, i + 500)])
      for (const row of r.ok ? r.stdout.split('\0') : []) {
        const m = /^i\/(\S*)\s+w\/\S*\s+attr\/([^\t]*)\t([\s\S]+)$/.exec(row)
        if (m === null) continue
        const has = m[1] as string, attr = (m[2] as string).trim()
        if (/^text( |$)|^eol=/.test(attr) || ((attr.startsWith('text=auto') || (attr === '' && (auto === 'true' || auto === 'input'))) && has !== 'crlf' && has !== 'mixed')) out.add(m[3] as string)
      }
    }
    return out
  }

  /** What is in the folder and in no commit: by path, what the file is now. Null where it was taken away. */
  async function looseIn(lane: string, read: number, edited: readonly string[]): Promise<{ at: number; files: Map<string, ReplayBlob | null>; later: string[]; more: number } | null> {
    const top = await line(['-C', lane, 'rev-parse', '--show-toplevel'])
    const r = top === null ? null : await deps.run(['-C', lane, '--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--ignore-submodules=all'])
    if (top === null || r === null || !r.ok) return null
    const rows = r.stdout.split('\0').filter((l) => l.length > 3).map((l) => ({ is: l.slice(0, 2), p: l.slice(3) }))
    // What git keeps is always told. Of a heap of new files, only the ones somebody is known to have written, and how many more there are.
    const heap = rows.filter((l) => l.is === '??').length > LOOSE_MAX, known = new Set(edited.map((p) => underFolder(p, foldersOf(lane, [], new Set()))))
    const told = heap ? rows.filter((l) => l.is !== '??' || known.has(l.p)) : rows
    const windows: string[] = []
    const files = new Map<string, ReplayBlob | null>(), later: string[] = []
    let at = 0, all = 0
    for (const { is: how, p } of told) {
      const file = join(top, p)
      try {
        // What git calls gone is gone, also where a link took the place of its folder and something else is found through it.
        // Not where the two sides of a merge disagree about it (`UD`): then it may well be there.
        if (how === 'D ' || (how[1] === 'D' && how[0] !== 'U')) throw Object.assign(new Error('gone'), { code: 'ENOENT' })
        const is = await lstat(file)
        // Written, or put here, after the conversations were read: they do not have it yet, and that is no hole.
        if (Math.max(is.mtimeMs, is.ctimeMs) > read) { later.push(p); continue }
        at = Math.max(at, is.mtimeMs)
        if (is.isSymbolicLink() || !is.isFile()) { files.set(p, { not: 'link' }); continue }
        if (is.size > BLOB_MAX || all + is.size > ALL_MAX) { files.set(p, { not: 'large' }); continue }
        all += is.size
        const raw = await readFile(file, 'latin1')
        files.set(p, raw.includes('\0') ? { not: 'binary' } : textOf(raw))
        if (raw.includes('\r\n')) windows.push(p)
      } catch (e) {
        if ((e as { code?: string }).code !== 'ENOENT') { files.set(p, { not: 'unread' }); continue }
        // A file that is gone has no time of its own. Its folder has: that of the last thing that came or went in it.
        // When that is gone too, the nearest one that is not.
        let folder = null
        for (let d = dirname(file); folder === null && d.length >= top.length; d = dirname(d)) folder = await lstat(d).catch(() => null)
        if (folder !== null && folder.mtimeMs > read) later.push(p); else files.set(p, null)
      }
    }
    for (const p of await plainIn(lane, top, windows)) { const is = files.get(p); if (is != null && 'text' in is) files.set(p, { text: is.text.replaceAll('\r\n', '\n') }) }
    return { at: at === 0 ? Math.min(read, Date.now()) : at, files, later, more: rows.length - told.length }
  }

  /** Which of these git was told not to keep. */
  async function apartOf(root: string, paths: readonly string[]): Promise<string[]> {
    const inside = paths.filter((p) => p === '.git' || p.startsWith('.git/')), rest = paths.filter((p) => !inside.includes(p))
    if (rest.length === 0) return inside
    const r = await deps.run(['-C', root, 'check-ignore', '-z', '--stdin'], { input: `${rest.join('\0')}\0` })
    const said = new Set(r.stdout.split('\0'))
    return [...inside, ...rest.filter((p) => said.has(p))]
  }

  return async (asked) => {
    // One spelling of every path, or a folder with a stray slash is a folder with nothing in it.
    const lane = asked.lane === undefined || asked.lane === '' ? undefined : tidyPath(asked.lane) ?? asked.lane
    const { lane: _, ...rest } = asked
    const req: ReplayGitRequest = { ...rest, ...(lane === undefined ? {} : { lane }), edited: asked.edited.flatMap((p) => (p.includes('\0') ? [] : tidyPath(p) ?? [])) }
    const gone = (reason: string): ReplayGitResult => ({ kind: 'gone', reason })
    if (!SHA.test(req.base) || (req.merged !== undefined && !SHA.test(req.merged)) || (req.lane !== undefined && !req.lane.startsWith('/'))) return gone('The record does not say which commits these were.')
    const root = await rootWith(req, req.merged ?? req.base)
    if (root === null) return gone('The repository no longer has the commits it was made in, or it is not one this app works in.')
    const end = await tipOf(root, req)
    if (end === null) return gone('Git could not say how it ended.')
    const base = await line(['-C', root, 'merge-base', req.base, end.tip])
    if (base === null || !SHA.test(base)) return gone('Git could not say where it began.')

    // `--first-parent`: a merge on the way is one step, told as what it did to the work and not as everybody else's commits.
    const log = await deps.run(['-C', root, '-c', 'core.quotePath=false', 'log', '--first-parent', '--diff-merges=first-parent', '--reverse', '--raw', '--no-renames', '--no-abbrev', '-z', '--format=%x01%H %ct %at %P', `${base}..${end.tip}`])
    if (!log.ok) return gone('Git could not read the commits it was made in.')
    const commits: Array<ReplayCommit & { parents: string[]; modes: Map<string, string>; /** Written again somewhere else, by a rebase. */ moved: boolean }> = []
    for (const part of log.stdout.split('\x01').slice(1)) {
      const fields = part.split('\0')
      const [sha, ct, wrote, ...parents] = (fields[0] as string).trim().split(' ') as [string, string, string, ...string[]]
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
      commits.push({ sha, at: Number(ct) * 1000, files, parents, modes, moved: ct !== wrote })
    }

    // Committed after the conversations were read, by somebody still at it: they do not have what is in it yet.
    if (req.merged === undefined && req.read !== undefined) { const i = commits.findIndex((c) => c.at > (req.read as number)); if (i !== -1) commits.splice(i) }

    // Landed without a merge, other people's commits may lie between, and none of them says what the lane held: only the last one is known to be ours.
    if (end.squashed) commits.splice(0, commits.length - 1)
    // Put on top of the other branch as that moved on. What is there up to where the last change was counted from is not ours, and of
    // our own commits, written again together, only the last says what the folder held then.
    let onto: string | undefined = end.squashed ? commits[0]?.parents[0] : undefined, theirs = false
    const under = req.from === undefined || req.from === base ? -1 : commits.findIndex((c) => c.sha === req.from)
    if (!end.squashed && under !== -1) {
      // Nothing of ours may be left on top, when the other branch has all of it already: then where that stood is all there is to say.
      theirs = under === commits.length - 1
      commits.splice(0, theirs ? under : under + 1)
      let last = 0
      while (commits[last]?.moved === true && commits[last + 1]?.moved === true) last++
      commits.splice(0, last)
      onto = req.from
    }

    // The files of THIS change. What a merge brought in is somebody else's, unless the work has that file too.
    const ours = new Set<string>()
    for (const c of commits) if (c.parents.length < 2 && !theirs) for (const p of Object.keys(c.files)) ours.add(p)
    const merges = new Set(commits.filter((c) => c.parents.length > 1 && !theirs).map((c) => c.sha))
    if (merges.size > 0) {
      const both = await deps.run(['-C', root, 'diff-tree', '--stdin', '-c', '-r', '-z', '--name-only'], { input: `${[...merges].join('\n')}\n` })
      if (!both.ok) return gone('Git could not read a merge it was made with.')
      // Each merge is named before its files.
      for (const p of both.stdout.split('\0')) if (p !== '' && !merges.has(p)) ours.add(p)
    }
    const folders = foldersOf(req.lane, req.edited, ours)
    for (const p of req.edited) { const rel = underFolder(p, folders); if (rel !== null) ours.add(rel) }
    const loose = req.merged === undefined && req.lane !== undefined ? await looseIn(req.lane, req.read ?? Date.now(), req.edited) : null
    if (loose === null && req.merged === undefined && req.lane !== undefined) return gone('Git could not read the folder as it is now.')
    for (const p of loose?.files.keys() ?? []) ours.add(p)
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
    if (began === null) return gone('Git could not read the commit it began from.')
    const out: ReplayCommit[] = []
    const others = [...new Set(commits.flatMap((c) => (onto !== undefined && c === commits[0] ? onto : c.parents[1]) ?? []))], had = new Map<string, Awaited<ReturnType<typeof at>>>()
    for (let i = 0; i < others.length; i += WIDE) await Promise.all(others.slice(i, i + WIDE).map(async (sha) => { had.set(sha, await at(sha)) }))
    for (const c of commits) {
      // On top of the other branch all of it is new, and not only what this commit wrote.
      const whole = onto !== undefined && c === commits[0]
      const files: Record<string, string | null> = whole ? await at(c.sha) ?? {} : {}
      for (const [p, blob] of Object.entries(c.files)) {
        if (!ours.has(p)) continue
        files[p] = blob
        if (blob !== null) wanted.set(blob, c.modes.get(blob) ?? '100644')
      }
      const other = whole ? onto : c.parents[1]
      const brought = other === undefined ? undefined : had.get(other) ?? null
      if (brought === null) return gone('Git could not read a commit that was brought in.')
      // Where the other branch stood says nothing of work that has not been committed: that was carried over it, and never went away.
      const open = theirs && loose !== null ? [...loose.files.keys()] : []
      out.push({ sha: c.sha, at: c.at, files, ...(brought === undefined ? {} : { base: brought }), ...(open.length === 0 ? {} : { later: open }) })
    }
    const kept = new Set([began, ...out.map((c) => c.files)].flatMap((f) => Object.keys(f).filter((p) => f[p] !== null)))
    const apart = await apartOf(root, paths.filter((p) => !kept.has(p) && !(loose?.files.has(p) ?? false)))
    const blobs = await blobsOf(root, wanted)
    if (blobs === null) return gone('Git could not read the files.')
    if (loose !== null) {
      const files: Record<string, string | null> = {}
      for (const [p, is] of loose.files) { files[p] = is === null ? null : `now:${p}`; if (is !== null) blobs[`now:${p}`] = is }
      out.push({ sha: 'now', at: Math.floor(loose.at / 1000) * 1000, now: true, files, ...(loose.later.length === 0 ? {} : { later: loose.later }), ...(loose.more === 0 ? {} : { more: loose.more }) })
    }
    const read: ReplayGit = { base, tip: end.tip, squashed: end.squashed, folders, files: began, apart, commits: out, blobs }
    return { kind: 'read', ...read }
  }
}

/** Text only when nothing is lost by reading it as text. */
function textOf(raw: string): ReplayBlob {
  const bytes = Buffer.from(raw, 'latin1')
  const text = bytes.toString('utf8')
  return Buffer.from(text, 'utf8').equals(bytes) ? { text } : { not: 'binary' }
}
