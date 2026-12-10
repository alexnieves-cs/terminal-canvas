import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import {
  allocatePorts, detectSetup, parseRepoSetup, parseRepoSetupFile, setupEnv,
  REPO_PACK_FILE, REPO_SETUP_FILE, REPO_SETUP_MAX_BYTES,
  type PrepareResult, type PrepareStep, type RepoSetup
} from '../shared/repo-setup'
import { createOutputCapture, mintCheckRunId, checkOutputDisplay, type CheckOutputRecord } from '../shared/check-output'

/**
 * M312. The repository setup's store and its one runner.
 *
 * One JSON file per repository under `userData/repo-setup/<slug>.json`, the
 * memory store's keying (a hash of the MAIN tree's root, so every lane of a
 * repository reads the same record), written temp-and-rename because a record
 * is read whole.
 *
 * `prepare` runs ONLY a saved record, never a detected draft — an install runs
 * the repository's own scripts, and the first run of those is a person's
 * decision (repo-setup.ts's header). Each step is `/bin/sh -c` in the lane with
 * the login env plus the lane's ports, captured whole into the check-output
 * store (source `setup`), so a failure opens its own output the way a failed
 * check does rather than a second reader existing for it.
 */
export type SetupRead =
  | { kind: 'saved'; setup: RepoSetup; pack?: string | null }
  /** `problem`: why the repository's own setup file was not offered (M854), when it has one. */
  | { kind: 'draft'; setup: RepoSetup; problem?: string; pack?: string | null }
  /** M854. The repository's `.terminal-canvas/setup.json`, shown and never run until a person saves it. */
  | { kind: 'offered'; setup: RepoSetup; file: string; pack: string | null }
  | { kind: 'not-a-repo' }

export interface RepoSetupStoreDeps {
  dir: string
  /** The main tree of `cwd`, or null when `cwd` is in no repository. */
  mainRootOf: (cwd: string) => Promise<string | null>
  /** Every lane path of a repository, oldest first — a lane's index is its port slot. */
  lanesOf: (root: string) => string[]
  loginEnv: () => Record<string, string>
  outputs?: { put: (r: CheckOutputRecord) => void }
  now?: () => number
  /** Overridable so the verifier does not wait fifteen minutes. */
  stepTimeoutMs?: number
  /** Overridable so the verifier does not bind real sockets. */
  isPortFree?: (port: number) => Promise<boolean>
  /** M321. Whether a tool is on the login PATH — the preflight's probe. Absent answers nothing (every tool unprobed). */
  which?: (bin: string) => boolean
  /** M807. How many files the repository tracks — the preflight's size probe. Absent answers null. */
  trackedFiles?: (root: string) => Promise<number | null>
}

/** M321. What a start would meet, probed before a worker exists: tools on the login PATH, and the next lane's ports. */
export interface SetupPreflight {
  tools: Record<string, boolean>
  /** Null when there is no saved setup (nothing is allocated) or the path is in no repository. */
  ports: Record<string, number | null> | null
  /** M807. Files the repository tracks; null when unknown or the path is in no repository. */
  files: number | null
}

export interface RepoSetupStore {
  read(cwd: string): Promise<SetupRead>
  save(raw: unknown): Promise<{ ok: true; setup: RepoSetup } | { ok: false; reason: string }>
  prepare(req: { lane: string }): Promise<PrepareResult>
  /** M321. Probe, run nothing: see SetupPreflight. */
  preflight(req: { root: string; tools: readonly string[] }): Promise<SetupPreflight>
}

const STEP_TIMEOUT_MS = 15 * 60_000

/**
 * M807. `git ls-files -z`, counted as it streams: it reads the index only (no
 * work-tree walk), so 100,000 files answer in well under a second, and the
 * NULs are counted rather than buffered so a huge index needs no maxBuffer.
 * Any failure, or ten seconds without an answer, is null: the count only
 * decides whether a sentence is shown, never whether a task may start.
 */
export function countTrackedFiles(root: string, timeoutMs = 10_000): Promise<number | null> {
  return new Promise((resolve) => {
    let count = 0
    let done = false
    const finish = (v: number | null): void => { if (!done) { done = true; clearTimeout(timer); resolve(v) } }
    const child = spawn('git', ['-C', root, 'ls-files', '-z'], { stdio: ['ignore', 'pipe', 'ignore'] })
    const timer = setTimeout(() => { child.kill(); finish(null) }, timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => { for (const b of chunk) if (b === 0) count += 1 })
    child.on('error', () => finish(null))
    child.on('close', (code) => finish(code === 0 ? count : null))
  })
}

const slug = (root: string): string => createHash('sha256').update(root).digest('hex').slice(0, 16)

