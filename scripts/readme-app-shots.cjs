/* Re-take the README's two desktop-app pictures: docs/assets/screens/command.png
   and docs/assets/screens/wires.png.

   Run with:  npm run build && npm run build:studio && node scripts/readme-app-shots.cjs
   (unset ELECTRON_RUN_AS_NODE first if your shell sets it; on Linux, under
   xvfb-run -a -s "-screen 0 1700x1100x24", with a node-pty that loads.)

   It launches the built app (scripts/lib/real-app.cjs) in the dark theme with
   a scratch profile and a scratch HOME holding empty Fernhill folders, and
   opens eight terminals. Each runs a stand-in named claude, codex or vitest
   that plays one scene from scripts/readme-scenes/: made-up agent output, and
   for three of them a question sent the way the real CLIs send one (OSC 9 or
   777), so the app's own state rules sort them into needs you, working and
   idle. Then:

   - command.png, 1120×700: the Command page, taken once all three busy
     agents read as working.
   - wires.png, 1600×1000: the Agents table wired into the Airspace kit, two
     notes of numbers wired into the Chart kit, and two working agents. Panels
     are moved and wires drawn with the mouse, as a person does, so no wire
     carries the "a script wired" tag.

   The kits are turned on in the scratch profile's kit-switches.json, the way
   the kit checks do: the socket will not turn one on. On Linux the app gets
   SwiftShader flags so WebGL 2 runs without a GPU; a Mac needs none.
   README_SHOTS_DIR changes where the files go. Not a verify suite: it needs a
   display and a build. docs/assets/CAPTURE.md lists every picture's source. */
'use strict'
const cp = require('node:child_process')
const { mkdirSync, writeFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')

if (process.platform === 'linux') {
  // xvfb has no GPU: give the app's Chromium WebGL 2 through SwiftShader.
  const realSpawn = cp.spawn
  cp.spawn = function spawn(bin, args, opts) {
    if (/electron/i.test(String(bin)) && Array.isArray(args)) args = [...args, '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    return realSpawn.call(this, bin, args, opts)
  }
}
const RA = require('./lib/real-app.cjs')

const ROOT = resolve(__dirname, '..')
const OUT = process.env.README_SHOTS_DIR || join(ROOT, 'docs/assets/screens')
const SCENES = join(__dirname, 'readme-scenes')
const SCRATCH = join(tmpdir(), `tc-readme-app-${process.pid}`)
const HOME = join(SCRATCH, 'you')
const BIN = join(SCRATCH, 'bin')
// A socket name past 104 bytes keeps the app off tmux, which would swallow
// the agents' OSC questions before the app saw them.
const NO_TMUX = 'readme-' + 'x'.repeat(120)
const META = 4
const SHIFT = 8
const CTRL = 2

// The stand-in CLI: plays the scene file it is given and ignores the flags the
// app adds for a real agent (a session id, for one).
const SHIM = '#!/bin/sh\nfor a in "$@"; do case "$a" in *.sh) exec /bin/sh "$a";; esac; done\nexec sleep 3600\n'

const AGENTS = [
  { key: 'recipe', bin: 'claude', agent: 'claude-code', scene: 'recipe-export.sh', cwd: '~/fernhill/recipe-export' },
  { key: 'mobile', bin: 'codex', agent: 'codex', scene: 'fernhill-mobile.sh', cwd: '~/fernhill/fernhill-mobile' },
  { key: 'upload', bin: 'codex', agent: 'codex', scene: 'photo-upload.sh', cwd: '~/fernhill/photo-upload' },
  { key: 'web', bin: 'claude', agent: 'claude-code', scene: 'fernhill-web.sh', cwd: '~/fernhill/fernhill-web' },
  { key: 'infra', bin: 'claude', agent: 'claude-code', scene: 'infra.sh', cwd: '~/fernhill/infra' },
  { key: 'vitest', bin: 'vitest', scene: 'vitest.sh', cwd: '~/fernhill/recipe-export' },
  { key: 'docs', bin: 'codex', agent: 'codex', scene: 'fernhill-docs.sh', cwd: '~/fernhill/fernhill-docs' },
  { key: 'copy', bin: 'claude', agent: 'claude-code', scene: 'onboarding-copy.sh', cwd: '~/fernhill/fernhill-mobile' },
]

async function key(app, k, code, modifiers = 0, vk = 0) {
  const base = { modifiers, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }
  await app.page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await app.page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}
async function size(app, width, height) {
  await app.page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await RA.sleep(400)
}
async function shot(app, name) {
  mkdirSync(OUT, { recursive: true })
  const { data } = await app.page.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(OUT, name), Buffer.from(data, 'base64'))
  console.log(`wrote ${join(OUT, name)}`)
}
async function paletteRun(app, words) {
  await app.js(`document.querySelector('.shell__search')?.click(), true`)
  const input = 'input.palette__input:not(.palette__input--ghost)'
  if (!(await RA.waitUntil(() => app.js(`!!document.querySelector('${input}')`), 3000, 50))) return false
  await app.js(`document.querySelector('${input}')?.focus(), true`)
  await app.page.send('Input.insertText', { text: words })
  await RA.sleep(300)
  await key(app, 'Enter', 'Enter', 0, 13)
  return RA.waitUntil(() => app.js(`!document.querySelector('${input}')`), 3000, 50)
}
const mouse = (app, type, p, buttons = 0) => app.page.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1 })
const wheel = (app, x, y, deltaX, deltaY, modifiers = 0) => app.page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX, deltaY, modifiers })
const scale = async (app) => Number(String(await app.js(`document.querySelector('.canvas-hud__readout')?.textContent ?? ''`)).replace('%', '')) / 100
const canvasBox = (app) => app.js(`(() => { const r = document.querySelector('div.canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`)
const boxOf = (app, id) => app.js(`(() => { const n = document.querySelector('[data-panel-id="${id}"]'); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })()`)
const centreOf = (app, selector) => app.js(`(() => { const n = document.querySelector(${JSON.stringify(selector)}); if (!n) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })()`)
// A point on the title bar, near its left so it misses the bar's buttons.
const titleOf = (app, id) => app.js(`(() => { const n = document.querySelector('[data-panel-id="${id}"] .pf__title'); if (!n) return null; const r = n.getBoundingClientRect(); return { x: Math.round(r.left + Math.min(r.width / 2, 40)), y: Math.round(r.top + r.height / 2) } })()`)

