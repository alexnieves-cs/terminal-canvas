/**
 * M930 — `tc verify` and `tc proof`: read a proof file, and make one, with no
 * app running (a CI machine, a reviewer's laptop).
 *
 *   tc verify <file> [--commit <rev>] [--json]
 *   tc proof [--title <text>] [--out .proof/<name>.json] -- <command>
 *
 * `tc verify` RUNS NOTHING. The commands in the file are a stranger's text, so
 * it compares the file's git tree with the one here and says what the file
 * claims; docs/proof.md says who reruns them (the GitHub Action, from a list
 * the base branch keeps). Its exit codes, one per answer a script may want:
 *
 *   0 holds · 1 a check failed · 2 no answer (not a proof, no repository, bad
 *   arguments) · 3 stale · 4 nothing failed, but something is unproven
 *
 * `tc proof` runs ONE command the caller typed, reads its exit code, and
 * writes that down. It exits as the command did, so it can stand in its place.
 */
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { constants } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { createGitRunner } from '../main/git-runner'
import { contentTree, insideRepo, writeProofFile } from '../main/proof-git'
import type { GitRunner } from '../main/review-engine'
import { judgeProof, parseProof, plain, proofOf, proofPath, proofText, PROOF_DIR, PROOF_MAX_BYTES, type Proof, type ProofJudgement } from '../shared/proof'
import type { Receipt } from '../shared/receipt'
import type { CliIo } from './tc'

type Env = Record<string, string | undefined>

/** git as the caller's shell finds it, but about the folder asked for: a hook's GIT_DIR must not redirect it. */
export function cliGit(env: Env): GitRunner {
  const clean = Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined && !/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|PREFIX|NAMESPACE)$/.test(e[0])))
  return createGitRunner({ gitPath: () => 'git', env: () => clean, timeoutMs: () => 120_000 })
}

async function rootOf(git: GitRunner, cwd: string): Promise<string | null> {
  const top = await git(['-C', cwd, 'rev-parse', '--show-toplevel'])
  return top.ok ? top.stdout.replace(/\n$/, '') : null
}

const section = (title: string, lines: readonly string[]): string => (lines.length === 0 ? '' : `\n${title}\n${lines.map((l) => `  - ${l}`).join('\n')}\n`)

const HEADLINE: Record<ProofJudgement['verdict'], string> = {
  holds: 'HOLDS: this file is about exactly these files, every check it records passed, and it lists nothing as missing.',
  failed: 'FAILED: this file is about exactly these files, and it records a check that failed.',
  stale: 'STALE: this file is about other content. Whatever passed then says nothing about what is here now.',
  unproven: 'UNPROVEN: this file is about exactly these files and no check failed, but something is missing.'
}

export const NOT_A_SIGNATURE = 'This is a record, not a signature. Nothing was run again, and whoever wrote the file could have written anything.'

/** The whole answer in words. Pure, so every sentence is checked without a terminal. */
export function verifyWords(proof: Proof, j: ProofJudgement, here: { tree: string; what: string; hint?: string }): string {
  const p = proof.predicate
  const says = proof.subject[0].digest.gitTree
  return `${plain(p.title) || 'Untitled change'}\n${HEADLINE[j.verdict]}\n` +
    section('Holds', j.holds) + section('Failed', j.failed) + section('Stale', j.stale) + section('Unproven', j.unproven) +
    `\nThe file is about tree ${says.slice(0, 12)}; ${here.what} ${says === here.tree ? 'the same' : `tree ${here.tree.slice(0, 12)}`}.${here.hint === undefined ? '' : ` ${here.hint}`}` +
    `\nWritten by ${plain(p.writtenBy, 80)}, ${plain(p.writtenAt, 40)}.${p.redacted === 0 ? '' : ` ${p.redacted} secret${p.redacted === 1 ? ' was' : 's were'} taken out of its text.`}` +
    `\n${NOT_A_SIGNATURE}\n`
}

export const VERIFY_EXIT: Record<ProofJudgement['verdict'], number> = { holds: 0, failed: 1, stale: 3, unproven: 4 }

const VERIFY_USAGE = 'usage: tc verify <file> [--commit <rev>] [--json]\n'

