/* M1120. TAKE OVER A RUNNING PROGRAM, TYPE, HAND IT BACK, LOSE NOTHING.
   A real program in a real pty, printing without stopping and reading its
   keyboard, in the app's own registry and xterm. Its terminal goes from its
   panel to a bigger screen and back four times. It must hear no resize, keep
   every line it printed, and read every command whole. */
// suite: electron
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { writeFileSync, mkdirSync, readFileSync, mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { app, BrowserWindow, ipcMain } = require('electron')
const pty = require('node-pty')

const ROOT = join(__dirname, '..')
const DIR = join(ROOT, 'out', 'verify')
mkdirSync(DIR, { recursive: true })
const { ok, results } = require('./lib/checks.cjs').createChecks()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const TMP = mkdtempSync(join(tmpdir(), 'tc-hands-'))
const LOG = join(TMP, 'log')
writeFileSync(LOG, '')

buildSync({
  stdin: { resolveDir: ROOT, loader: 'tsx', contents: `
import '@xterm/xterm/css/xterm.css'
import React, { useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { createRegistry } from './src/renderer/session/session-registry'
import { createSessionFactory } from './src/renderer/terminal/session-factory'
import { TerminalPanel } from './src/renderer/components/TerminalPanel'
const { ipcRenderer } = require('electron')
const bridge = { pty: {
  create: (s) => ipcRenderer.invoke('create', s), write: (r) => ipcRenderer.invoke('write', r),
  resize: (r) => ipcRenderer.invoke('resize', r), kill: () => Promise.resolve(),
  onData: (l) => { ipcRenderer.on('data', (_e, c) => l(c)); return () => {} }, onExit: () => () => {}
} }
const registry = createRegistry({ bridge, factory: createSessionFactory() })
window.registry = registry
window.flushSync = flushSync
window.measure = (w, h, options = {}) => { const t = createSessionFactory().create('q'); t.configure(options); t.measureIn({ width: w, height: h }); return t.size() }
const none = () => {}
const mount = (id) => registry.attachSlot(id), unmount = (id) => registry.detachSlot(id)
function Canvas() {
  const version = useSyncExternalStore(registry.subscribe, registry.version)
  const [w, setW] = useState(700)
  window.setW = (n) => flushSync(() => setW(n))
  const session = registry.ensure('p', { panelId: 'p', cwd: '/', args: [] })
  return <TerminalPanel session={session} version={version} rect={{ id: 'p', x: 0, y: 0, w, h: 420 }} z={1} selected={false}
    onSelect={none} onFocus={none} onBeginDrag={none} onSlotMount={mount} onSlotUnmount={unmount} onClose={none} onCopy={none} onBeginConnect={none} />
}
createRoot(document.getElementById('canvas')).render(<Canvas />)
registry.ensure('p', { panelId: 'p', cwd: '/', args: [] })
registry.applyTiers({ p: 'live' })
` },
  outfile: join(DIR, 'one-screen-hands.js'), bundle: true, platform: 'browser', format: 'iife', external: ['electron'], jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
  alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
})
buildSync({ entryPoints: [join(ROOT, 'src/renderer/styles.css')], outfile: join(DIR, 'one-screen-hands-app.css'), bundle: true, loader: { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' } })
writeFileSync(join(DIR, 'one-screen-hands.html'), `<!doctype html><html><head><link rel="stylesheet" href="one-screen-hands-app.css"><link rel="stylesheet" href="one-screen-hands.css"></head>
<body style="margin:0"><div id="canvas" style="position:absolute;width:800px;height:500px"></div><div id="screen" style="position:absolute;left:0;top:0;width:1240px;height:740px;background:#fff"></div>
<script src="one-screen-hands.js"></script></body></html>`)

// A panel draws with WebGL, and its cells are another size: without a graphics card, in software.
if (process.platform === 'linux') for (const [k, v] of [['enable-unsafe-swiftshader'], ['use-gl', 'angle'], ['use-angle', 'swiftshader'], ['ignore-gpu-blocklist']]) app.commandLine.appendSwitch(k, v)
app.on('window-all-closed', () => {})
let child = null
const finish = (code) => { try { child?.kill() } catch { /* gone */ } rmSync(TMP, { recursive: true, force: true }); app.exit(code) }
setTimeout(() => { console.log('FAIL hands.watchdog the suite did not finish in 90s'); finish(1) }, 90_000).unref()

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } })
  const resizes = []
  let out = ''
  ipcMain.handle('create', (_e, s) => {
    child = pty.spawn(process.execPath, [join(__dirname, 'one-screen-program.cjs'), LOG], { cols: s.cols, rows: s.rows, cwd: ROOT, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', TERM: 'xterm-256color' } })
    child.onData((data) => { out += data; if (!win.isDestroyed()) win.webContents.send('data', { panelId: 'p', data }) })
    return { panelId: 'p', pid: child.pid, command: 'program', cwd: '/', reattached: false }
  })
  ipcMain.handle('write', (_e, r) => { child.write(r.data) })
  ipcMain.handle('resize', (_e, r) => { resizes.push([r.cols, r.rows]); child.resize(r.cols, r.rows) })
  const errors = []
  win.webContents.on('console-message', (e) => { if (e.level === 'error') { errors.push(e.message); console.log('page:', e.message) } })
  await win.loadFile(join(DIR, 'one-screen-hands.html'))
  win.showInactive()
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`)
  const log = () => readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const until = async (fn, ms = 10_000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await fn()) return true; await sleep(50) } return false }
  const key = (text) => { for (const ch of text) for (const type of ['keyDown', 'char', 'keyUp']) win.webContents.sendInputEvent({ type, keyCode: ch === '\r' ? 'Return' : ch }) }

  ok('hands.start.1 the program started in its panel', await until(() => log().some((l) => l.started) && out.includes('L000050')))
  const grid = await run('return registry.get("p").handle.size()')
  const started = log().find((l) => l.started)?.started
  ok('hands.start.2 with the panel\'s grid', started?.[0] === grid.cols && started?.[1] === grid.rows, JSON.stringify([started, grid]))

  const away = await run('return measure(700, 420)')
  ok('hands.start.3 one measured out of sight gets the very grid its panel would give it, so its panel never resizes it', away.cols === grid.cols && away.rows === grid.rows, JSON.stringify([away, grid]))
  const sizes = [[1200, 700], [700, 420], [600, 300], [700, 420, 17], [700, 420]]
  const inOne = [], alone = []
  for (const [w, h, fontSize] of sizes) inOne.push(await run(`return measure(${w}, ${h}, ${JSON.stringify(fontSize ? { fontSize } : {})})`))
  for (const [w, h, fontSize] of sizes) { await sleep(1100); alone.push(await run(`return measure(${w}, ${h}, ${JSON.stringify(fontSize ? { fontSize } : {})})`)) }
  ok('hands.start.4 many measured together, wide before narrow and in other letters, each get what they would get alone', JSON.stringify(inOne) === JSON.stringify(alone) && inOne[1].cols === grid.cols && inOne[3].cols < grid.cols, JSON.stringify({ inOne, alone }))
  // Twenty sizes are twenty contexts, and a window has sixteen: the panel's own must not be the one that goes.
  const drawing = await run(`const c = [...document.querySelectorAll('#canvas canvas')].map((x) => x.getContext('webgl2')).filter(Boolean); for (let i = 0; i < 20; i++) measure(500 + i * 9, 300); await sleep(300); return { had: c.length, lost: c.filter((g) => g.isContextLost()).length }`)
  ok('hands.start.5 and measuring takes no context away from a panel that draws with one', drawing.had > 0 && drawing.lost === 0, JSON.stringify(drawing))

  // Out to the screen, watched, taken over, typed into, and given back half way through a word.
  const lend = () => run('window.back = registry.lend("p", document.getElementById("screen")); await new Promise((r) => setTimeout(r, 300))')
  const box = () => run(`const s = document.querySelector('#screen .xterm-screen'), h = document.getElementById('screen'); return s && { w: s.offsetWidth, h: s.offsetHeight, W: h.clientWidth, H: h.clientHeight, size: registry.get('p').handle.size(), card: document.querySelector('#canvas .panel__slot') === null }`)
  await lend()
  const shown = await box()
  ok('hands.lend.1 the one terminal is on the screen and its panel draws a card', shown !== null && shown.card, JSON.stringify(shown))
  ok('hands.lend.2 its letters grew to fill the screen, and its grid is the same', shown.w > 900 || shown.h > 600 ? shown.w <= shown.W && shown.h <= shown.H && shown.size.cols === grid.cols && shown.size.rows === grid.rows : false, JSON.stringify(shown))
  await run('document.querySelector("#screen textarea").focus()')
  key('nobody\r'); await sleep(200)
  ok('hands.watch.1 keys pressed while only watching reach nobody', !log().some((l) => 'line' in l))
  await run('registry.hold("p"); registry.get("p").handle.focus()')
  await run('registry.get("p").handle.paste("<waits>")')
  key('first half ')
  await sleep(250)
  // The hardest moment to move it: in the middle of a word, with output pouring in.
  await run('window.back()'); await sleep(300)
  await run('document.querySelector("#canvas textarea").focus()')
  key('second half'); await sleep(100)
  // It never stops printing, so what waits goes in once it has been up five seconds.
  ok('hands.ready.1 a program that never goes quiet is ready all the same', await until(() => run('return registry.ready("p")')))
  await lend()
  await run('registry.get("p").handle.focus()')
  key('\r')
  ok('hands.type.1 a command typed across three screens arrives whole, and nothing got into it', await until(() => log().some((l) => l.line === 'first half second half')), JSON.stringify(log()))
  const released = await run('return registry.release("p")')
  await until(() => run('return registry.waiting("p") === 0'))
  ok('hands.release.1 what waited goes in after it, and is on the line until somebody sends it', released.kind === 'released' && await run('return registry.tell("p", "told")') === 'half-typed')
  await run('registry.hold("p"); registry.get("p").handle.focus()'); key('\r')
  await until(() => log().some((l) => l.line === '<waits>'))
  await run('registry.release("p"); registry.tell("p", "told")')
  ok('hands.release.2 then the next message, on a line of its own', await until(() => log().some((l) => l.line === 'told')) && log().some((l) => l.line === '<waits>'), JSON.stringify(log()))

  // Back and forth, once in one breath so React never sees the panel without it.
  await run('window.back()'); await sleep(200)
  await run('flushSync(() => { const b = registry.lend("p", document.getElementById("screen")); b() })'); await sleep(300)
  ok('hands.back.1 lent and returned in one breath, it is in its panel again', await run('return document.querySelector("#canvas .panel__slot .xterm") !== null'))
  await run('registry.setFontSizes({ global: 13, overrides: {} })')
  await lend(); await run('window.back()'); await sleep(300)

  ok('hands.resize.1 the program was never told of a resize', resizes.length === 0 && !log().some((l) => l.resized), JSON.stringify([resizes, log().filter((l) => l.resized)]))

  const widths = []
  for (const w of [1100, 340, 700]) { await run(`setW(${w}); registry.refit('p')`); await sleep(300); widths.push(await run('const s = document.querySelector("#canvas .panel__slot"); return { cols: registry.get("p").handle.size().cols, over: Math.round(s.querySelector(".xterm-screen").getBoundingClientRect().right - s.getBoundingClientRect().right) }')) }
  const after = await run('return [measure(1100, 420).cols, measure(340, 420).cols, measure(700, 420).cols]')
  ok('hands.narrow.1 a panel made narrow gets fewer columns at once, and its lines are not cut off', widths.every((x, i) => x.over <= 0 && x.cols === after[i]), JSON.stringify([widths, after]))
  ok('hands.page.1 nothing went wrong in the page', errors.length === 0, errors[0])
  const back = await run('return { font: document.querySelector("#canvas .xterm-screen").offsetWidth, size: registry.get("p").handle.size(), w: document.querySelector("#canvas .panel__slot").clientWidth }')
  ok('hands.back.2 at its own letter size', back.font <= back.w && back.font > back.w * 0.85 && back.size.cols === grid.cols && back.size.rows === grid.rows, JSON.stringify(back))

  await run('registry.tell("p", "stop")')
  await until(() => /END\d+/.test(out)); await sleep(300)
  const text = await run('return registry.get("p").handle.serialize()')
  const printed = [...out.matchAll(/L(\d{6})/g)].map((m) => Number(m[1]))
  const kept = [...text.matchAll(/L(\d{6})/g)].map((m) => Number(m[1]))
  const whole = (list) => list.length > 0 && list.every((n, i) => i === 0 || n === list[i - 1] + 1)
  ok('hands.lines.1 every line it printed is in the scrollback, in order, none twice', whole(printed) && whole(kept) && kept[0] === 1 && kept.length === printed.length, `printed ${printed.length}, kept ${kept.length}, from ${kept[0]}`)

  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  finish(failed.length === 0 ? 0 : 1)
}).catch((e) => { console.log('FAIL hands.crash', e); finish(1) })
