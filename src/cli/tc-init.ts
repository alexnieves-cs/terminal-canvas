/**
 * M854 (WF4) — `tc init`: write this repository's setup into the repository,
 * as `.terminal-canvas/setup.json`, for the team to commit.
 *
 * It needs no running app: it reads the repository's own files (the same
 * `detectSetup` the setup sheet drafts from) and writes one file. It RUNS
 * NOTHING: no install, no script, no check. The person who reads the file in
 * the app and saves it is the one who lets its commands run, which is why the
 * file is offered there and never applied (repo-setup.ts, M854's header).
 *
 *   tc init           write it; refuse when the file is already there
 *   tc init --force   write it over the one that is there
 *
 * Exit 0 written, 1 refused (not in a repository, already there, a bad flag).
 * Paths come from the caller's PWD, never the process cwd, like `callerPath`.
 */
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import { detectSetup, repoSetupFileText, REPO_SETUP_FILE, isEmptySetup } from '../shared/repo-setup'
import type { CliIo } from './tc'

/** The nearest folder holding `.git` (a directory, or a worktree's file), walking up from `start`. */
async function repoRootOf(start: string): Promise<string | null> {
  let dir = start
  for (;;) {
    try {
      await fs.lstat(join(dir, '.git'))
      return dir
    } catch { /* keep walking */ }
    const up = dirname(dir)
    if (up === dir) return null
    dir = up
  }
}

export async function runInit(argv: readonly string[], env: Record<string, string | undefined>, io: CliIo): Promise<number> {
  const force = argv.includes('--force')
  const unknown = argv.filter((a) => a !== '--force')
  if (unknown.length > 0) {
    io.stderr(`tc init: unknown argument ${unknown[0]}\nusage: tc init [--force]\n`)
    return 1
  }
  const pwd = env['PWD']
  if (pwd === undefined || !pwd.startsWith('/')) {
    io.stderr('tc init: no absolute PWD to start from\n')
    return 1
  }
  const root = await repoRootOf(pwd)
  if (root === null) {
    io.stderr(`tc init: ${pwd} is not inside a git repository\n`)
    return 1
  }
  const file = join(root, REPO_SETUP_FILE)
  if (!force) {
    try {
      await fs.lstat(file)
      io.stderr(`tc init: ${REPO_SETUP_FILE} is already there; read it, or run tc init --force to write it again\n`)
      return 1
    } catch { /* not there: write it */ }
  }
  let names: string[] = []
  try { names = await fs.readdir(root) } catch { /* an unlistable root detects nothing */ }
  let manifest: string | undefined
  if (names.includes('package.json')) {
    try { manifest = await fs.readFile(join(root, 'package.json'), 'utf8') } catch { /* no scripts */ }
  }
  const setup = detectSetup(root, names, manifest)
  const text = repoSetupFileText(setup)
  // Never through a link a clone planted: a `.terminal-canvas` that is a link
  // could point at another app's folder, and --force would delete ITS
  // setup.json before writing ours there. The folder must be a real one
  // inside the root, and the file is created exclusively ('wx'), so a link
  // that appears between the remove and the write fails instead of being
  // followed. Any failure is a refusal (exit 1), never a stack trace.
  const folder = dirname(file)
  try {
    try {
      const st = await fs.lstat(folder)
      if (st.isSymbolicLink() || !st.isDirectory()) {
        io.stderr(`tc init: ${folder} is not a plain folder (a link, or a file), so nothing was written\n`)
        return 1
      }
    } catch {
      await fs.mkdir(folder)
    }
    const realRoot = await fs.realpath(root)
    const realFolder = await fs.realpath(folder)
    if (dirname(realFolder) !== realRoot) {
      io.stderr(`tc init: ${folder} resolves outside the repository, so nothing was written\n`)
      return 1
    }
    await fs.rm(file, { force: true })
    await fs.writeFile(file, text, { encoding: 'utf8', flag: 'wx' })
  } catch (e) {
    io.stderr(`tc init: could not write ${file} (${(e as NodeJS.ErrnoException).code ?? 'error'})\n`)
    return 1
  }
  io.stdout(`Wrote ${file}\n\n${text}\n`)
  if (isEmptySetup(setup)) io.stdout('Nothing was detected, so it is empty: add the install, services and checks by hand.\n')
  io.stdout('Edit it, then commit it. Nothing in it runs until a person opens this repository in Terminal Canvas, reads it and saves it.\n')
  return 0
}
