/* M703 — app-wires:live. THE REAL APP, WITH A WIRE IN IT.

   Launches the built app (scripts/lib/real-app.cjs: out/main/index.js, a
   scratch --user-data-dir, a scratch tmux socket, TC_ALLOW_MULTI), puts a
   note and a Chart kit panel on the canvas, wires the note's numbers into
   the chart's `a` input over the control socket (`tc wire add`), reads the
   value inside the kit's own sandboxed frame, refuses a wire the way a
   person's drag would meet it, then runs Undo and sees the wire gone.

   Hand-run, like app-command:live: no `verify:` prefix, so verify-meta's
   HAND_RUN pin is unchanged. Needs `npm run build` and `npm run build:studio`
   first (the kit files come from out/web/studio/kits). On Linux, where the
   Mac binary path does not exist, run it under a display:
     unset ELECTRON_RUN_AS_NODE; xvfb-run -a -s "-screen 0 1700x1100x24" node scripts/app-wires-live.cjs

   Where node-pty's native module does not load, scripts/lib/pty-stub.cjs
   stands in, so a terminal has no shell; no check here opens a terminal.
   The scratch userData starts with chart turned on in kit-switches.json, as
   verify:app-kits:electron does: the test's own stand-in for the person's
   Turn on, which the socket refuses by design.

   With TC_APPWIRES_SHOTS=<dir>, two screenshots are written there:
   app-wires-note-to-chart.png (a wire carrying a note's numbers into a
   Chart, the values drawn) and app-wires-refused.png (a refused drag with
   its reason). */
'use strict'
const { existsSync, writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const R = require('./lib/real-app.cjs')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { summary } = require('./lib/studio-load.cjs')

const ROOT = R.ROOT
const SHOTS = process.env.TC_APPWIRES_SHOTS
const STUB = join(__dirname, 'lib', 'pty-stub.cjs')

function seed(userData, enabled) {
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'kit-switches.json'), JSON.stringify({ enabled, granted: Object.fromEntries(enabled.map((n) => [n, []])) }))
}

async function shot(app, name) {
  if (!SHOTS) return null
  mkdirSync(SHOTS, { recursive: true })
  const r = await app.page.send('Page.captureScreenshot', { format: 'png' })
  const file = join(SHOTS, name)
  writeFileSync(file, Buffer.from(r.data, 'base64'))
  return file
}

async function launch(userData, socket) {
  const app = R.launchApp({ userData, socket, env: { NODE_OPTIONS: `--require ${STUB}` } })
  await app.ready()
  await app.page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false }).catch(() => {})
  // First launch: the setup card's own Skip, the splash's own key, the tour's own Skip.
  await R.waitUntil(() => app.js(`!!document.querySelector('[data-onboard-skip]')`), 4000, 100)
  await app.js(`document.querySelector('[data-onboard-skip]')?.click(), true`)
  if (!(await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 4000, 100))) {
    await key(app, 'Shift', 'ShiftLeft', 16)
    await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 4000, 100)
  }
  await app.js(`document.querySelector('[data-guide-skip]')?.click(), true`)
  return app
}

async function key(app, k, code, vk, modifiers = 0) {
  await app.page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers })
  await app.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers })
}

async function drag(app, from, to, steps = 12) {
  const send = (type, p, buttons) => app.page.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1 })
  await send('mouseMoved', from, 0)
  await send('mousePressed', from, 1)
  for (let i = 1; i <= steps; i += 1) {
    await send('mouseMoved', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }, 1)
    await R.sleep(16)
  }
  await send('mouseReleased', to, 0)
}

/* Undo and redo the way a person reaches them with no keyboard focus on the
   window (xvfb gives the window none, so the menu's accelerator has no
   focused window to send to): the palette's own row, typed and entered. */
async function paletteRun(app, words) {
  await app.js(`document.querySelector('.shell__search')?.click(), true`)
  const open = await R.waitUntil(() => app.js(`!!document.querySelector('input.palette__input:not(.palette__input--ghost)')`), 3000, 50)
  if (!open) return false
  await app.js(`document.querySelector('input.palette__input:not(.palette__input--ghost)')?.focus(), true`)
  await app.page.send('Input.insertText', { text: words })
  await R.sleep(250)
  await key(app, 'Enter', 'Enter', 13)
  return R.waitUntil(() => app.js(`!document.querySelector('input.palette__input:not(.palette__input--ghost)')`), 3000, 50)
}

/* The note's numbers: a slow wave and a quick one, so the chart draws a line worth looking at. */
const SERIES = Array.from({ length: 48 }, (_, i) => Math.round(50 + 28 * Math.sin(i / 4) + 9 * Math.sin(i / 1.6)))
/* The Chart kit's own number format (src/web/studio/kits/chart/panel.ts). */
const fmt = (n) => (Math.abs(n) >= 100 ? n.toFixed(0) : Math.abs(n) >= 10 ? n.toFixed(1) : n.toFixed(2))