/* Zoom with ctrl+wheel around a point until the readout says `target`. */
async function zoomTo(app, target, at) {
  for (let i = 0; i < 60; i += 1) {
    const s = await scale(app)
    if (!(s > 0) || Math.abs(s - target) < 0.006) return s
    await wheel(app, at.x, at.y, 0, Math.max(-25, Math.min(25, -Math.log(target / s) / 0.01)), CTRL)
    await RA.sleep(40)
  }
  return scale(app)
}
async function pan(app, dx, dy) {
  const c = await canvasBox(app)
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 400) || 1
  for (let i = 0; i < steps; i += 1) { await wheel(app, c.x + c.w / 2, c.y + c.h / 2, -dx / steps, -dy / steps); await RA.sleep(30) }
}
async function drag(app, from, to, steps = 14) {
  await mouse(app, 'mouseMoved', from)
  await mouse(app, 'mousePressed', from, 1)
  for (let i = 1; i <= steps; i += 1) {
    await mouse(app, 'mouseMoved', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }, 1)
    await RA.sleep(16)
  }
  await mouse(app, 'mouseReleased', to)
  await RA.sleep(120)
}
/* Move a panel by its title bar so its top left lands on (x, y) in window
   pixels. A panel whose title is off screen is panned into view first. */
async function place(app, id, x, y) {
  const c = await canvasBox(app)
  for (let i = 0; i < 3; i += 1) {
    const b = await boxOf(app, id)
    const t = await titleOf(app, id)
    if (!b || !t) return false
    if (Math.abs(b.x - x) < 3 && Math.abs(b.y - y) < 3) return true
    const inside = t.x > c.x + 10 && t.x < c.x + c.w - 10 && t.y > c.y + 10 && t.y < c.y + c.h - 10
    if (inside) { await drag(app, t, { x: t.x + (x - b.x), y: t.y + (y - b.y) }); continue }
    const sx = Math.round(c.x + c.w / 2 - t.x)
    const sy = Math.round(c.y + c.h / 2 - t.y)
    await pan(app, sx, sy)
    await RA.sleep(200)
    const t2 = await titleOf(app, id)
    const b2 = await boxOf(app, id)
    await drag(app, t2, { x: t2.x + (x + sx - b2.x), y: t2.y + (y + sy - b2.y) })
    await pan(app, -sx, -sy)
    await RA.sleep(200)
  }
  // Snap to the grid can leave it a few pixels off; that is still placed.
  const b = await boxOf(app, id)
  return !!b && Math.abs(b.x - x) < 16 && Math.abs(b.y - y) < 16
}
/* Resize by the south-east handle to (w, h) in window pixels. */
async function resizeTo(app, id, w, h) {
  const p = await centreOf(app, `[data-panel-id="${id}"] .panel__resize--se`)
  const b = await boxOf(app, id)
  if (!p || !b) return false
  await drag(app, p, { x: p.x + (w - b.w), y: p.y + (h - b.h) }, 16)
  return true
}
/* A wire the way a person draws one: from an output's dot to an input's. */
async function wireByHand(app, from, to) {
  const [fp, fport] = from.split('.')
  const [tp, tport] = to.split('.')
  const a = await centreOf(app, `[data-wire-panel="${fp}"][data-wire-port="${fport}"] .wire-port__dot`)
  const b = await centreOf(app, `[data-wire-panel="${tp}"][data-wire-port="${tport}"] .wire-port__dot`)
  if (!a || !b) return false
  await drag(app, a, b, 20)
  return RA.waitUntil(() => app.js(`!!document.querySelector('g.wire[data-wire-from="${from}"][data-wire-to="${to}"]')`), 3000, 100)
}

