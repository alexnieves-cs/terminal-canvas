/**
 * M931. The GitHub Action behind `.github/actions/verify-proof`: run the base
 * branch's checks on a pull request again, compare them with the proof file
 * that came along, and say which results were reran and which only witnessed.
 *
 * The pull request is hostile until shown otherwise, and this is where that is
 * enforced (docs/proof.md has the threat list in words):
 * - the commands come from the BASE commit's `.github/proof-checks.json`, read
 *   out of git, never from the checkout or the proof file;
 * - everything of the pull request's is read as a git blob, so a symlink in
 *   `.proof/` is a mode to refuse and not a path to follow;
 * - it refuses `pull_request_target` and `workflow_run`, where the same code
 *   would run beside the repository's secrets;
 * - a command gets a short list of environment variables, its process group is
 *   killed when it ends, and the files the runner reads back (summary, outputs,
 *   env, path) are overwritten afterwards, whatever a check left in them.
 *
 * What it cannot stop: a check runs the pull request's code, so code written
 * to make its own check pass can. That is a change a reviewer can see.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, promises as fs, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { contentTree } from '../main/proof-git'
import { outward } from '../shared/outward'
import { parseProof, plain, proofOf, proofText, PROOF_DIR, PROOF_MAX_BYTES } from '../shared/proof'
import { CHECKS_FILE, decide, jsonAt, parseTrusted, summaryOf, type Rerun, type Submitted } from './proof-policy'
import { cliGit } from './tc-verify'

const FILES_MAX = 10
const DEFAULT_SETUP_MINUTES = 30
const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
const KEEP = /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_[A-Z]+|TERM|TMPDIR|TZ)$/

type Env = Record<string, string | undefined>

/** A log can be public, so it takes the outward gate too. `##[` is the runner's older command form, read anywhere in a line. */
const say = (s: string): void => { process.stdout.write(`${outward(s, 'the proof log').text.replace(/##\[/g, '# #[')}\n`) }

/** Run one trusted command. Its output is shown with the runner's `::commands::` switched off. */
function runCommand(command: string, cwd: string, env: Env, minutes: number): Promise<{ exitCode: number | null; why?: string }> {
  const token = randomBytes(16).toString('hex')
  process.stdout.write(`::group::${plain(command, 120)}\n::stop-commands::${token}\n`)
  return new Promise((done) => {
    const clean: NodeJS.ProcessEnv = { CI: 'true' }
    for (const [k, v] of Object.entries(env)) if (KEEP.test(k)) clean[k] = v
    const child = spawn('/bin/sh', ['-c', command], { cwd, env: clean, stdio: ['ignore', 'inherit', 'inherit'], detached: true })
    const killGroup = (): void => { try { process.kill(-child.pid!, 'SIGKILL') } catch { /* already gone */ } }
    let late = false
    const timer = setTimeout(() => { late = true; killGroup() }, minutes * 60_000)
    const end = (r: { exitCode: number | null; why?: string }): void => {
      clearTimeout(timer)
      if (child.pid !== undefined) killGroup()
      process.stdout.write(`\n::${token}::\n::endgroup::\n`)
      done(r)
    }
    child.on('error', (e) => end({ exitCode: null, why: e.message }))
    child.on('exit', (code, signal) => end(late ? { exitCode: null, why: `it was stopped after ${minutes} minutes` } : code === null ? { exitCode: null, why: `it was ended by ${signal ?? 'a signal'}` } : { exitCode: code }))
  })
}

class Refused extends Error {}

