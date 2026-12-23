// suite: electron-node
/* Run with: npm run build && npm run affected -- scripts/verify-camera-app.cjs
   M1021. A PAN AND A ZOOM RENDER NO PANEL, counted in the built app.

   The camera is a store outside React (src/renderer/canvas/camera.ts) and
   its transform is written straight to the page. The regression this exists
   for looks right on screen: put the viewport back in Canvas's state and the
   canvas moves exactly as before, rendering every panel on every frame.

   Every panel's frame counts its own renders (components/panel-renders.ts).
   The one render a camera move may cause is a panel changing detail: a
   terminal going live or resting as it crosses the edge of the view, and
   every panel when the zoom crosses into cards. So each check says which
   panels changed detail while it ran, sampled every frame, and expects zero
   from all the others.

   Plain node driving a child Electron, so it runs in the serial Electron tier
   (nightly), which is what the first line says. */
'use strict'
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const os = require('node:os')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const R = require('./lib/real-app.cjs')
const { FAKE_BIN, LOGIN_SHELL } = require('./lib/first-run-walk.cjs')

// Too long for a Unix socket path, so tmux cannot start and the app takes its
// direct backend (scripts/perf-stage1.cjs): nothing here is about tmux.
const SOCKET = `camera-${'x'.repeat(120)}`
const TERMINALS = 6
let app = null
let userData = null
const dir = mkdtempSync(join(os.tmpdir(), 'tc-camera-'))
let finished = false
async function finish(code) {
  if (finished) return
  finished = true
  if (app !== null) { try { await app.kill() } catch { /* gone */ } }
  if (userData !== null) R.cleanup(userData, SOCKET)
  rmSync(dir, { recursive: true, force: true })
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(code ?? (failed.length > 0 ? 1 : 0))
}
setTimeout(() => { console.error('FAIL  watchdog: verify:camera:app ran over 180 s'); void finish(1) }, 180_000).unref()

const line = async (text) => {
  const r = await app.control({ verb: 'plan', line: text }, 15_000)
  if (!r.ok) throw new Error(`${text} refused: ${r.error}`)
}
const quiet = () => R.sleep(900) // past a flight, the scale's settle and the tiering's held demotions

/* `n` frames, each with one step of a gesture, then what rendered. `detail` is every
   panel whose live terminal came or went, or whose drawing level changed, on any frame. */
const during = (n, step) => app.js(`new Promise((resolve) => {
  const host = document.querySelector('.canvas'); const world = document.querySelector('.world'); const r = host.getBoundingClientRect()
  const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  const wheel = (o) => host.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaMode: 0, clientX: at.x, clientY: at.y, ...o }))
  const live = () => new Map([...document.querySelectorAll('.world [data-panel-id]')].filter((e) => e.classList.contains('panel')).map((e) => [e.getAttribute('data-panel-id'), e.querySelector('.panel__slot') !== null]))
  const level = () => (world.dataset.detail || '') + '/' + (world.dataset.zoomTier || '')
  const first = live(); const levels = [level()]; const detail = new Set(); const seen = new Set([world.style.transform])
  const look = () => { for (const [id, on] of live()) if (first.get(id) !== on) detail.add(id); if (levels[levels.length - 1] !== level()) levels.push(level()); seen.add(world.style.transform) }
  window.__panelRenders.forget()
  let i = 0
  const step = ${step}
  const tick = () => {
    look()
    if (i < ${n}) { step(i, wheel, at, host); i += 1; requestAnimationFrame(tick); return }
    setTimeout(() => { look(); const all = window.__panelRenders.read(); const others = {}; for (const [id, c] of Object.entries(all)) if (!detail.has(id)) others[id] = c
      resolve({ panels: first.size, positions: seen.size, levels, detail: [...detail], others, canvas: window.__panelRenders.canvas(), most: Math.max(0, ...Object.values(all)), transform: world.style.transform }) }, 700)
  }
  requestAnimationFrame(tick)
})`)
/* Canvas itself may render for a session's news, a panel changing detail or the drag's
   cursor; once a frame is the regression, and the panels' own counts would not show it. */
const STILL = 12
const none = (o) => Object.keys(o).length === 0
/* One terminal lies across the view's edge, so a small gesture takes it out and back: that is
   one render a crossing, two for each of the three swings. Any more panels, or renders, is not. */
const edge = (r) => r.detail.length <= 1 && r.most <= 6

