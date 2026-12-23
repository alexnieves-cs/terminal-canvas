import { promises as fs } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import type { FolderChange } from '@shared/agent-session'
import { contentTree } from './proof-git'
import type { GitRunner } from './review-engine'

/**
 * M1122. WHAT CHANGED IN A FOLDER between two moments, whoever changed it. A
 * repository is read as git would record it, and nothing of the person's is
 * touched to do so. A file git ignores (`.env`) is what people edit by hand, so
 * those are read by size and time, but not the ones inside a folder it ignores.
 * Any other folder is read by size and time too, up to a limit: past that the
 * answer is null, which means "not known" and must never be told as "nothing".
 */
export interface FolderMark { root: string; /** Where in `root` the agent works: names are said from there. */ inside: string; git: boolean; files: Map<string, string>; /** Folders git ignores, each with its last slash: nothing in them was read. */ unread: string[] }

const MOST_FILES = 20_000
const SKIP = new Set(['.git', 'node_modules', '.DS_Store'])
const line = (s: string): string => s.replace(/\r?\n$/, '')
const stamp = async (path: string): Promise<string | null> => fs.lstat(path).then((s) => `${s.size} ${s.mtimeMs}`, () => null)

/** `100644 <hash>`, as git has it, and not `<size> <time>`. */
const byGit = (is: string): boolean => /^\d{6} [0-9a-f]{40,}/.test(is)

export async function markFolder(run: GitRunner, cwd: string): Promise<FolderMark | null> {
  try {
    const top = await run(['-C', cwd, 'rev-parse', '--show-toplevel'])
    // A folder its repository ignores is, to git, never different.
    if (!top.ok || (await run(['-C', cwd, 'check-ignore', '-q', '.'])).ok) return await walk(cwd)
    const root = line(top.stdout)
    const prefix = await run(['-C', cwd, 'rev-parse', '--show-prefix'])
    const unread: string[] = []
    const files = await readGit(run, root, unread)
    return files === null || !prefix.ok ? null : { root, inside: line(prefix.stdout), git: true, files, unread }
  } catch {
    return null
  }
}

async function readGit(run: GitRunner, root: string, unread: string[], at = ''): Promise<Map<string, string> | null> {
  const read = await contentTree(run, root, { files: true })
  if (read.kind !== 'ok' || read.files === undefined) return null
  const files = read.files
  const ignored = await run(['-C', root, 'ls-files', '-o', '-i', '--exclude-standard', '--directory', '-z'])
  if (!ignored.ok) return null
  for (const path of ignored.stdout.split('\0')) {
    if (path.endsWith('/')) unread.push(at + path)
    if (path === '' || path.endsWith('/') || SKIP.has(posix.basename(path))) continue
    const s = await stamp(join(root, path))
    if (s !== null) files.set(path, s)
    if (files.size > MOST_FILES * 10) return null
  }
  // For git a submodule is one commit: what is not committed in it would not show.
  const home = async (dir: string): Promise<string> => {
    const r = await run(['-C', dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'])
    return r.ok ? line(r.stdout) : dir
  }
  for (const [path, id] of [...files]) {
    if (!id.startsWith('160000 ')) continue
    const own = await run(['-C', join(root, path), 'rev-parse', '--show-prefix'])
    // Not checked out: the folder is empty and belongs to the repository around it.
    if (!own.ok || line(own.stdout) !== '') continue
    files.delete(path)
    // Another working copy of this same repository, kept inside it: that is somebody else's work.
    if (await home(join(root, path)) === await home(root)) continue
    const inner = await readGit(run, join(root, path), unread, `${at}${path}/`)
    if (inner === null) return null
    for (const [name, is] of inner) files.set(`${path}/${name}`, is)
  }
  return files
}

async function walk(root: string): Promise<FolderMark | null> {
  const files = new Map<string, string>()
  const folders = [root]
  for (let folder = folders.pop(); folder !== undefined; folder = folders.pop()) {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (SKIP.has(entry.name)) continue
      const path = join(folder, entry.name)
      if (entry.isDirectory()) { folders.push(path); continue }
      const s = await stamp(path)
      if (s !== null) files.set(relative(root, path).split(sep).join('/'), s)
      if (files.size + folders.length > MOST_FILES) return null
    }
  }
  return { root, inside: '', git: false, files, unread: [] }
}

export async function changedSince(run: GitRunner, before: FolderMark): Promise<FolderChange[] | null> {
  // Made a repository, or no longer one: the two readings cannot be compared.
  const after = await markFolder(run, before.root)
  if (after === null || after.git !== before.git) return null
  const out: FolderChange[] = []
  const said = (path: string): string => posix.relative(before.inside, path)
  for (const [path, was] of before.files) {
    const is = after.files.get(path)
    if (is === was) continue
    if (is === undefined) {
      // Not in the reading is not the same as gone: git may only have started to ignore it.
      if (await stamp(join(after.root, path)) === null) out.push({ path: said(path), what: 'deleted' })
    } else if (byGit(was) === byGit(is)) out.push({ path: said(path), what: 'changed' })
    // Read one way then and the other way now, because an ignore rule moved. The rule is named; whether this changed is not known.
  }
  // And one that was there all along, unread, is not new.
  const wasThere = (path: string): boolean => before.unread.some((folder) => path.startsWith(folder))
  for (const path of after.files.keys()) if (!before.files.has(path) && !wasThere(path)) out.push({ path: said(path), what: 'added' })
  return out.sort((a, b) => (a.path < b.path ? -1 : 1))
}
