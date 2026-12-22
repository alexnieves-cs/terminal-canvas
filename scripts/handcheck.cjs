/* `npm run handcheck` (M136). Walks the owed checks in
   scripts/handcheck-steps.cjs: runs the automated arms against the REAL
   machine (a real `claude`, the real Trash, a real createSkill under a
   fenced temp HOME) and prints the human steps for the rest.

   NOT in `npm run verify`, for the same reason verify:packaged is not: it
   reaches outside the repository. Three line shapes, never two —
     AUTO PASS/FAIL <n> <title> — <evidence>
     SKIP <n> <title> — <what is missing>
     HAND <n> <title>  (followed by the numbered steps)
   — and the exit code is non-zero on an AUTO FAIL only. A HAND line is not
   a pass: it is a statement that a person has not done it yet.

   M723. `--group runner,cli` walks only those groups (the weekly workflow's
   call); `--write-page` rewrites docs/manual/owed-checks.md from the person
   group and exits. Every arm's line also lands in $GITHUB_STEP_SUMMARY when
   that is set, and recordings go under out/handcheck/. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync, realpathSync, appendFileSync } = require('node:fs')
const { execFile, execFileSync, spawn } = require('node:child_process')
const { homedir, tmpdir } = require('node:os')
const { randomUUID } = require('node:crypto')

const ROOT = join(__dirname, '..')
const OUT = join(ROOT, 'out', 'verify', 'handcheck-entry.cjs')
buildSync({
  entryPoints: [join(__dirname, 'handcheck-entry.cjs')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['node:fs', 'node:path', 'node:os', 'electron'],
  alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
})
const entry = require(OUT)
const { STEPS, renderPage } = require('./handcheck-steps.cjs')

const argv = process.argv.slice(2)
if (argv.includes('--write-page')) {
  const page = join(ROOT, 'docs', 'manual', 'owed-checks.md')
  mkdirSync(join(ROOT, 'docs', 'manual'), { recursive: true })
  writeFileSync(page, renderPage(STEPS))
  console.log(`wrote ${page}`)
  process.exit(0)
}
const groupArg = argv.find((a) => a.startsWith('--group'))
const groups = groupArg === undefined ? null : (groupArg.includes('=') ? groupArg.split('=')[1] : argv[argv.indexOf(groupArg) + 1] || '').split(',').filter(Boolean)
const OUT_DIR = join(ROOT, 'out', 'handcheck')
mkdirSync(OUT_DIR, { recursive: true })

const which = (name) => {
  try {
    const out = execFileSync(existsSync('/bin/zsh') ? '/bin/zsh' : '/bin/bash', ['-lc', `command -v ${name}`], { encoding: 'utf8', timeout: 15000 }).trim()
    return out.startsWith('/') ? out : null
  } catch { return null }
}
const exec = (cmd, args) => new Promise((resolve, reject) => {
  execFile(cmd, args, { encoding: 'utf8', timeout: 20000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)))
})
const electronNode = async (script) => {
  const bin = join(ROOT, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron')
  if (!existsSync(bin)) return null
  return new Promise((resolve) => {
    // A REAL Electron process, not node mode: `require('electron').shell` is
    // undefined under ELECTRON_RUN_AS_NODE (the module is the binary's path
    // there), which the first run of this arm reported as a failure of the
    // Trash rather than of the runner. No window is opened.
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    execFile(bin, [script], { encoding: 'utf8', timeout: 30000, env }, (err, stdout, stderr) => resolve(err ? String(stdout || '') + String(stderr || '') : String(stdout)))
  })
}
/* M723. The helpers the CLI arms share. `run` never rejects: an arm reads the code.
   M900: stdin is CLOSED at once. execFile hands the child an open pipe, and
   `codex exec` reads "additional input from stdin" until it ends, so arm 28
   sat there for its whole timeout and then read as a failed turn: no
   "not logged in" line ever printed, so it was not even a skip. No arm
   writes to a child's stdin, so an ended one is what each of them means. */