const centreOf = (app, selector) => app.js(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); if (!n) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })()`)

/* The kit's frame is a sandboxed tc-kit:// page in the kits' own process
   (tc-kit://shared.kits/<name>/, or tc-kit://<name>/ once a stall moved it):
   DevTools lists it as an `iframe` target, read here by its own socket. */
async function inKitFrame(app, urlPrefix, expression) {
  const port = await app.port()
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const target = list.find((t) => t.type === 'iframe' && typeof t.url === 'string' && [].concat(urlPrefix).some((u) => t.url.startsWith(u)) && typeof t.webSocketDebuggerUrl === 'string')
  if (!target) return { error: `no frame target at ${urlPrefix}`, targets: list.map((t) => `${t.type} ${t.url}`.slice(0, 80)) }
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  try {
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', () => rej(new Error('frame socket refused')), { once: true }) })
    const reply = await new Promise((res) => {
      ws.addEventListener('message', (m) => { const msg = JSON.parse(String(m.data)); if (msg.id === 1) res(msg) })
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
    })
    return { value: reply.result?.result?.value ?? null }
  } finally { try { ws.close() } catch { /* closed */ } }
}
const legend = (app) => inKitFrame(app, ['tc-kit://shared.kits/chart/', 'tc-kit://chart/'], `document.getElementById('lg')?.textContent ?? null`)

async function main() {
  if (!existsSync(join(ROOT, 'out', 'main', 'index.js'))) throw new Error('no out/main/index.js: run npm run build first')
  if (!existsSync(join(ROOT, 'out', 'web', 'studio', 'kits', 'chart', 'panel.html'))) throw new Error('no built kits: run npm run build:studio first')
  const userData = R.scratchUserData('app-wires')
  const socket = join(userData, 'tmux.sock')
  seed(userData, ['chart'])
  const app = await launch(userData, socket)
  try {
    // A Chart panel first, then a note: the note's numbers will feed the chart.
    const kit = await app.control({ verb: 'kit', op: 'add', name: 'chart' })
    const running = await R.waitUntil(async () => (await app.js(`document.querySelector('[data-kit-node][data-kit-name="chart"]')?.getAttribute('data-kit-state') ?? null`)) === 'running', 15000, 150)
    const note = await app.control({ verb: 'plan', line: `note-add sticky load ${SERIES.join(', ')}` })
    const noteId = await R.waitUntil(() => app.js(`document.querySelector('[data-note-node]')?.getAttribute('data-note-node') ?? false`), 5000, 100)
    // The note to the chart's left, by its title bar, the way a person moves it.
    const noteHead = await centreOf(app, `[data-panel-id="${noteId}"] .pf__title`)
    const boxes = await app.js(`(() => { const c = document.querySelector('[data-panel-id="chart"]').getBoundingClientRect(); const n = document.querySelector('[data-panel-id="${noteId}"]').getBoundingClientRect(); return { left: c.left, top: c.top, noteW: n.width, noteLeft: n.left } })()`)
    // Room between them for the curve, its tag and both ports' names.
    if (noteHead && boxes) await drag(app, noteHead, { x: noteHead.x + (boxes.left - 320 - boxes.noteW) - boxes.noteLeft, y: boxes.top + 20 })
    await R.sleep(300)
    const empty = await app.control({ verb: 'wire', op: 'list' })

    // appwire.live.1 — tc wire add over the socket: the wire is on the canvas, tagged with who made it, and listed.
    const add = await app.control({ verb: 'wire', op: 'add', from: `${noteId}.numbers`, to: 'chart.a' })
    const drawn = await R.waitUntil(() => app.js(`(() => { const g = document.querySelector('g.wire[data-wire-from="${noteId}.numbers"][data-wire-to="chart.a"]'); return g ? g.getAttribute('data-wire-id') : false })()`), 5000, 100)
    const tag = await app.js(`[...document.querySelectorAll('[data-wire-tag]')].map((t) => t.textContent)`)
    const listed = await app.control({ verb: 'wire', op: 'list' })
    ok('appwire.live.1 tc wire add <note>.numbers chart.a over the socket draws the wire, tags it "A script wired numbers to a" (no panel token) and tc wire list shows it',
      kit.ok === true && running && note.ok === true && empty.ok === true && (empty.wires ?? []).length === 0 &&
        add.ok === true && typeof add.id === 'string' && drawn === add.id && tag.includes('A script wired numbers to a') &&
        (listed.wires ?? []).length === 1 && listed.wires[0].from === `${noteId}.numbers` && listed.wires[0].to === 'chart.a' && listed.wires[0].type === 'series',
      JSON.stringify({ kit, running, note: note.ok, noteId, empty, add, drawn, tag, listed }))

    // appwire.live.2 — the value arrives in the kit: the chart's own legend, read inside its sandboxed frame.
    let first = null
    const arrived = await R.waitUntil(async () => { first = await legend(app); return (first.value ?? '').includes(`a ${fmt(SERIES[SERIES.length - 1])}`) }, 8000, 200)
    const carried = await app.js(`Number(document.querySelector('g.wire[data-wire-id="${add.id}"]')?.getAttribute('data-wire-carried') ?? 0)`)
    ok('appwire.live.2 the note\'s numbers arrive in the Chart kit: its legend, read inside its own sandboxed frame, shows the note\'s last number',
      arrived && carried >= 1, JSON.stringify({ first, carried }))
    await app.js(`document.querySelector('button[aria-label="Fit all"]')?.click(), true`)
    await R.sleep(1200)
    await app.js(`document.activeElement?.blur?.(), true`)
    const wireShot = await shot(app, 'app-wires-note-to-chart.png')

    // appwire.live.3 — the socket refuses a wrong type and a second wire into a taken input, with wires.ts's words; nothing is drawn.
    const wrongType = await app.control({ verb: 'wire', op: 'add', from: `${noteId}.text`, to: 'chart.b' })
    const taken = await app.control({ verb: 'wire', op: 'add', from: `${noteId}.numbers`, to: 'chart.a' })
    const self = await app.control({ verb: 'wire', op: 'add', from: 'chart.a', to: `${noteId}.text` })
    const after = await app.control({ verb: 'wire', op: 'list' })
    ok('appwire.live.3 the socket refuses text into a series input, a wire already made, and a wire from an input, each in words; the list still holds one wire',
      wrongType.ok === false && /text sends text, b takes series/.test(wrongType.error ?? '') &&
        taken.ok === false && /already wired/.test(taken.error ?? '') &&
        self.ok === false && /is an input; start a wire from an output/.test(self.error ?? '') && (after.wires ?? []).length === 1,
      JSON.stringify({ wrongType, taken, self, after }))

    // appwire.live.4 — a person's drag from the note's text to the chart's b is refused where it is dropped, with the reason.
    const fromDot = await centreOf(app, `[data-wire-panel="${noteId}"][data-wire-port="text"][data-wire-side="out"] .wire-port__dot`)
    const toDot = await centreOf(app, `[data-wire-panel="chart"][data-wire-port="b"][data-wire-side="in"] .wire-port__dot`)
    if (fromDot && toDot) await drag(app, fromDot, toDot)
    const refusal = await R.waitUntil(() => app.js(`document.querySelector('[data-wire-refusal]')?.textContent ?? false`), 3000, 100)
    const stillOne = await app.js(`document.querySelectorAll('g.wire').length`)
    ok('appwire.live.4 dragging the note\'s text output onto the chart\'s b input is refused on the canvas with its reason, and no wire is made',
      typeof refusal === 'string' && /sends text, b takes series/.test(refusal) && stillOne === 1, JSON.stringify({ fromDot, toDot, refusal, stillOne }))
    const refusedShot = await shot(app, 'app-wires-refused.png')

    // appwire.live.5 — undo, the app's own key: the wire is gone from the canvas and from the list.
    await app.js(`document.activeElement?.blur?.(), true`)
    const undoRan = await paletteRun(app, 'Undo canvas change')
    const gone = await R.waitUntil(() => app.js(`document.querySelectorAll('g.wire').length === 0`), 5000, 100)
    const afterUndo = await app.control({ verb: 'wire', op: 'list' })
    const noteStill = await app.js(`!!document.querySelector('[data-note-node="${noteId}"]') && !!document.querySelector('[data-panel-id="chart"]')`)
    ok('appwire.live.5 undo takes the socket-made wire back: no curve on the canvas, tc wire list is empty, the note and the chart stay',
      undoRan && gone && afterUndo.ok === true && (afterUndo.wires ?? []).length === 0 && noteStill === true, JSON.stringify({ undoRan, gone, afterUndo, noteStill }))
    // appwire.live.6 — redo puts it back, and the wire carries the note's next words to the kit.
    const redoRan = await paletteRun(app, 'Redo canvas change')
    const back = await R.waitUntil(() => app.js(`document.querySelectorAll('g.wire').length === 1`), 5000, 100)
    const set = await app.control({ verb: 'plan', line: `note-set ${noteId} 10 20 30 42` })
    let second = null
    const followed = await R.waitUntil(async () => { second = await legend(app); return /a 42(\.0+)?\b/.test(second.value ?? '') }, 8000, 200)
    ok('appwire.live.6 redo puts the wire back, and a change to the note reaches the kit along it (the legend shows a 42)',
      redoRan && back && set.ok === true && followed, JSON.stringify({ redoRan, back, set: set.ok, second }))
    if (wireShot || refusedShot) console.log(`screenshots: ${[wireShot, refusedShot].filter(Boolean).join(', ')}`)
  } finally {
    await app.quit().catch(() => {})
    R.cleanup?.(userData, socket)
  }
}

main().then(() => summary(results), (error) => {
  console.error(error)
  ok('appwire.live.0 the built app launched and answered', false, String(error).slice(0, 600))
  summary(results)
})
