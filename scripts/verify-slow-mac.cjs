/* Run with: npm run build && npm run verify:slow-mac
   RL8 (M863). A SLOW-MAC FIGURE.

   verify:reliability's budgets are the hosted runner's numbers, and the
   runner is a fast machine. Many people's Macs are not: an older Intel
   MacBook Air, or a busy one with a build running. This runs the same kinds
   of figures with the renderer slowed four times (DevTools
   Emulation.setCPUThrottlingRate, rate 4, Chrome's own "slow CPU" setting)
   and PRINTS them, every night, so a change that is fine on a fast Mac and
   a slideshow on a slow one shows up as a number that moved:

     first run   the FR1 walk (scripts/lib/first-run-walk.cjs), launch to a
                 reviewed result, and how long the person waits on the app
     frames      twenty terminals on the canvas, panned and pinch-zoomed by a
                 wheel event every frame, p95 frame interval
     typing      a line typed into a terminal to its echo back, a frame later

   Only the renderer is slowed: DevTools has no throttle for the main
   process or the shells, and the renderer is where a slow Mac is felt
   (layout, paint, React). Cold start is not throttled for the same reason,
   since the throttle can only be set once the page exists.

   THESE ARE FIGURES, NOT A GATE. Each budget is wide (about 3x the first
   measured figure, scaled by TC_PERF_BUDGET_SCALE as verify:reliability's
   are), there to catch the run that falls over, not a drift. The night's
   numbers go to the run's summary (scripts/night-figures.cjs).

   Plain node driving a child Electron; ELECTRON_RUN_AS_NODE in its
   package.json command only files it in the serial Electron tier (nightly). */
'use strict'
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { verifySocket } = require('./verify-socket.cjs')
const R = require('./lib/real-app.cjs')
const { REPLY, EDIT_LINE, cleanMachine, walkEnv, answerFolderDialog, walker, walkSetup, walkSheet, showsLine } = require('./lib/first-run-walk.cjs')

const RATE = 4
const PANELS = 20
// The first figures, measured at 4x on the Linux cloud container (software
// paint, Xvfb), and a budget about 3x that. Re-pin from the Mac runner's
// MEASURE lines once a few nights have run (docs/build-log/m863-slow-mac.md).
const BUDGETS = {
  walkWaitMs: { measured: 3087, budget: 30000 },
  panP95Ms: { measured: 216.7, budget: 750 },
  zoomP95Ms: { measured: 183.4, budget: 1500 },
  echoMs: { measured: 225, budget: 3000 }
}
const SCALE = (() => { const n = Number(process.env.TC_PERF_BUDGET_SCALE); return Number.isFinite(n) && n > 0 ? n : 1 })()
const budget = (key) => BUDGETS[key].budget * SCALE

const SOCKET = verifySocket('tc-verify-slow-mac')
const measure = (row) => console.log(`MEASURE ${JSON.stringify({ rate: RATE, ...row })}`)

