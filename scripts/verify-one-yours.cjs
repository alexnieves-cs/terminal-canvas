// suite: electron
/* Run with: npm run affected -- scripts/verify-one-yours.cjs, or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-yours.cjs
   M1303. YOUR OWN TERMINALS IN A ROOM: real shells in real ptys, in the app's own registry, drawn by the real room and
   the real screen. What goes wrong silently: a shell that restarts when it is moved, a key that goes to the window
   instead of the program, and a terminal that prints for hours waking the whole room.
   TC_SHOTS=<folder> also writes pictures. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync, writeFileSync } = require('node:fs')
const { app, BrowserWindow, ipcMain } = require('electron')
const pty = require('node-pty')
const ROOT = join(__dirname, '..'), DIR = join(ROOT, 'out', 'verify')
mkdirSync(DIR, { recursive: true })
const { ok, results } = require('./lib/checks.cjs').createChecks()
const eq = (id, got, want) => ok(id, require('node:util').isDeepStrictEqual(got, want), JSON.stringify({ got, want }))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ALIAS = { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
const LOADER = { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' }

buildSync({
  stdin: { resolveDir: ROOT, loader: 'tsx', contents: `
import '@xterm/xterm/css/xterm.css'
import '@renderer/tokens.css'
import '@renderer/styles.css'
import '@renderer/one/one.css'
import React, { Profiler, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createRegistry } from '@renderer/session/session-registry'
import { createSessionFactory } from '@renderer/terminal/session-factory'
import { createRoomsClient } from '@renderer/rooms/rooms-client'
import { makePanel } from '@renderer/panels/panels'
import { makeMove, newRoom, saveRooms } from '@shared/rooms'
import RoomPart from '@renderer/one/room'
import ScreenPart from '@renderer/one/screen'
import { ZoomStage } from '@renderer/one/camera/ZoomStage'
const { ipcRenderer } = require('electron')
const registry = createRegistry({ bridge: { pty: {
  create: (s) => ipcRenderer.invoke('create', s), write: (r) => ipcRenderer.invoke('write', r),
  resize: (r) => ipcRenderer.invoke('resize', r), kill: (r) => ipcRenderer.invoke('kill', r),
  onData: (l) => { ipcRenderer.on('data', (_e, c) => l(c)); return () => {} }, onExit: (l) => { ipcRenderer.on('exit', (_e, c) => l(c)); return () => {} }
} }, factory: createSessionFactory() })
const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }
const query = new URLSearchParams(location.search), unread = query.has('unread'), crew = Array.from({ length: Number(query.get('agents') ?? 0) }, (_, i) => 'a' + i)
let stored = [{ ...must(newRoom({ id: 'web', name: 'Web app', goal: 'Members can take their recipes with them', at: 1 })), ...(unread ? { reviewed: false } : {}) }]
if (unread) stored = must(makeMove(stored, { kind: 'bring', roomId: 'web', panelIds: ['far'] }, { id: 'b', at: 2, by: 'you' }))
if (crew.length > 0) { stored = must(makeMove(stored, { kind: 'bring', roomId: 'web', panelIds: ['far', 'odd'] }, { id: 'b', at: 2, by: 'you' })); for (const id of crew) stored = must(makeMove(stored, { kind: 'hire', roomId: 'web', agentId: 'p:' + id, panelId: id }, { id: 'h' + id, at: 3, by: 'you' })) }
const rooms = createRoomsClient({ list: async () => structuredClone(stored), save: async (_w, save) => { const a = saveRooms(stored, save); if (a.kind === 'saved') stored = a.rooms; return a } }, 'web')
let add = () => {}
const roomIds = ['web'], clear = { top: 186, bottom: 132, screen: 128 }
const shell = (id, title, cwd) => ({ ...makePanel(id, { x: 0, y: 0 }, 1, { cwd, args: [] }), title })
const none = () => () => {}
window.asked = []; window.refuse = null; window.draws = 0; window.strays = []
window.canvas = { spawn: { sheet: async (r) => { asked.push(r); if (window.refuse) return { kind: 'refused', reason: window.refuse }; setTimeout(() => add(shell('n' + asked.length, r.title, r.cwd)), window.slow ?? 60); return { kind: 'spawned' } } },
  settings: { list: async () => [], onChanged: none }, cloud: { list: async () => [], onChanged: none }, room: {}, git: { root: async () => null }, chat: {} }
window.canvas = new Proxy(window.canvas, { get: (t, k) => t[k] ?? new Proxy({}, { get: (_x, n) => (String(n).startsWith('on') ? none : async () => null) }) })
window.registry = registry; window.stored = () => stored; window.panelIds = () => ref.current.map((p) => p.rect.id)
const ref = { current: [] }
function App() {
  const [panels, setPanels] = useState([shell('far', 'Logs', '/tmp'), shell('odd', 'Database', '/usr'), ...crew.map((id, i) => shell(id, 'Agent ' + (i + 1), '/'))])
  const [place, setPlace] = useState({ level: 'room', roomId: 'web' })
  ref.current = panels
  add = (p) => setPanels((was) => [...was, p])
  window.shut = (id) => { void registry.dispose(id); setPanels((was) => was.filter((p) => p.rect.id !== id)) }
  window.go = setPlace; window.place = place
  for (const p of panels) registry.ensure(p.rect.id, { panelId: p.rect.id, ...p.spec })
  const engine = { panels, panelsRef: ref, taskMemberships: [], taskQueue: [], presetRows: [], pendingApprovals: [], workItems: [], workItemsRef: { current: [] }, teammates: [], workspaceId: 'web', workspaceName: 'Web', rooms, registry,
    paletteActions: { closePanel: (id) => { void registry.dispose(id); setPanels((was) => was.filter((p) => p.rect.id !== id)) }, startPanel: () => {}, restartPanel: (id) => { void registry.dispose(id).then(() => { registry.ensure(id, { panelId: id, ...ref.current.find((p) => p.rect.id === id).spec }, { dormant: false }); registry.touch(id); registry.bumpVersion() }) } } }
  const props = { engine, place, go: setPlace, shown: true }
  const part = (p, shown) => p.level === 'room' ? <RoomPart {...props} place={p} shown={shown} /> : <ScreenPart {...props} place={p} shown={shown} />
  if (query.has('camera')) return <div className="one" data-eight data-level={place.level} tabIndex={-1}><main className="one__stage">
    <ZoomStage place={place} go={setPlace} roomIds={roomIds} clear={clear} lightsOf={() => []} nameOf={(p) => p.level} floor={() => <div />} part={part} /></main></div>
  return <div className="one" data-eight data-level={place.level} tabIndex={-1} onKeyDown={(e) => strays.push(e.key)}><main className="one__stage">
    <Profiler id="all" onRender={() => { window.draws += 1 }}>{place.level === 'room' ? <RoomPart {...props} /> : <ScreenPart {...props} />}</Profiler></main></div>
}
document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') ?? 'light'
void rooms.load().then(() => createRoot(document.getElementById('root')).render(<App />))
` },
  outfile: join(DIR, 'one-yours.js'), bundle: true, platform: 'browser', format: 'iife', external: ['electron'], jsx: 'automatic', logLevel: 'silent',
  define: { 'process.env.NODE_ENV': '"development"', 'import.meta.env': '{}' }, loader: LOADER, alias: ALIAS
})
writeFileSync(join(DIR, 'one-yours.html'), '<!doctype html><html><head><meta charset="UTF-8"><link rel="stylesheet" href="one-yours.css"></head><body style="margin:0"><div id="root"></div><script src="one-yours.js"></script></body></html>')

if (process.platform === 'linux') for (const [k, v] of [['enable-unsafe-swiftshader'], ['ignore-gpu-blocklist']]) app.commandLine.appendSwitch(k, v)
app.on('window-all-closed', () => {})
const shells = new Map(), born = [], sizes = []
const ends = []
/** Waits for the shells: one that ends while the program closes takes it down after every check has passed. */
const finish = async (code) => {
  for (const s of shells.values()) try { s.kill() } catch { /* gone */ }
  await Promise.race([Promise.all(ends), new Promise((done) => setTimeout(done, 3000))])
  app.exit(code)
}
setTimeout(() => { console.log('FAIL  yours.watchdog did not finish in 90s'); finish(1) }, 90_000).unref()

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1280, height: 820, useContentSize: true, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } })
  ipcMain.handle('create', (_e, s) => {
    born.push(s.panelId)
    const p = pty.spawn('/bin/sh', [], { cols: s.cols, rows: s.rows, cwd: s.cwd === '~' ? '/' : s.cwd, env: { PATH: process.env.PATH, PS1: '$ ', TERM: 'xterm-256color' } })
    shells.set(s.panelId, p); ends.push(new Promise((done) => p.onExit(done)))
    p.onData((data) => { if (!win.isDestroyed()) win.webContents.send('data', { panelId: s.panelId, data }) })
    p.onExit((e) => { if (!win.isDestroyed()) win.webContents.send('exit', { panelId: s.panelId, exitCode: e.exitCode }) })
    return { panelId: s.panelId, pid: p.pid, command: 'sh', cwd: s.cwd, reattached: false }
  })
  ipcMain.handle('write', (_e, r) => { shells.get(r.panelId)?.write(r.data) })
  ipcMain.handle('resize', (_e, r) => { sizes.push(r.panelId); shells.get(r.panelId)?.resize(r.cols, r.rows) })
  ipcMain.handle('kill', (_e, r) => { shells.get(r.panelId)?.kill() })
  win.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('page:', e.message) })
  win.showInactive()
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
  const until = async (code, what, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await js(`return Boolean(${code})`)) return true; await sleep(40) } throw new Error(`never: ${what}`) }
  const key = (text) => { for (const ch of text) for (const type of ch === '\x1b' ? ['keyDown', 'keyUp'] : ['keyDown', 'char', 'keyUp']) wc.sendInputEvent({ type, keyCode: ch === '\r' ? 'Return' : ch === '\x1b' ? 'Escape' : ch }) }
  const open = async (query = {}) => {
    await win.loadFile(join(DIR, 'one-yours.html'), { query })
    await js(`window.btn = (w, root = document) => [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).startsWith(w)); window.tail = (id) => registry.get(id).handle.tail(20).map((l) => l.text ?? l).join('\\n'); window.tiles = () => [...document.querySelectorAll('.yours__tiles > li')].map((l) => l.querySelector('b').textContent)`)
    await until(`document.querySelector('.yours__add')`, 'the room')
  }
  const shot = async (name) => { if (process.env.TC_SHOTS === undefined) return; await sleep(500); mkdirSync(process.env.TC_SHOTS, { recursive: true }); writeFileSync(join(process.env.TC_SHOTS, `${name}.png`), (await wc.capturePage()).toPNG()) }
  try {
    await open()
    wc.debugger.attach('1.3')
    await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
    win.focus(); wc.focus()
    eq('yours.empty.1 a room with nothing of yours shows two quiet buttons and no empty frame', await js(`return [tiles(), btn('New terminal') !== undefined, btn('Bring one in') !== undefined, document.querySelectorAll('.yours ul').length]`), [[], true, true, 0])
    await shot('empty')

    await js(`btn('Bring one in').click()`)
    await until(`document.querySelector('.yours-bring')`, 'the list')
    const list = await js(`return [...document.querySelectorAll('.yours-bring label span')].map((s) => s.textContent)`)
    await js(`document.querySelectorAll('.yours-bring input').forEach((i) => i.click())`)
    await shot('bring')
    await js(`btn('Bring 2 in').click()`)
    await until(`tiles().length === 2`, 'two tiles')
    await until(`registry.get('far')?.status.kind === 'running' && registry.get('odd')?.status.kind === 'running'`, 'two shells')
    ok('yours.bring.1 your terminals on the canvas come in together, and each shell is started once', list.length === 2 && (await js(`return stored()[0].yours`)).join() === 'far,odd' && born.join() === 'far,odd', JSON.stringify({ list, born }))
    eq('yours.bring.2 the keyboard is on the line that says so, and a tile has no agent\'s letter and no ring', await js(`return [document.activeElement.getAttribute('role'), document.querySelectorAll('.yours .zv-screen, .yours [data-tone], .yours svg').length]`), ['status', 0])

    /* A terminal that prints without stopping. */
    shells.get('far').write('while :; do echo line $((n=n+1)); done\r'); await sleep(900)
    const draws = await js(`window.draws = 0; await new Promise((r) => setTimeout(r, 1500)); return window.draws`)
    // The counter itself is asked too: in a production build React never calls it, and nought would mean nothing.
    const counts = await js(`window.draws = 0; go({ level: 'room', roomId: 'web' }); await new Promise((r) => setTimeout(r, 200)); return window.draws`)
    ok('yours.quiet.1 one that prints without stopping draws its own picture and wakes nothing else in the room', draws === 0 && counts > 0 && /line \d{3}/.test(await js(`return tail('far')`)), `${draws} draws, and ${counts} when something changed`)
    shells.get('far').write('\x03')
    await shot('room')

    /* Full size, and typing. */
    const pid = shells.get('odd').pid, before = sizes.filter((x) => x === 'odd').length
    await js(`document.querySelectorAll('.yours__who > button')[2].click()`)
    await until(`document.querySelector('.yours-full .xterm')`, 'the terminal')
    await until(`document.activeElement.closest('.xterm')`, 'the keyboard in it')
    key('echo yours-$((40+2))\r')
    await until(`tail('odd').includes('yours-42')`, 'the answer')
    await shot('full')
    key('\x1b'); await sleep(100)
    eq('yours.type.1 it takes the keyboard at once, every key of it is the program\'s, Escape too, and no window key hears one', await js(`return strays`), [])
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, modifiers: 4 }); 
    await until(`window.place.level === 'room' && tiles().length === 2`, 'the room again')
    eq('yours.type.2 with ⌘ it is the way out, as the button says, and nobody else hears it', await js(`return strays`), []); await sleep(200)
    ok('yours.same.1 in and out, it is the same program with the same size', shells.get('odd').pid === pid && born.length === 2 && sizes.filter((x) => x === 'odd').length === before, JSON.stringify({ born, sizes, before }))

    /* Shown by something else than a press here, while somebody types. */
    await js(`const f = document.createElement('input'); f.id = 'typing'; document.querySelector('.room').append(f); f.focus()`)
    key('hel'); await js(`go({ level: 'screen', roomId: 'web', panelId: 'odd', outside: true })`)
    await until(`document.querySelector('.yours-full .xterm')`, 'the terminal, shown'); await sleep(600)
    key('echo no-$((40+4))\r'); await sleep(400)
    const shownOnly = await js(`return { ran: tail('odd').includes('no-44'), typed: tail('odd').includes('echo no-'), on: document.activeElement.closest('.xterm') === null }`)
    eq('yours.outside.1 shown from outside it is seen and does not take the keyboard, so that what you were typing does not run in it', shownOnly, { ran: false, typed: false, on: true })
    await js(`document.querySelector('.yours-full .xterm').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`)
    shells.get('odd').kill(); await until(`btn('Start it again') !== undefined && document.activeElement === btn('Start it again')`, 'the keyboard on Start it again, once somebody has pressed in it')
    await js(`btn('Start it again').click()`); await until(`document.activeElement.closest('.xterm')`, 'the keyboard in it again')
    await js(`go({ level: 'room', roomId: 'web' })`); await until(`window.place.level === 'room' && tiles().length === 2`, 'the room'); await js(`go({ level: 'screen', roomId: 'web', panelId: 'odd', outside: true })`)
    await until(`document.querySelector('.yours-full .xterm')`, 'it, shown again'); shells.get('odd').kill(); await until(`btn('Start it again') !== undefined`, 'its end')
    await js(`btn('Start it again').click()`); await until(`document.activeElement.closest('.xterm')`, 'the keyboard in it after a press without a pointer')
    ok('yours.outside.2 once you press in it, it gives and takes the keyboard as any of yours does', true)
    await js(`document.querySelector('#typing')?.remove(); go({ level: 'room', roomId: 'web' }); window.strays?.splice(0)`); await until(`window.place.level === 'room' && tiles().length === 2`, 'the room after that'); await sleep(200)

    /* Out, and back. */
    await js(`btn('Take Database out').click()`)
    await until(`tiles().length === 1`, 'one tile')
    await until(`document.activeElement.getAttribute('role') === 'status'`, 'the keyboard on the line')
    const out = await js(`return { on: document.activeElement.getAttribute('role'), still: panelIds().includes('odd'), run: registry.get('odd').status.kind, free: btn('Bring one in') !== undefined }`)
    await js(`btn('Undo').click()`)
    await until(`tiles().length === 2`, 'it back')
    eq('yours.out.1 taken out it is on the canvas only and goes on, and Undo brings it back', [out, born.length], [{ on: 'status', still: true, run: 'running', free: true }, 4])

    /* New, from the room. */
    await js(`btn('New terminal').click()`)
    await until(`window.place.level === 'screen'`, 'the new one')
    await until(`document.activeElement.closest('.xterm')`, 'the keyboard in the new one')
    eq('yours.new.1 a new one is opened by main like any other, comes into this room, and you are in it', await js(`return [asked[0].presetId, asked[0].title, place.panelId, stored()[0].yours]`), ['shell', 'Terminal', 'n1', ['far', 'odd', 'n1']])
    await js(`document.querySelector('.zv-hud button:last-of-type').click()`)
    await until(`window.place.level === 'room' && tiles().length === 2`, 'the room without it')
    eq('yours.close.1 closed from its screen, it is out of the room\'s list too', await js(`return [stored()[0].yours, panelIds()]`), [['far', 'odd'], ['far', 'odd']])
    await js(`window.refuse = 'That folder is not there'; btn('New terminal').click()`)
    await until(`document.querySelector('.yours__add p')`, 'the reason')
    eq('yours.new.2 refused, it says main\'s reason and nothing came in', await js(`return [document.querySelector('.yours__add p').textContent, stored()[0].yours.length]`), ['That folder is not there', 2])

    await js(`window.refuse = undefined; window.slow = 700; btn('New terminal').click(); await new Promise((r) => setTimeout(r, 50)); go({ level: 'floor' })`)
    await until(`stored()[0].yours.length === 3`, 'the slow one'); await sleep(150)
    eq('yours.new.3 one that comes late is in the room, and does not fetch back somebody who has left', await js(`return [window.place.level, stored()[0].yours.length]`), ['floor', 3])
    const late = await js(`return stored()[0].yours[2]`)
    await js(`go({ level: 'screen', roomId: 'web', panelId: '${late}' })`); await until(`document.querySelector('.yours-full .xterm')`, 'the slow one open')
    await js(`window.shut('${late}')`); await until(`document.querySelector('.yours-full')?.textContent.includes('was closed')`, 'that it was closed')
    await until(`document.activeElement.textContent === 'Back to the room'`, 'the keyboard on the way back')
    ok('yours.close.2 closed somewhere else while it is open, it says so with the keyboard on the way back', true)
    await js(`go({ level: 'room', roomId: 'web' })`); await until(`tiles().length === 2`, 'the room')

    /* It ends by itself. */
    shells.get('odd').write('\x03'); await sleep(200); shells.get('odd').write('echo last-words; exit\r')
    await js(`go({ level: 'screen', roomId: 'web', panelId: 'odd' })`)
    await until(`btn('Start it again')`, 'the way back')
    /* The same while somebody writes outside it. */
    await js(`btn('Start it again').click()`); await until(`document.activeElement.closest('.xterm')`, 'it again')
    await js(`const i = document.createElement('input'); i.id = 'elsewhere'; document.body.append(i); i.focus()`)
    shells.get('odd').write('echo last-words; exit\r'); await until(`btn('Start it again')`, 'its end'); await sleep(100)
    eq('yours.end.3 one that ends while you write elsewhere leaves the keyboard there', await js(`return document.activeElement.id`), 'elsewhere')
    await js(`document.getElementById('elsewhere').remove()`)
    await shot('ended')
    eq('yours.end.2 what it said last is still there to read', await js(`return [tail('odd').includes('last-words'), document.querySelectorAll('.yours-full canvas.zv-picture').length]`), [true, 1])
    await js(`btn('Start it again').click()`)
    await until(`document.activeElement.closest('.xterm')`, 'it again')
    ok('yours.end.1 one that ended says so and starts again where it is, with the keyboard in it', born.filter((x) => x === 'odd').length === 5)

    /* The same through the real camera, which puts the keyboard on the level when it lands. */
    await open({ camera: '1' })
    await js(`btn('Bring one in').click()`); await until(`document.querySelector('.yours-bring')`, 'the list')
    await js(`document.querySelectorAll('.yours-bring input').forEach((i) => i.click()); btn('Bring 2 in').click()`)
    await until(`registry.get('odd')?.status.kind === 'running'`, 'the shells'); await sleep(200)
    await js(`const b = document.querySelectorAll('.yours__who > button')[2]; b.focus(); b.click()`)
    await until(`document.activeElement.closest('.yours-full .xterm')`, 'the keyboard in it after the flight')
    key('echo by-$((20+3)); exit\r')
    await until(`document.activeElement.textContent === 'Start it again'`, 'the keyboard on the way back')
    const typed = await js(`return tail('odd').includes('by-23')`)
    await js(`document.activeElement.click()`)
    await until(`document.activeElement.closest('.yours-full .xterm')`, 'the keyboard in it again')
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, modifiers: 4 })
    await until(`document.activeElement.closest('[data-screen-of="odd"]')`, 'the keyboard on its tile')
    ok('yours.camera.1 flown to, it takes the keyboard, when it ends and starts again too, and on the way out the keyboard is on its tile', typed)

    // Said to the page and not asked of the window: a Mac with a small screen makes the window smaller than it was told, in silence.
    const size = (width, height) => wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    const beside = async () => js(`const t = document.querySelector('.room__team'), b = [...document.querySelectorAll('.room__screen, .yours__tiles > li, .yours__add')].map((x) => x.getBoundingClientRect()); return [t.scrollHeight <= t.clientHeight, t.scrollWidth <= t.clientWidth, b.length, b[4].width * b[4].height < b[0].width * b[0].height]`)
    await size(1280, 820); await open({ agents: '4' }); await sleep(500)
    eq('yours.beside.1 beside four agents everything is in sight without scrolling, and yours is smaller than theirs', await beside(), [true, true, 7, true])
    await shot('agents')
    await size(1024, 680); await sleep(300)
    eq('yours.beside.2 in a small window too', await beside(), [true, true, 7, true])
    await size(560, 820)
    await sleep(300)
    const wide = await js(`const el = document.querySelector('.yours'); return [el.scrollWidth <= el.clientWidth, [...el.querySelectorAll('button')].every((b) => b.getBoundingClientRect().right <= innerWidth)]`)
    eq('yours.narrow.1 in a narrow window nothing sticks out, and the three parts of the room stand under each other', [...wide, await js(`const b = ['.room__side', '.room__team', '.room__talk'].map((q) => document.querySelector(q).getBoundingClientRect()); return b[1].top >= b[0].bottom && b[2].top >= b[1].bottom && document.querySelector('.yours').getBoundingClientRect().bottom <= b[2].top`)], [true, true, true])
    await js(`document.querySelector('.yours').scrollIntoView({ block: 'center' })`)
    await shot('narrow')
    await size(1280, 820)

    // The page before may still be starting a shell. Once it is gone, whatever starts is this page's.
    await win.loadURL('about:blank'); await sleep(400)
    const was = born.length
    await open({ unread: '1', theme: 'dark' }); await sleep(600)
    eq('yours.unread.1 in a room nobody has looked over, one that was not running is not started', [born.slice(was), await js(`return tiles()`)], [[], ['Logs']])
    await shot('unread-dark')
    await open({ theme: 'dark' })
    await js(`btn('Bring one in').click()`); await until(`document.querySelector('.yours-bring')`, 'the list')
    await js(`document.querySelectorAll('.yours-bring input').forEach((i) => i.click()); btn('Bring 2 in').click()`)
    await until(`registry.get('odd')?.status.kind === 'running'`, 'the shells'); shells.get('odd').write('ls /usr\r'); await shot('room-dark')
    await js(`go({ level: 'screen', roomId: 'web', panelId: 'odd' })`); await shot('full-dark')
  } catch (e) { ok('yours.ran', false, e.stack); await shot('failed') }
  const bad = results.filter((r) => !r.pass).length
  console.log(`${results.length - bad}/${results.length} passed`)
  finish(bad === 0 ? 0 : 1)
})