;(async () => {
  userData = R.scratchUserData('camera')
  // `new-chat` needs an agent on the PATH, and the Mac runner has none: the first-run walk's stand-in.
  app = R.launchApp({ userData, socket: SOCKET, env: { SHELL: LOGIN_SHELL, PATH: `${FAKE_BIN}:${process.env.PATH}` } })
  await app.ready()
  await R.waitUntil(() => app.js(`!!document.querySelector('[data-onboard-skip]')`), 4000, 100)
  await app.js(`document.querySelector('[data-onboard-skip]')?.click(), true`)
  await R.sleep(600)
  await app.js(`document.querySelector('[data-guide-skip]')?.click(), true`)
  await R.openPanels(app, TERMINALS)
  const file = join(dir, 'read-me.md')
  writeFileSync(file, '# A file\n\nA panel with no process.\n')
  for (const l of ['new-chat', 'note-add text A note', `file-open ${file}`, 'preview-open http://127.0.0.1:9/']) await line(l)
  await app.js(`document.activeElement?.blur?.(), true`)
  await line('zoom-fit')
  await quiet()
  const kinds = await app.js(`[...new Set([...document.querySelectorAll('.world .panel[data-panel-kind]')].map((e) => e.dataset.panelKind))].sort()`)
  ok('camera.app.kinds.1 the canvas under test holds terminals and four kinds that are not', kinds.length >= 5, JSON.stringify(kinds))

  await line('zoom-reset')
  await quiet()
  // The panels are ten and overlapping rows of them; a small pan keeps the same ones live.
  const pan = await during(60, `(i, wheel) => wheel(i % 20 < 10 ? { deltaX: 6, deltaY: 3 } : { deltaX: -6, deltaY: -3 })`)
  ok('camera.app.pan.1 sixty frames of a pan move the world and render no panel but one crossing the view\'s edge', pan.positions > 10 && pan.canvas <= STILL && edge(pan) && none(pan.others), JSON.stringify(pan))

  const zoom = await during(60, `(i, wheel) => wheel({ ctrlKey: true, deltaY: i % 20 < 10 ? -1.5 : 1.5 })`)
  ok('camera.app.zoom.1 sixty frames of a pinch change the scale and render no panel but one crossing the view\'s edge', zoom.positions > 10 && zoom.levels.length === 1 && zoom.canvas <= STILL && edge(zoom) && none(zoom.others), JSON.stringify(zoom))

  const far = await during(60, `(i, wheel) => wheel({ deltaX: i < 30 ? 90 : -90, deltaY: 0 })`)
  ok('camera.app.pan.2 a pan that takes terminals off the view and back renders only those', far.positions > 30 && far.detail.length > 0 && far.most <= 4 && none(far.others), JSON.stringify(far))

  const drag = await during(40, `(i, wheel, at, host) => {
    const e = (type, x, y) => new MouseEvent(type, { bubbles: true, cancelable: true, button: 1, buttons: type === 'mouseup' ? 0 : 4, clientX: x, clientY: y })
    if (i === 0) host.dispatchEvent(e('mousedown', at.x, at.y))
    else if (i === 39) document.dispatchEvent(e('mouseup', at.x + 20, at.y))
    else document.dispatchEvent(e('mousemove', at.x + (i < 20 ? i : 40 - i) * 4, at.y))
  }`)
  ok('camera.app.drag.1 a middle-button drag moves the world and renders no panel but one crossing the view\'s edge, though the cursor changes', drag.positions > 10 && drag.canvas <= STILL && edge(drag) && none(drag.others), JSON.stringify(drag))

  await line('zoom-reset')
  await quiet()
  // Down into cards and back: every panel changes detail, a few times, never once a frame.
  const deep = await during(100, `(i, wheel) => wheel({ ctrlKey: true, deltaY: i < 50 ? 4 : -4 })`)
  ok('camera.app.zoom.2 a zoom through the card levels renders each panel a few times for the levels crossed, not once a frame', deep.levels.length > 2 && deep.most > 0 && deep.most <= 4 * (deep.levels.length - 1), JSON.stringify({ levels: deep.levels, most: deep.most }))

  // The counter can count, or every zero above means nothing.
  await app.js(`window.__panelRenders.forget(), true`)
  const id = await app.js(`document.querySelector('.panel[data-panel-kind="terminal"]').dataset.panelId`)
  await line(`focus ${id}`)
  await quiet()
  const counted = await app.js(`window.__panelRenders.read()`)
  ok('camera.app.counter.1 choosing a panel does render it', (counted[id] ?? 0) > 0, JSON.stringify(counted))
  await finish()
})().catch(async (error) => { console.error('FAIL  verify:camera:app threw:', error); await finish(1) })
