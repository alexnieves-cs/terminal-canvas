#!/usr/bin/env node
/* M881 (IN1). Does an INSTALLED copy of the app start? The release's last
   question before anything is published.

   Usage: node scripts/install-smoke.cjs "/Applications/Terminal Canvas.app"

   verify:packaged already launches the bundle electron-builder leaves in
   release/, on the runner that built it. What it never touches is the DMG: the
   file a person downloads, mounts and copies out of. A DMG whose app is
   truncated, whose bundle lost its executable bit in the copy, or whose
   node-pty did not make it into app.asar.unpacked passes every step before
   this one. release.yml's install-check job mounts each DMG on a fresh runner
   of its chip, copies the app the way Finder does (ditto keeps the bundle's
   symlinks and modes), and runs this against the copy; then installs it again
   with `brew install --cask` and runs this once more.

   "Starts" means the same three facts verify:packaged reads, from outside:
   main's summary line says packaged=true, the app writes its own `tc`
   launcher and control socket into userData, and that launcher, run with
   launchd's bare PATH, gets an answer (`tc ping`). Then SIGTERM, and the app
   must be gone within the quit window: a copy that cannot quit would hang the
   person's logout.

   The same three distortions as verify:packaged, for its reasons: a throwaway
   --user-data-dir (short, because control.sock's path is capped near 104 bytes
   on darwin), a scratch tmux socket killed at the end, and TC_ALLOW_MULTI. No
   dependencies: it runs from a checkout with no node_modules. */
'use strict'
const { spawn, execFileSync } = require('node:child_process')
const { accessSync, constants, existsSync, mkdtempSync, realpathSync, rmSync } = require('node:fs')
const { join, basename } = require('node:path')
const { tmpdir } = require('node:os')

const appPath = process.argv[2]
if (!appPath || !appPath.endsWith('.app')) {
  console.error('usage: node scripts/install-smoke.cjs <path to Terminal Canvas.app>')
  process.exit(2)
}
const binary = join(appPath, 'Contents', 'MacOS', basename(appPath, '.app'))
const STRIPPED_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'
const BOOT_MS = Number(process.env.TC_SMOKE_BOOT_MS || 120_000)
const QUIT_MS = 30_000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const results = []
const ok = (id, pass, detail = '') => {
  results.push({ id, pass })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}${detail ? ` — ${detail}` : ''}`)
}

;(async () => {
  ok('smoke.1 the bundle has its executable', existsSync(binary), binary)
  if (!existsSync(binary)) return done()

  const userData = realpathSync(mkdtempSync(join(tmpdir(), 'tcs-')))
  const socket = `tc-smoke-${process.pid}`
  const child = spawn(binary, [`--user-data-dir=${userData}`], {
    env: { HOME: process.env.HOME, USER: process.env.USER, SHELL: process.env.SHELL, PATH: STRIPPED_PATH, TC_TMUX_SOCKET: socket, TC_ALLOW_MULTI: '1' },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  let out = ''
  child.stdout.on('data', (b) => { out += b.toString() })
  child.stderr.on('data', (b) => { out += b.toString() })
  let exit = null
  child.on('exit', (code, signal) => { exit = { code, signal } })

  const launcher = join(userData, 'bin', 'tc')
  const controlSocket = join(userData, 'control.sock')
  const started = Date.now()
  // EXECUTABLE, not merely present: main writes bin/tc and chmods it after
  // (index.ts, writeLauncher's writeFile), so a poll that lands between the
  // two sees a file it cannot run. The Intel runner hit exactly that window
  // (spawnSync EACCES) on the first run of this job.
  const runnable = (p) => { try { accessSync(p, constants.X_OK); return true } catch { return false } }
  const up = () => /\[startup\] packaged=/.test(out) && runnable(launcher) && existsSync(controlSocket)
  while (Date.now() - started < BOOT_MS && !up() && exit === null) await sleep(500)

  ok('smoke.2 the installed app stays up and reports itself packaged',
    exit === null && /\[startup\] packaged=true/.test(out),
    exit !== null ? `exited ${JSON.stringify(exit)}\n${out.slice(-3000)}` : `${Math.round((Date.now() - started) / 1000)}s`)

  let reply = ''
  let error = ''
  if (up()) {
    try {
      reply = execFileSync(launcher, ['ping'], { env: { PATH: STRIPPED_PATH, HOME: process.env.HOME, TC_CONTROL_SOCKET: controlSocket }, encoding: 'utf8', timeout: 20_000 })
    } catch (e) { error = `${e.status ?? ''} ${e.stdout ?? ''} ${e.stderr ?? ''} ${e.message}`.trim() }
  } else error = 'the launcher or the control socket never appeared'
  ok('smoke.3 its own tc launcher gets an answer over the control socket', reply.trim() !== '' && error === '', error || reply.trim().slice(0, 200))

  if (exit === null) child.kill('SIGTERM')
  const quitAt = Date.now()
  while (Date.now() - quitAt < QUIT_MS && exit === null) await sleep(250)
  ok('smoke.4 it quits on SIGTERM', exit !== null, exit === null ? `still running after ${QUIT_MS / 1000}s` : JSON.stringify(exit))
  if (exit === null) { try { child.kill('SIGKILL') } catch { /* gone */ } }

  try { execFileSync('tmux', ['-L', socket, 'kill-server'], { stdio: 'ignore' }) } catch { /* no server, or no tmux */ }
  rmSync(userData, { recursive: true, force: true })
  done()
})()

function done() {
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length === 0 ? 0 : 1)
}