const run = (cmd, args, opts = {}) => new Promise((resolve) => {
  const child = execFile(cmd, args, { encoding: 'utf8', cwd: opts.cwd, timeout: opts.timeoutMs ?? 60000, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, ...(opts.env || {}) } },
    (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout || ''), stderr: String(stderr || '') + (err && typeof err.code !== 'number' ? String(err.message) : '') }))
  try { child.stdin?.end() } catch { /* the child is already gone */ }
})
const scratchDir = (name) => realpathSync(mkdtempSync(join(tmpdir(), `tc-handcheck-${name}-`)))
const NOT_SIGNED_IN = /not logged in|\/login|log in|invalid api key|api key|authenticat|oauth|unauthori[sz]ed|\b401\b/i
const notSignedIn = (r) => r.code !== 0 && NOT_SIGNED_IN.test(`${r.stdout}\n${r.stderr}`)
const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
const claudeProjectFolder = (cwd) => join(claudeHome(), 'projects', entry.claudeProjectSlug(realpathSync(cwd)))
/* Reading globs by id, as transcript-reader.ts does; the slug is only compared. */
const findTranscript = (id) => {
  const root = join(claudeHome(), 'projects')
  if (!existsSync(root)) return null
  for (const dir of readdirSync(root)) {
    const file = join(root, dir, `${id}.jsonl`)
    if (existsSync(file)) return { dir: join(root, dir), file }
  }
  return null
}
const writeText = (file, text) => { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, text) }
const pct = (xs, p) => xs.length === 0 ? 0 : xs[Math.min(xs.length - 1, Math.floor(p * xs.length))]