let app = null
let userData = null
let finished = false
async function finish(code) {
  if (finished) return
  finished = true
  if (app !== null) { try { await app.kill() } catch { /* gone */ } }
  if (userData !== null) R.cleanup(userData, SOCKET)
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${'='.repeat(60)}`)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  process.exit(code ?? (failed.length === 0 ? 0 : 1))
}
const watchdog = setTimeout(() => { ok('slow-mac.watchdog the run finished inside its eight minutes', false, 'timed out; the last MEASURE line says how far it got'); if (app !== null) console.log(`--- app output (last 60 lines) ---\n${app.out().split('\n').slice(-60).join('\n')}`); void finish(1) }, 8 * 60 * 1000)

;(async () => {
  const machine = cleanMachine('slow-mac')
  userData = machine.userData
  R.killTmux(SOCKET)
  app = R.launchApp({ userData, socket: SOCKET, args: ['--inspect=0'], env: walkEnv(machine) })
  await app.ready()
  const page = app.page
  await answerFolderDialog(app, machine.repo)

  // The throttle, then a read of it: a rate the page did not take is no figure.
  // Best of three each way, taken in turn: one reading caught the page busy
  // after the walk and read 1.8x on the Mac runner.
  const LOOP = `(() => { const t = performance.now(); let x = 0; for (let i = 0; i < 2e7; i++) x += i; return performance.now() - t })()`
  let spin = Infinity
  let fast = Infinity
  for (let i = 0; i < 3; i++) {
    await page.send('Emulation.setCPUThrottlingRate', { rate: RATE })
    spin = Math.min(spin, await page.js(LOOP))
    await page.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    fast = Math.min(fast, await page.js(LOOP))
  }
  await page.send('Emulation.setCPUThrottlingRate', { rate: RATE })
  measure({ id: 'slow-mac.throttle', slowMs: Math.round(spin), fastMs: Math.round(fast), ratio: Math.round((spin / fast) * 10) / 10 })
  ok(`slow-mac.throttle.1 the renderer took the ${RATE}x throttle (the same loop runs at least 2x slower)`, spin >= fast * 2, JSON.stringify({ spin, fast }))

  // ---- the first run -------------------------------------------------------
  const w = walker(page)
  const card = await w.wait('the setup card', () => page.js(`!!document.querySelector('[data-rd-onboarding]')`), 30000).catch(() => false)
  if (card === true) {
    await walkSetup(page, w)
    await walkSheet(page, w, 'Add a line to the README')
  }
  const replied = card === true && await w.wait('the reply', () => page.js(showsLine(REPLY)), 90000).catch(() => false)
  const reviewable = replied === true && await w.wait('the review', () => page.js(`document.body.innerText.includes(${JSON.stringify(EDIT_LINE)}) && [...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Mark reviewed' && !b.disabled)`), 60000).catch(() => false)
  measure({ id: 'slow-mac.walk', ms: w.waited(), steps: w.steps.length, reached: reviewable === true ? 'review' : replied === true ? 'reply' : card === true ? 'card' : 'nothing' })
  ok(`slow-mac.walk.1 at ${RATE}x the first run reaches the reviewed diff, waiting at most ${budget('walkWaitMs') / 1000} s on the app`,
    reviewable === true && w.waited() <= budget('walkWaitMs'), `${w.waited()} ms`)

  // ---- frames ----------------------------------------------------------------
  // A second launch for the canvas figures, on the harness's own profile
  // (what verify:reliability measures on), throttled the same way.
  await app.kill()
  R.cleanup(userData, SOCKET)
  userData = R.scratchUserData('slow-mac-frames')
  R.killTmux(SOCKET)
  app = R.launchApp({ userData, socket: SOCKET })
  await app.ready()
  // The terminals are opened at full speed: opening is the fixture, not the
  // figure (and the camera's walk to each one is timed against a fixed wait).
  // Each a control-door open, then mounted on the canvas with its shell
  // started (R.openPanels also walks the camera to each, which is a fixture
  // step this figure does not need).
  for (let i = 0; i < PANELS; i++) { const r = await app.control({ verb: 'open' }); if (!r.ok) { measure({ id: 'slow-mac.panels', error: r.error }); break } }
  await R.waitUntil(async () => (await app.js(`document.querySelectorAll('.panel[data-panel-kind="terminal"]').length`)) >= PANELS, 30000, 100)
  const ids = await app.js(`[...document.querySelectorAll('.panel[data-panel-kind="terminal"]')].map((e) => e.getAttribute('data-panel-id'))`)
  await app.page.send('Emulation.setCPUThrottlingRate', { rate: RATE })
  ok(`slow-mac.frames.0 the fixture is real: ${PANELS} terminals on the canvas`, ids.length >= PANELS, `${ids.length} terminals`)
  await R.sleep(1500)
  const pan = await R.wheelFrames(app, { frames: 120, pinch: false, timeoutMs: 60000 })
  const zoom = await R.wheelFrames(app, { frames: 120, pinch: true, timeoutMs: 60000 })
  const panStats = pan === null ? null : R.frameStats(pan)
  const zoomStats = zoom === null ? null : R.frameStats(zoom)
  measure({ id: 'slow-mac.pan', panels: ids.length, ...panStats })
  measure({ id: 'slow-mac.zoom', panels: ids.length, ...zoomStats })
  ok(`slow-mac.frames.1 at ${RATE}x, panning ${PANELS} terminals paints 120 frames with p95 within ${budget('panP95Ms')} ms`,
    panStats !== null && panStats.frames === 120 && panStats.p95Ms <= budget('panP95Ms'), JSON.stringify(panStats))
  ok(`slow-mac.frames.2 at ${RATE}x, pinch-zooming ${PANELS} terminals paints 120 frames with p95 within ${budget('zoomP95Ms')} ms`,
    zoomStats !== null && zoomStats.frames === 120 && zoomStats.p95Ms <= budget('zoomP95Ms'), JSON.stringify(zoomStats))

  // ---- typing ----------------------------------------------------------------
  // A marker typed into the first terminal through the renderer's own pty
  // door, timed in the page from the write to the frame after its echo
  // arrives back. Not to its pixels: under WebGL xterm draws no DOM text to
  // read (verify-xterm-detach.cjs says why), so the frame after the bytes
  // land is the closest honest stand-in for "on screen".
  let echoMs = null
  let echoWhy = 'no terminal had a running session'
  // The line typed is `echo tc""123`, so the marker `tc123` only arrives in
  // the shell's answer, never in the redraw of what was typed. It ends in a
  // carriage return, the byte the Return key sends.
  // A terminal with its shell running: on macOS a panel's session starts
  // when the camera reaches it, so ask the control door, and send the camera
  // to the first panel if none has started yet.
  let live = ((await app.control({ verb: 'list' })).sessions || []).map((x) => x.panelId).filter((id) => ids.includes(id))
  if (live.length === 0 && ids.length > 0) {
    await app.control({ verb: 'focus', id: ids[0] })
    await R.waitUntil(async () => { live = ((await app.control({ verb: 'list' })).sessions || []).map((x) => x.panelId).filter((id) => ids.includes(id)); return live.length > 0 }, 15000, 100)
  }
  measure({ id: 'slow-mac.sessions', live: live.length })
  // The Linux container's control door lists no sessions at all though its
  // terminals answer, so an empty list falls back to the first terminal.
  if (live.length === 0) live = ids.slice(0, 1)
  if (live.length > 0) {
    const marker = `tc${Date.now() % 100000}`
    const echo = await app.page.js(`new Promise((resolve) => {
      const id = ${JSON.stringify(live[0])}; let seen = ''; let others = 0; let t0 = null; let last = performance.now()
      const bail = setTimeout(() => { off(); clearInterval(quiet); resolve({ ms: null, typed: t0 !== null, others, tail: seen.slice(-300) }) }, 30000)
      const off = window.canvas.pty.onData((chunk) => {
        if (chunk.panelId !== id) { others += 1; return }
        last = performance.now()
        seen += chunk.data
        if (t0 === null || !seen.includes(${JSON.stringify(marker)})) return // the shell's answer, never the typed line
        off(); clearTimeout(bail)
        requestAnimationFrame(() => resolve({ ms: Math.round(performance.now() - t0) }))
      })
      // Typed only at a prompt the shell is reading. A shell still starting
      // answers the terminal's own queries (device attributes, mode reports),
      // and on the Mac runner those replies landed inside the typed line and
      // ran as commands ("bash: 276: command not found", night of 10 Dec):
      // the old wait, a quiet second capped at ten, typed into a shell that
      // was not up yet. Now: once quiet, an empty Enter asks for a fresh
      // prompt (and runs any stray reply on its own line); the line is typed
      // when that prompt's OSC 133 B mark has arrived, xterm has drained what
      // it was given (an idle callback), and nothing came for half a second.
      // A shell with no marks falls back to the quiet wait after twelve.
      const B = '\x1b]133;B'
      const begun = performance.now()
      let enterAt = null; let promptAt = null; let idle = false
      const quiet = setInterval(() => {
        const now = performance.now()
        if (enterAt === null) {
          if (now - last < 1000 && now - begun < 10000) return
          seen = ''; enterAt = now
          window.canvas.pty.write({ panelId: id, data: '\\r' })
          return
        }
        if (promptAt === null && seen.includes(B)) {
          promptAt = now
          requestIdleCallback(() => { idle = true }, { timeout: 2000 })
        }
        const ready = promptAt !== null ? idle && now - last >= 500 : now - enterAt >= 12000 && now - last >= 1000
        if (!ready) return
        clearInterval(quiet)
        seen = ''
        t0 = performance.now()
        window.canvas.pty.write({ panelId: id, data: ${JSON.stringify(`\x15echo ${marker.slice(0, 2)}""${marker.slice(2)}\r`)} })
      }, 100)
    })`)
    echoMs = echo === null || echo === undefined ? null : echo.ms
    if (echoMs === null) echoWhy = JSON.stringify(echo)
  }
  measure({ id: 'slow-mac.echo', ms: echoMs })
  ok(`slow-mac.echo.1 at ${RATE}x, a line typed into a terminal echoes back, a frame later, within ${budget('echoMs')} ms`, echoMs !== null && echoMs <= budget('echoMs'), echoMs === null ? echoWhy : `${echoMs} ms`)

  clearTimeout(watchdog)
  await finish()
})().catch((error) => {
  ok('slow-mac.run the run reached its end', false, error.stack)
  if (app !== null) console.log(app.out().split('\n').slice(-40).join('\n'))
  clearTimeout(watchdog)
  void finish(1)
})