/* One terminal running a scene, opened the way a saved preset opens one. */
async function agentPanel(app, { bin, scene, cwd, agent }) {
  const presets = async () => (await app.js(`window.canvas.preset.list()`)) || []
  const had = new Set((await presets()).map((r) => r.id))
  const spec = { cwd, command: join(BIN, bin), args: [join(SCENES, scene)], w: 560, h: 330, ...(agent ? { agent } : {}) }
  await app.js(`window.canvas.preset.savePanel(${JSON.stringify(spec)}).then(() => true)`)
  const row = await RA.waitUntil(async () => (await presets()).find((r) => !had.has(r.id)) || false, 5000, 100)
  if (!row) throw new Error('the preset was not saved')
  const ids = () => app.js(`[...document.querySelectorAll('.panel[data-panel-kind="terminal"]')].map((n) => n.getAttribute('data-panel-id'))`)
  const before = new Set(await ids())
  const refused = await app.js(`window.canvas.preset.spawnById(${JSON.stringify(row.id)})`)
  if (refused) throw new Error(`spawn refused: ${refused}`)
  const id = await RA.waitUntil(async () => (await ids()).find((x) => !before.has(x)) || false, 15000, 100)
  if (!id) throw new Error('the panel never reached the canvas')
  return id
}

async function commandShot(app) {
  await size(app, 1120, 700)
  await key(app, 'K', 'KeyK', META | SHIFT, 75)
  const working = '[data-command-lane="working"] [data-command-card]'
  if (!(await RA.waitUntil(() => app.js(`document.querySelectorAll('${working}').length >= 3`), 20000, 100))) throw new Error('the three busy agents never read as working together')
  await shot(app, 'command.png')
  await key(app, 'K', 'KeyK', META | SHIFT, 75)
  await RA.sleep(800)
  if (await app.js(`!!document.querySelector('[data-command-host]')`)) { await key(app, 'Escape', 'Escape', 0, 27); await RA.sleep(600) }
  await size(app, 1600, 1000)
}