async function check(env: Env): Promise<{ pass: boolean; summary: string; proof?: string }> {
  const event = env['GITHUB_EVENT_NAME'] ?? ''
  if (event !== 'pull_request') {
    throw new Refused(event === 'pull_request_target' || event === 'workflow_run'
      ? `this runs a pull request's code, and ${event} runs beside this repository's secrets. Use the pull_request event`
      : 'this only answers for the pull_request event')
  }
  let payload: { pull_request?: { title?: unknown; base?: { sha?: unknown }; head?: { sha?: unknown } } }
  try { payload = JSON.parse(readFileSync(env['GITHUB_EVENT_PATH'] ?? '', 'utf8')) } catch { throw new Refused('the event could not be read') }
  const base = payload.pull_request?.base?.sha, head = payload.pull_request?.head?.sha
  if (typeof base !== 'string' || !SHA.test(base) || typeof head !== 'string' || !SHA.test(head)) throw new Refused('the event names no base and head commit')

  const root = resolve(env['GITHUB_WORKSPACE'] ?? process.cwd(), env['PROOF_PATH'] || '.')
  const git = cliGit(env)
  const at = (...args: string[]): ReturnType<typeof git> => git(['-C', root, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args])
  if ((await at('rev-parse', 'HEAD')).stdout.trim() !== head) throw new Refused('the checkout is not the pull request\'s own commit. Give actions/checkout  ref: ${{ github.event.pull_request.head.sha }}')
  if ((await at('config', '--name-only', '--get-regexp', '^http\\..*\\.extraheader$')).stdout.trim() !== '') throw new Refused('the checkout left a token where the pull request\'s code can read it. Give actions/checkout  persist-credentials: false')
  if (!(await at('cat-file', '-e', `${base}^{commit}`)).ok && !(await at('fetch', '-q', '--no-tags', '--depth=1', 'origin', base)).ok) throw new Refused('the base commit is not here and could not be fetched. Give actions/checkout  fetch-depth: 0')

  /** A regular file's text at a commit; undefined when there is none, or it is a link. */
  const entry = async (rev: string, path: string): Promise<string | undefined> => {
    const r = await at('--literal-pathspecs', 'ls-tree', '-z', rev, '--', path)
    return r.ok && r.stdout !== '' ? r.stdout.split('\t')[0] : undefined
  }
  const blob = async (rev: string, path: string): Promise<string | undefined> => {
    const e = await entry(rev, path)
    if (e === undefined || !/^100(644|755) blob /.test(e)) return undefined
    const r = await at('cat-file', 'blob', e.split(' ')[2]!)
    return r.ok ? r.stdout : undefined
  }

  const listText = await blob(base, CHECKS_FILE)
  if (listText === undefined) throw new Refused(`the base branch has no ${CHECKS_FILE}, so there is no trusted list of checks to run. A list added by this pull request counts once it is merged`)
  const trusted = parseTrusted(listText)
  if (trusted.kind === 'bad') throw new Refused(`the base branch's ${CHECKS_FILE} cannot be used: ${trusted.why}`)
  const { setup, checks, definedBy } = trusted.list

  const altered: string[] = []
  for (const d of definedBy) {
    const cut = d.indexOf('#')
    const path = cut === -1 ? d : d.slice(0, cut)
    const [was, is] = [await entry(base, path), await entry(head, path)]
    if (was === is) continue
    if (cut === -1 || jsonAt(await blob(base, path), d.slice(cut + 1)) !== jsonAt(await blob(head, path), d.slice(cut + 1))) altered.push(d)
  }

  // Read before anything of the pull request's runs, while the repository is still what was checked out.
  const headTree = (await at('rev-parse', `${head}^{tree}`)).stdout.trim()
  const diff = await at('diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', '--diff-filter=AMT', base, head, '--', PROOF_DIR)
  if (!diff.ok) throw new Refused('git could not compare the pull request with its base')
  const paths = diff.stdout.split('\0').filter((p) => /^\.proof\/[^/]+\.json$/.test(p))
  const files: Submitted[] = []
  for (const path of paths.slice(0, FILES_MAX)) {
    const e = await entry(head, path)
    const size = e === undefined ? NaN : Number((await at('cat-file', '-s', e.split(' ')[2]!)).stdout)
    const text = size <= PROOF_MAX_BYTES ? await blob(head, path) : undefined
    if (text === undefined) { files.push({ path, bad: size > PROOF_MAX_BYTES ? 'it is larger than 256 KB' : 'it is a link, or not a plain file' }); continue }
    const read = parseProof(text)
    if (read.kind === 'bad') { files.push({ path, bad: read.why }); continue }
    const tree = await contentTree(git, root, { commit: head, without: path })
    files.push(tree.kind === 'ok' ? { path, proof: read.proof, tree: tree.tree } : { path, bad: tree.why })
  }
  if (paths.length > FILES_MAX) files.push({ path: PROOF_DIR, bad: `the change carries ${paths.length} proof files, and at most ${FILES_MAX} are read` })

  const reruns: Rerun[] = []
  let stopped: string | undefined
  for (const s of setup) {
    if (stopped !== undefined) break
    say(`Setup: ${plain(s, 200)}`)
    const r = await runCommand(s, root, env, DEFAULT_SETUP_MINUTES)
    if (r.exitCode !== 0) stopped = `setup did not finish (${plain(s, 100)}: ${r.why ?? `exit ${r.exitCode}`})`
  }
  for (const c of checks) {
    if (stopped === undefined) {
      // A step that rewrites tracked files would have the next check vouch for content nobody proposed.
      const now = await contentTree(git, root)
      if (now.kind === 'failed' || now.tree !== headTree) stopped = 'an earlier step changed the files, so this would not be a check of the change'
    }
    if (stopped !== undefined) { reruns.push({ run: c.run, exitCode: null, why: stopped, at: Date.now() }); continue }
    say(`Check: ${plain(c.run, 200)}`)
    reruns.push({ run: c.run, ...(await runCommand(c.run, root, env, c.minutes)), at: Date.now() })
  }

  const d = decide({ reruns, altered, files, requireProof: env['PROOF_REQUIRE'] === 'true', listChanged: (await entry(base, CHECKS_FILE)) !== (await entry(head, CHECKS_FILE)) })
  for (const r of d.reran) say(`${r.ran ? 'Reran' : 'Not rerun'}: ${plain(r.command, 200)}: ${r.result}; ${r.claim}`)
  for (const w of d.witnessed) say(`Only witnessed: ${plain(w.command, 200)}: ${w.says}`)
  for (const n of d.notes) say(`Note: ${n}`)
  for (const r of d.reasons) say(`Not proven: ${r}`)

  const proof = proofOf({
    v: 1, itemId: 'verify-proof', title: plain(typeof payload.pull_request?.title === 'string' ? payload.pull_request.title : 'A change'),
    asked: { criteria: [] }, changed: null, agents: [],
    checks: reruns.map((r) => ({ command: r.run, outcome: r.exitCode === 0 ? 'passed' : r.exitCode === null ? 'unknown' : 'failed', how: 'reran', at: r.at, exitCode: r.exitCode, onThisChange: true })),
    proven: [], unproven: [...d.reasons, ...d.witnessed.map((w) => `only witnessed: ${plain(w.command, 200)}`), 'not reviewed by a person'],
    verdict: d.pass ? 'ready' : reruns.some((r) => r.exitCode !== 0 && r.exitCode !== null) ? 'failed' : 'unproven'
  }, { tree: headTree, at: Date.now(), by: 'verify-proof Action' })
  return { pass: d.pass, summary: summaryOf(d, { head, tree: headTree }), proof: proofText(proof) }
}