const portFree = (port: number): Promise<boolean> => new Promise((resolve) => {
  const server = createServer()
  server.once('error', () => resolve(false))
  server.once('listening', () => server.close(() => resolve(true)))
  server.listen(port, '127.0.0.1')
})

export function createRepoSetupStore(deps: RepoSetupStoreDeps): RepoSetupStore {
  const now = deps.now ?? Date.now
  const fileOf = (root: string): string => join(deps.dir, `${slug(root)}.json`)

  const readSaved = async (root: string): Promise<RepoSetup | null> => {
    try {
      const parsed = parseRepoSetup(JSON.parse(await fs.readFile(fileOf(root), 'utf8')))
      // A record whose root is not this one is another repository's hash collision — never trusted.
      return parsed !== null && parsed.root === root ? parsed : null
    } catch {
      return null
    }
  }

  // M854 (WF4). The repository's own file, READ ONLY TO SHOW IT. lstat, not
  // stat: a clone's symlink could point the sheet at any file on the machine,
  // so a link is refused by name. A regular file over the cap is refused
  // before it is read. Nothing here runs; `prepare` reads only `readSaved`.
  const regularFile = async (path: string, max: number): Promise<{ ok: true; size: number } | { ok: false; why: string } | null> => {
    try {
      const st = await fs.lstat(path)
      if (st.isSymbolicLink()) return { ok: false, why: 'is a symbolic link, which is not followed' }
      if (!st.isFile()) return { ok: false, why: 'is not a file' }
      if (st.size > max) return { ok: false, why: `is larger than ${Math.round(max / 1024)} KB` }
      return { ok: true, size: st.size }
    } catch {
      return null
    }
  }
  // The folder too: a clone's `.terminal-canvas` that is a link would make a
  // file from anywhere on the machine read as "the repository's".
  const dirIsReal = async (root: string): Promise<boolean | null> => {
    try { return !(await fs.lstat(join(root, dirname(REPO_SETUP_FILE)))).isSymbolicLink() } catch { return null }
  }
  const packOf = async (root: string): Promise<string | null> => {
    if ((await dirIsReal(root)) !== true) return null
    const path = join(root, REPO_PACK_FILE)
    // The pack door reads and caps the pack itself; here only whether one is there to offer.
    const st = await regularFile(path, 16 * 1024 * 1024)
    return st !== null && st.ok ? path : null
  }
  const readRepoFile = async (root: string): Promise<{ setup: RepoSetup } | { problem: string } | null> => {
    const real = await dirIsReal(root)
    if (real === null) return null
    if (!real) return { problem: `${dirname(REPO_SETUP_FILE)} is a symbolic link, which is not followed` }
    const path = join(root, REPO_SETUP_FILE)
    const st = await regularFile(path, REPO_SETUP_MAX_BYTES)
    if (st === null) return null
    if (!st.ok) return { problem: `${REPO_SETUP_FILE} ${st.why}` }
    let text: string
    try { text = await fs.readFile(path, 'utf8') } catch { return { problem: `${REPO_SETUP_FILE} could not be read` } }
    const setup = parseRepoSetupFile(text, root)
    return setup === null ? { problem: `${REPO_SETUP_FILE} is not a Terminal Canvas setup this version reads` } : { setup }
  }

  const detect = async (root: string): Promise<RepoSetup> => {
    let names: string[] = []
    try { names = await fs.readdir(root) } catch { /* an unlistable root detects nothing */ }
    let manifest: string | undefined
    if (names.includes('package.json')) {
      try { manifest = await fs.readFile(join(root, 'package.json'), 'utf8') } catch { /* no scripts */ }
    }
    return detectSetup(root, names, manifest)
  }

  const runStep = (command: string, cwd: string, env: Record<string, string>): Promise<PrepareStep> => new Promise((resolve) => {
    const startedAt = now()
    const capture = createOutputCapture()
    const runId = mintCheckRunId('setup', startedAt)
    const base = deps.loginEnv()
    const child = spawn('/bin/sh', ['-c', command], {
      cwd,
      env: { ...(Object.keys(base).length > 0 ? base : process.env as Record<string, string>), ...env, CI: '1' },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const timer = setTimeout(() => child.kill('SIGKILL'), deps.stepTimeoutMs ?? STEP_TIMEOUT_MS)
    const onData = (b: Buffer): void => capture.push(b.toString('utf8'))
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onData)
    let done = false
    const finish = (code: number | null, signal: string | null): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      const endedAt = now()
      const snap = capture.snapshot()
      const record: CheckOutputRecord = { v: 1, runId, panelId: 'setup', source: 'setup', command, cwd, startedAt, endedAt, exitCode: code, signal, ...snap }
      deps.outputs?.put(record)
      const tail = checkOutputDisplay(record).split('\n').filter((l) => l.trim() !== '').slice(-6).join('\n')
      resolve({ command, exitCode: signal !== null ? null : code, ms: endedAt - startedAt, tail, ...(deps.outputs === undefined ? {} : { outputId: runId }) })
    }
    // ENOENT for /bin/sh cannot happen on macOS; a cwd that vanished can.
    child.once('error', (e) => { capture.push(`${e.message}\n`); finish(127, null) })
    child.once('close', (code, signal) => finish(code, signal))
  })

  return {
    async read(cwd) {
      if (typeof cwd !== 'string' || !cwd.startsWith('/')) return { kind: 'not-a-repo' }
      const root = await deps.mainRootOf(cwd)
      if (root === null) return { kind: 'not-a-repo' }
      const saved = await readSaved(root)
      const pack = await packOf(root)
      // A person's saved record wins over the repository's file: they already decided.
      if (saved !== null) return { kind: 'saved', setup: saved, pack }
      const file = await readRepoFile(root)
      if (file !== null && 'setup' in file) return { kind: 'offered', setup: file.setup, file: REPO_SETUP_FILE, pack }
      return { kind: 'draft', setup: await detect(root), pack, ...(file === null ? {} : { problem: file.problem }) }
    },
    async save(raw) {
      const parsed = parseRepoSetup(raw)
      if (parsed === null) return { ok: false, reason: 'a setup names the repository it is for' }
      // The root is re-resolved, never trusted: a record saved under a lane's
      // path would be one no other lane of the repository ever reads.
      const root = await deps.mainRootOf(parsed.root)
      if (root === null) return { ok: false, reason: `${parsed.root} is not inside a git repository` }
      const setup: RepoSetup = { ...parsed, root, updatedAt: now() }
      await fs.mkdir(deps.dir, { recursive: true })
      const file = fileOf(root)
      await fs.writeFile(`${file}.tmp`, JSON.stringify(setup, null, 2), 'utf8')
      await fs.rename(`${file}.tmp`, file)
      return { ok: true, setup }
    },
    async preflight(req) {
      const tools: Record<string, boolean> = {}
      // A tool NAME, never a path or a command line: it is looked up, not run.
      for (const t of (Array.isArray(req?.tools) ? req.tools : []).slice(0, 40)) {
        if (typeof t !== 'string' || !/^[\w.+-]{1,60}$/.test(t) || deps.which === undefined) continue
        tools[t] = deps.which(t)
      }
      const root = typeof req?.root === 'string' && req.root.startsWith('/') ? await deps.mainRootOf(req.root) : null
      const setup = root === null ? null : await readSaved(root)
      // M807. Counted whatever the setup says: a big tree is slow to copy with or without one.
      const files = root === null || deps.trackedFiles === undefined ? null : await deps.trackedFiles(root).catch(() => null)
      if (root === null || setup === null) return { tools, ports: null, files }
      // The slot the NEXT lane would take — the one prepare() would allocate.
      const slot = 1 + deps.lanesOf(root).length
      const free = deps.isPortFree ?? portFree
      const taken = new Set<number>()
      for (let i = 0; i < setup.ports.span; i += 1) {
        const p = setup.ports.base + slot * setup.ports.span + i
        if (!(await free(p))) taken.add(p)
      }
      return { tools, ports: allocatePorts(setup, slot, taken), files }
    },
    async prepare(req) {
      const lane = req?.lane
      if (typeof lane !== 'string' || !lane.startsWith('/')) return { kind: 'unreadable', detail: 'a preparation names the lane it runs in' }
      const root = await deps.mainRootOf(lane)
      if (root === null) return { kind: 'unreadable', detail: `${lane} is not inside a git repository` }
      const setup = await readSaved(root)
      if (setup === null) return { kind: 'no-setup' }
      // Slot 0 is the main tree; a lane takes its place among the repository's lanes plus one.
      const at = deps.lanesOf(root).indexOf(lane)
      const slot = at === -1 ? 1 + deps.lanesOf(root).length : at + 1
      const taken = new Set<number>()
      const free = deps.isPortFree ?? portFree
      const span = Array.from({ length: setup.ports.span }, (_, i) => setup.ports.base + slot * setup.ports.span + i)
      for (const p of span) if (!(await free(p))) taken.add(p)
      const ports = allocatePorts(setup, slot, taken)
      const env = setupEnv(ports)
      const steps: PrepareStep[] = []
      for (const command of setup.install) {
        const step = await runStep(command, lane, env)
        steps.push(step)
        if (step.exitCode !== 0) return { kind: 'failed', steps, ports }
      }
      return { kind: 'prepared', steps, ports }
    }
  }
}