async function wiresShot(app, ids) {
  // The off-screen chips and the minimap would sit over the kits.
  await app.js(`Promise.all([window.canvas.settings.set('agent.edgeIndicators', false), window.canvas.settings.set('canvas.minimap', false)]).then(() => true)`)
  await app.js(`document.querySelector('button[aria-label="Fit all"]')?.click(), true`)
  await RA.sleep(1000)
  // New panels land at the middle of the view: move it to bare canvas first.
  await pan(app, 0, -2600)
  await RA.sleep(400)
  await paletteRun(app, 'Agents table')
  const agentsId = await RA.waitUntil(() => app.js(`document.querySelector('[data-agents-panel]')?.getAttribute('data-agents-panel') ?? false`), 5000, 100)
  if (!agentsId) throw new Error('no Agents table')
  const air = await app.control({ verb: 'kit', op: 'add', name: 'airspace' })
  const chart = await app.control({ verb: 'kit', op: 'add', name: 'chart' })
  if (!air.id || !chart.id) throw new Error(`a kit did not open: ${JSON.stringify({ air, chart })}`)
  // Four hours of made-up upload traffic, a point a minute (the chart keeps
  // 240): a slow day curve with noise, and retries that spike once.
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const uploads = Array.from({ length: 240 }, (_, i) => Math.round(62 + 26 * Math.sin(i / 38) + 9 * Math.sin(i / 7.5) + 7 * (rnd() - 0.5)))
  const retries = Array.from({ length: 240 }, (_, i) => Math.round(14 + 5 * Math.sin(i / 21 + 1) + 4 * rnd() + (i > 150 && i < 172 ? 26 * Math.sin(((i - 150) / 22) * Math.PI) : 0)))
  const notes = () => app.js(`[...document.querySelectorAll('[data-note-node]')].map((n) => n.getAttribute('data-note-node'))`)
  await app.control({ verb: 'plan', line: `note-add sticky Uploads a minute, last 4 hours: ${uploads.join(', ')}` })
  const note1 = await RA.waitUntil(async () => (await notes())[0] || false, 5000, 100)
  await app.control({ verb: 'plan', line: `note-add sticky Retries a minute, last 4 hours: ${retries.join(', ')}` })
  const note2 = await RA.waitUntil(async () => (await notes()).find((n) => n !== note1) || false, 5000, 100)
  await app.control({ verb: 'plan', line: `note-tint ${note2} blue` })
  // Navigator and inspector closed: the canvas gets the whole window.
  await key(app, '\\', 'Backslash', META, 220)
  await RA.sleep(400)
  await key(app, '\\', 'Backslash', META | SHIFT, 220)
  await RA.sleep(600)
  const c = await canvasBox(app)
  const s = await zoomTo(app, 0.78, { x: c.x + c.w / 2, y: c.y + c.h / 2 })
  await RA.sleep(400)
  // Where each panel goes, in canvas units at 100%, centred in the window.
  const layout = [
    [agentsId, 0, 36], [air.id, 600, 0], [ids.infra, 1300, 0],
    [note1, 0, 440], [note2, 0, 700], [chart.id, 600, 450], [ids.upload, 1300, 450],
  ]
  const ox = c.x + (c.w - 1860 * s) / 2
  const oy = c.y + (c.h - 922 * s) / 2
  for (const [id, wx, wy] of layout) if (!(await place(app, id, Math.round(ox + wx * s), Math.round(oy + wy * s)))) console.log(`could not place ${id}`)
  await resizeTo(app, chart.id, Math.round(560 * s), Math.round(330 * s))
  await RA.sleep(400)
  const wires = [[`${agentsId}.table`, `${air.id}.agents`], [`${note1}.numbers`, `${chart.id}.a`], [`${note2}.numbers`, `${chart.id}.b`]]
  for (const [from, to] of wires) if (!(await wireByHand(app, from, to))) throw new Error(`could not draw ${from} to ${to}`)
  await app.control({ verb: 'kit', op: 'verb', space: 'chart', name: 'label', words: ['a', 'uploads'] })
  await app.control({ verb: 'kit', op: 'verb', space: 'chart', name: 'label', words: ['b', 'retries'] })
  // One click on bare canvas so no panel stays selected, then the pointer away.
  await key(app, 'Escape', 'Escape', 0, 27)
  const bare = { x: Math.round(ox + 1000 * s), y: Math.round(oy + 412 * s) }
  await mouse(app, 'mouseMoved', bare)
  await mouse(app, 'mousePressed', bare, 1)
  await mouse(app, 'mouseReleased', bare)
  await app.js(`document.activeElement?.blur?.(), window.getSelection()?.removeAllRanges(), true`)
  await mouse(app, 'mouseMoved', { x: c.x + c.w - 4, y: c.y + c.h - 4 })
  // Time for Airspace to settle its camera and the agents to print.
  await RA.sleep(10000)
  await shot(app, 'wires.png')
}

async function main() {
  for (const f of ['recipe-export', 'photo-upload', 'fernhill-web', 'fernhill-mobile', 'fernhill-docs', 'infra']) mkdirSync(join(HOME, 'fernhill', f), { recursive: true })
  mkdirSync(BIN, { recursive: true })
  for (const name of ['claude', 'codex', 'vitest']) writeFileSync(join(BIN, name), SHIM, { mode: 0o755 })
  const userData = RA.scratchUserData('readme')
  writeFileSync(join(userData, 'kit-switches.json'), JSON.stringify({ enabled: ['airspace', 'chart'], granted: { airspace: ['gpu-heavy'], chart: [] } }))
  const app = RA.launchApp({ userData, socket: NO_TMUX, env: { HOME } })
  try {
    await app.ready()
    await app.page.send('Page.enable')
    await size(app, 1600, 1000)
    await RA.waitUntil(() => app.js(`!!document.querySelector('[data-onboard-skip]')`), 4000, 100)
    await app.js(`document.querySelector('[data-onboard-skip]')?.click(), true`)
    await RA.sleep(800)
    await app.js(`document.querySelector('[data-guide-skip]')?.click(), true`)
    await app.js(`window.canvas.settings.set('appearance.theme', 'dark').then(() => true)`)
    const ids = {}
    for (const a of AGENTS) ids[a.key] = await agentPanel(app, a)
    // Long enough for every scene to reach its question or its loop.
    await RA.sleep(9000)
    const asking = await app.js(`document.querySelectorAll('.panel--agent-wants-you').length`)
    if (asking !== 3) throw new Error(`expected 3 agents asking, saw ${asking}: does node-pty load for this Electron?`)
    await commandShot(app)
    await wiresShot(app, ids)
  } catch (error) {
    console.error(String(error && error.stack || error))
    process.exitCode = 1
  } finally {
    await app.quit()
    RA.cleanup(userData, NO_TMUX)
    rmSync(SCRATCH, { recursive: true, force: true })
  }
}
main().catch((error) => { console.error(error); process.exit(1) })