/* Arm 17: one turn over the app's own encoders and codec, every line recorded. */
const codexAppTurn = (codex, cwd, prompt) => new Promise((resolve) => {
  const C = entry.codexApp
  const log = join(OUT_DIR, 'codex-app-turn.log')
  const lines = []
  const proc = spawn(codex, ['app-server'], { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
  let state = C.freshCodexAppState(), rest = '', text = '', done = false
  const write = (line, method, threadId) => {
    for (const l of line.split('\n')) lines.push('-> ' + l)
    proc.stdin.write(line + '\n')
    if (method) state = C.noteCodexAppRequest(state, state.nextId, method, threadId)
  }
  const finish = (r) => {
    if (done) return
    done = true
    clearTimeout(timer)
    try { proc.kill() } catch {}
    writeFileSync(log, lines.join('\n') + '\n')
    resolve({ ...r, text, log })
  }
  // A server that cannot reach the model retries forever ("Reconnecting...
  // waiting for network"): that is this machine's network, not the door.
  let lastError = ''
  const timer = setTimeout(() => finish({ ok: false, unreachable: /network|disconnect|connect|proxy/i.test(lastError), detail: `no turn/completed within 180 s${lastError ? ` (last error: ${lastError.slice(0, 160)})` : ''}` }), 180000)
  proc.on('error', (e) => finish({ ok: false, detail: String(e.message) }))
  proc.stdout.on('data', (chunk) => {
    const all = rest + String(chunk)
    const parts = all.split('\n')
    rest = parts.pop() || ''
    for (const line of parts) {
      if (line.trim() === '') continue
      lines.push('<- ' + line)
      if (line.includes('"method":"error"')) { try { const m = JSON.parse(line); lastError = `${m.params.error.message} ${m.params.error.additionalDetails || ''}` } catch {} }
      const out = C.parseCodexAppLine(line, state)
      state = out.state
      for (const e of out.events) {
        if (e.type === 'session' && e.sessionId === '') write(`${C.CODEX_APP_INITIALIZED}\n${C.codexAppThreadStart(state.nextId, { cwd, agentOptions: { approvalPolicy: 'never', sandbox: 'read-only' } })}`, 'thread/start')
        else if (e.type === 'session') write(C.codexAppTurnStart(state.nextId, e.sessionId, prompt), 'turn/start')
        else if (e.type === 'assistant') text += e.blocks.filter((b) => b.type === 'text').map((b) => b.text).join('')
        else if (e.type === 'result') {
          const err = e.ok ? '' : String(e.error || '')
          finish({ ok: e.ok, notSignedIn: !e.ok && NOT_SIGNED_IN.test(err), detail: e.ok ? `turn ${e.stopReason}${e.usage ? `, ${e.usage.input + e.usage.cacheRead} in / ${e.usage.output} out` : ''}` : `failed: ${err.slice(0, 200)}` })
        }
      }
    }
  })
  write(C.codexAppInitialize(1), 'initialize')
})

/* Arm 18: three short headless turns, every stdout chunk timed. */
const measureGaps = async (claude, cwd) => {
  const tasks = [
    'Count from 1 to 30, one number per line, then say done.',
    'Read the files in this folder (there may be none), then explain in four sentences what a prime number is.',
    'Write a 12-line poem about tides, then a one-line summary of it.'
  ]
  const within = []
  const versions = (await run(claude, ['--version'], { timeoutMs: 30000 })).stdout.trim()
  for (const task of tasks) {
    const r = await new Promise((resolve) => {
      const proc = spawn(claude, ['-p', task, '--model', 'haiku', '--output-format', 'stream-json', '--verbose', '--include-partial-messages'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
      const stamps = []
      let out = '', err = ''
      proc.stdout.on('data', (c) => { stamps.push(Date.now()); out += String(c) })
      proc.stderr.on('data', (c) => { err += String(c) })
      const t = setTimeout(() => proc.kill(), 180000)
      proc.on('close', (code) => { clearTimeout(t); resolve({ code: code ?? 1, stdout: out, stderr: err, stamps }) })
    })
    if (notSignedIn(r)) return { notSignedIn: true }
    for (let i = 1; i < r.stamps.length; i++) within.push(r.stamps[i] - r.stamps[i - 1])
  }
  within.sort((a, b) => a - b)
  const detail = `claude ${versions}: ${within.length} gaps inside turns — p50 ${pct(within, 0.5)} ms, p90 ${pct(within, 0.9)} ms, p99 ${pct(within, 0.99)} ms, max ${within[within.length - 1] ?? 0} ms (agent.idleAfterMs is 1500, PROVISIONAL)`
  writeFileSync(join(OUT_DIR, 'idle-gaps.json'), JSON.stringify({ version: versions, gapsMs: within }, null, 1))
  return { gaps: within.length, detail }
}

const ctx = {
  ...entry, which, exec, electronNode,
  run, scratchDir, notSignedIn, findTranscript, claudeProjectFolder, codexAppTurn, measureGaps,
  uuid: () => randomUUID(), join, exists: existsSync, root: ROOT,
  readText: (f) => readFileSync(f, 'utf8'), writeText,
  writeBytes: (f, bytes) => writeFileSync(f, bytes)
}
const summary = (line) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `- ${line.replace(/\n/g, ' ')}\n`) }

;(async () => {
  let failed = 0, passed = 0, skipped = 0, hand = 0
  const walked = groups === null ? STEPS : STEPS.filter((s) => groups.includes(s.group))
  if (groups !== null) console.log(`groups: ${groups.join(', ')} — ${walked.length} of ${STEPS.length} owed checks`)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Owed checks${groups ? ` (${groups.join(', ')})` : ''}\n\n`)
  for (const step of walked) {
    if (step.arm === 'auto') {
      let r
      try { r = await step.run(ctx) } catch (e) { r = { pass: false, detail: 'threw: ' + String(e && e.stack || e) } }
      let line
      if (r.skip) { skipped++; line = `SKIP  ${step.n} ${step.title} — ${r.detail}` }
      else if (r.pass) { passed++; line = `AUTO PASS  ${step.n} ${step.title} — ${r.detail}` }
      else { failed++; line = `AUTO FAIL  ${step.n} ${step.title} — ${r.detail}` }
      console.log(line)
      summary(line)
    } else {
      hand++
      console.log(`HAND  ${step.n} ${step.title}`)
      summary(`HAND  ${step.n} ${step.title}`)
      step.steps.forEach((s, i) => console.log(`        ${i + 1}. ${s}`))
    }
  }
  console.log('\n' + '='.repeat(60))
  const tally = `${passed} automated passed, ${failed} failed, ${skipped} skipped, ${hand} for a person — ${walked.length} walked, ${STEPS.length} owed in all`
  console.log(tally)
  summary(`**${tally}**`)
  process.exit(failed ? 1 : 0)
})()
