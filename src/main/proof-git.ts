import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { GitRunner } from './review-engine'

/**
 * M930. The git tree a proof file is about, and the one write that puts the
 * file in a repository. No electron: the app, `tc` and the Action share it.
 *
 * The tree is what `git add -A` and a commit WOULD record, so a proof made
 * before the commit still matches after it. It is built in a scratch index and
 * a scratch object folder: neither the person's index nor their repository is
 * touched, and a stat cache or an assume-unchanged flag in the real index
 * cannot hide an edit.
 *
 * `without` is the proof file itself. A file cannot contain the hash of a tree
 * that contains the file, so it is left out, and ONLY it: another file in
 * `.proof/` is content like any other. Ignored files are not covered.
 *
 * M1122. `files` also answers each path with its content's id: the tree object
 * itself goes with the scratch folder, so it cannot be compared afterwards.
 */
export type TreeRead = { kind: 'ok'; tree: string; files?: Map<string, string> } | { kind: 'failed'; why: string }

export async function contentTree(run: GitRunner, root: string, opts: { commit?: string; without?: string; files?: true } = {}): Promise<TreeRead> {
  const failed = (why: string): TreeRead => ({ kind: 'failed', why: why.split('\n').find((l) => l.trim() !== '')?.trim() ?? 'git gave no reason' })
  const real = await run(['-C', root, 'rev-parse', '--git-path', 'objects'])
  if (!real.ok) return failed(real.stderr)
  const scratch = await fs.mkdtemp(join(tmpdir(), 'tc-proof-'))
  try {
    await fs.mkdir(join(scratch, 'objects'))
    const store = resolve(root, real.stdout.replace(/\n$/, ''))
    const env = {
      GIT_INDEX_FILE: join(scratch, 'index'),
      GIT_OBJECT_DIRECTORY: join(scratch, 'objects'),
      // Quoted, so a ":" in the path does not split it in two.
      GIT_ALTERNATE_OBJECT_DIRECTORIES: `"${store.replace(/["\\]/g, '\\$&')}"`
    }
    // The checkout may be a stranger's: no hook, no monitor program from its config.
    const git = (...args: string[]): ReturnType<GitRunner> => run(['-C', root, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.untrackedCache=false', '-c', 'core.sparseCheckout=false', ...args], { env })
    const from = await git('rev-parse', '--verify', '-q', '--end-of-options', `${opts.commit ?? 'HEAD'}^{tree}`)
    if (!from.ok && opts.commit !== undefined) return failed(`${opts.commit} is not a commit here`)
    // A repository with no commit yet starts from nothing.
    const start = from.ok ? await git('read-tree', from.stdout.trim()) : await git('read-tree', '--empty')
    if (!start.ok) return failed(start.stderr)
    if (opts.commit === undefined) {
      const add = await git('add', '-A', '--', ':/')
      if (!add.ok) return failed(add.stderr)
    }
    if (opts.without !== undefined) {
      const rm = await git('update-index', '--force-remove', '--', opts.without)
      if (!rm.ok) return failed(rm.stderr)
    }
    const tree = await git('write-tree')
    if (!tree.ok) return failed(tree.stderr)
    if (opts.files !== true) return { kind: 'ok', tree: tree.stdout.trim() }
    const list = await git('ls-files', '-s', '-z')
    if (!list.ok) return failed(list.stderr)
    const files = new Map<string, string>()
    for (const row of list.stdout.split('\0')) { const tab = row.indexOf('\t'); if (tab > 0) files.set(row.slice(tab + 1), row.slice(0, tab)) }
    return { kind: 'ok', tree: tree.stdout.trim(), files }
  } finally {
    await fs.rm(scratch, { recursive: true, force: true })
  }
}

/** `path` as git names it under `root`, or undefined when it is outside. Links in the folder are resolved, the file's own name is not. */
export async function insideRepo(root: string, path: string): Promise<string | undefined> {
  try {
    const rel = relative(await fs.realpath(root), join(await fs.realpath(dirname(path)), path.slice(dirname(path).length).replace(/^[/\\]+/, '')))
    return rel === '' || rel.startsWith('..') || isAbsolute(rel) ? undefined : rel.split(sep).join('/')
  } catch {
    return undefined
  }
}

/**
 * Write `rel` under `root`, never through a link a clone planted (M854's rule):
 * the folder must be a real one directly inside the repository, and the file is
 * created exclusively, so a link that appears meanwhile fails the write.
 */
export async function writeProofFile(root: string, rel: string, text: string): Promise<{ ok: true } | { ok: false; why: string }> {
  const file = join(root, rel)
  const folder = dirname(file)
  try {
    const st = await fs.lstat(folder).catch(() => null)
    if (st === null) await fs.mkdir(folder)
    else if (st.isSymbolicLink() || !st.isDirectory()) return { ok: false, why: `${folder} is not a plain folder (a link, or a file)` }
    if (dirname(await fs.realpath(folder)) !== await fs.realpath(root)) return { ok: false, why: `${folder} is outside the repository` }
    await fs.rm(file, { force: true })
    await fs.writeFile(file, text, { encoding: 'utf8', flag: 'wx' })
    return { ok: true }
  } catch (e) {
    return { ok: false, why: `${file} could not be written (${(e as NodeJS.ErrnoException).code ?? 'error'})` }
  }
}