export async function runAction(env: Env): Promise<number> {
  let result: { pass: boolean; summary: string; proof?: string }
  try {
    result = await check(env)
  } catch (e) {
    const why = e instanceof Refused ? e.message : `it broke before it had an answer (${plain(String(e))})`
    say(`Not proven: ${why}`)
    result = { pass: false, summary: `### Not proven\n\n${why}.\n` }
  }
  // Overwritten, never appended to: a check could have found these files and written its own answer.
  const put = (name: string, text: string): void => { const f = env[name]; if (f !== undefined && f !== '' && existsSync(f)) writeFileSync(f, text) }
  let file = ''
  if (result.proof !== undefined && env['RUNNER_TEMP']) {
    const dir = await fs.mkdtemp(join(env['RUNNER_TEMP'], 'proof-'))
    file = join(dir, 'reran.json')
    writeFileSync(file, result.proof)
  }
  put('GITHUB_STEP_SUMMARY', result.summary)
  put('GITHUB_OUTPUT', `result=${result.pass ? 'pass' : 'fail'}\nfile=${file}\n`)
  put('GITHUB_ENV', '')
  put('GITHUB_PATH', '')
  say(result.pass ? 'Proven here: every check on the base branch\'s list was run again on this exact change, and passed.' : 'This change did not earn a pass.')
  return result.pass ? 0 : 1
}

void runAction(process.env).then((code) => { process.exit(code) })