export async function runVerify(argv: readonly string[], env: Env, io: CliIo): Promise<number> {
  const stop = (why: string): number => { io.stderr(`tc verify: ${why}\n`); return 2 }
  let file: string | undefined
  let commit: string | undefined
  let json = false
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]!
    if (a === '--json') json = true
    else if (a === '--commit' && argv[i + 1] !== undefined) commit = argv[++i]
    else if (a.startsWith('--') || file !== undefined) return stop(`unexpected argument ${a}\n${VERIFY_USAGE}`)
    else file = a
  }
  if (file === undefined) return stop(`it needs a proof file\n${VERIFY_USAGE}`)
  const cwd = env['PWD'] ?? process.cwd()
  const path = isAbsolute(file) ? file : join(cwd, file)
  let text: string
  try {
    const st = await fs.stat(path)
    if (!st.isFile()) return stop(`${file} is not a file`)
    if (st.size > PROOF_MAX_BYTES) return stop(`${file} is not a proof file: it is larger than 256 KB`)
    text = await fs.readFile(path, 'utf8')
  } catch (e) {
    return stop(`${file} could not be read (${(e as NodeJS.ErrnoException).code ?? 'error'})`)
  }
  const read = parseProof(text)
  if (read.kind === 'bad') return stop(`${file} is not a proof file this can read: ${read.why}`)
  const git = cliGit(env)
  const root = await rootOf(git, cwd)
  if (root === null) return stop('this is not inside a git repository, so there is nothing to compare the file with')
  const without = await insideRepo(root, path)
  const opts = without === undefined ? {} : { without }
  const now = await contentTree(git, root, { ...opts, ...(commit === undefined ? {} : { commit }) })
  if (now.kind === 'failed') return stop(`git could not say what is here: ${now.why}`)
  const j = judgeProof(read.proof, now.tree)
  // The common surprise: the commit is what was checked, and the folder has edits since.
  let hint: string | undefined
  if (j.verdict === 'stale' && commit === undefined) {
    const head = await contentTree(git, root, { ...opts, commit: 'HEAD' })
    if (head.kind === 'ok' && head.tree === read.proof.subject[0].digest.gitTree) hint = 'It matches your last commit, and your folder has changes since. Add --commit HEAD to ask about the commit.'
  }
  const what = commit === undefined ? 'your files are' : `${plain(commit, 60)} is`
  io.stdout(json
    ? `${JSON.stringify({ verdict: j.verdict, tree: now.tree, fileTree: read.proof.subject[0].digest.gitTree, holds: j.holds, failed: j.failed, stale: j.stale, unproven: j.unproven, reran: false }, null, 2)}\n`
    : verifyWords(read.proof, j, { tree: now.tree, what, ...(hint === undefined ? {} : { hint }) }))
  return VERIFY_EXIT[j.verdict]
}

const PROOF_USAGE = 'usage: tc proof [--title <text>] [--out .proof/<name>.json] -- <command>\n'

/** Run in the caller's own shell, with their own terminal: they typed it. */
function runShell(command: string, cwd: string, env: Env): Promise<number | null> {
  return new Promise((done) => {
    const child = spawn('/bin/sh', ['-c', command], { cwd, env: env as NodeJS.ProcessEnv, stdio: 'inherit' })
    child.on('error', () => done(null))
    child.on('exit', (code, signal) => done(code ?? (signal === null ? null : 128 + (constants.signals[signal] ?? 0))))
  })
}

export async function runProof(argv: readonly string[], env: Env, io: CliIo, run: typeof runShell = runShell): Promise<number> {
  const stop = (why: string): number => { io.stderr(`tc proof: ${why}\n`); return 2 }
  const cut = argv.indexOf('--')
  const flags = cut === -1 ? argv : argv.slice(0, cut)
  const words = cut === -1 ? [] : argv.slice(cut + 1)
  let title: string | undefined
  let out: string | undefined
  for (let i = 0; i < flags.length; i += 1) {
    const value = flags[i + 1]
    if (flags[i] === '--title' && value !== undefined) { title = value; i += 1 }
    else if (flags[i] === '--out' && value !== undefined) { out = value; i += 1 }
    else return stop(`unexpected argument ${flags[i]}\n${PROOF_USAGE}`)
  }
  // One word is a shell line as typed; several are argv, quoted back so a space inside one survives.
  const command = words.length === 1 ? words[0]! : words.map((w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, `'\\''`)}'`)).join(' ')
  if (command.trim() === '') return stop(`it needs a command after --\n${PROOF_USAGE}`)
  const cwd = env['PWD'] ?? process.cwd()
  const git = cliGit(env)
  const root = await rootOf(git, cwd)
  if (root === null) return stop('this is not inside a git repository')
  const branch = (await git(['-C', root, 'branch', '--show-current'])).stdout.trim()
  const rel = out ?? proofPath(title ?? branch)
  if (!/^\.proof\/[A-Za-z0-9][\w.-]*\.json$/.test(rel)) return stop(`a proof is written as ${PROOF_DIR}/<name>.json at the top of the repository`)

  const before = await contentTree(git, root, { without: rel })
  if (before.kind === 'failed') return stop(`git could not say what is here: ${before.why}`)
  const code = await run(command, cwd, env)
  const at = Date.now()
  const after = await contentTree(git, root, { without: rel })
  if (after.kind === 'failed') return stop(`git could not say what is here after the command: ${after.why}`)
  // A command that edits files (a formatter, a snapshot update) tested something that is gone.
  const still = before.tree === after.tree
  const unproven = ['not reviewed by a person', ...(still ? [] : ['the command changed files, so its result is about the version before it']), ...(code === null ? ['the command could not be started'] : [])]
  const receipt: Receipt = {
    v: 1, itemId: 'tc-proof', title: title ?? (branch || 'A change'),
    asked: { criteria: [] }, changed: null, agents: [], proven: [], unproven,
    checks: [{ command, outcome: code === 0 ? 'passed' : code === null ? 'unknown' : 'failed', how: 'witnessed', at, exitCode: code, onThisChange: still }],
    verdict: code === 0 ? (still ? 'ready' : 'unproven') : 'failed'
  }
  const wrote = await writeProofFile(root, rel, proofText(proofOf(receipt, { tree: after.tree, at, by: 'tc proof' })))
  if (!wrote.ok) return stop(wrote.why)
  io.stderr(`tc proof: wrote ${rel} (${code === null ? 'no result' : `exit ${code}`}, tree ${after.tree.slice(0, 12)}). Commit it with the change; any later edit makes it stale.\n`)
  return code ?? 2
}
