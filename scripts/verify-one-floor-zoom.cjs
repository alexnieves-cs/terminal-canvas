// suite: electron
/* M1102. The One zoom window over the REAL app, driven the way a hand drives it:
   the floor says what the rooms record, a wheel, a pinch, a slide and the keys
   move between the levels, a flight can be stopped and comes back exactly, no
   depth is ever blank, and at rest a level is drawn at exactly its true size.
   Run with: npm run build, then this file under Electron. */
let runPanelsSuite
try { ({ runPanelsSuite } = require('./panels-harness.cjs')) } catch (error) { console.error('FAIL  harness failed to load:', error); process.exit(1) }
const { app, ipcMain } = require('electron')
// Linux smooths letters in colour, and only where nothing lies under them. The Mac does not (tokens.css asks for plain grey), and two pictures are compared here.
app.commandLine.appendSwitch('disable-lcd-text')
const { join } = require('node:path')
const { mkdirSync, writeFileSync } = require('node:fs')
const { buildSync } = require('esbuild')
const { roomScene } = require('./one-floor-scene.cjs')

const ROOT = join(__dirname, '..')
const load = (entry) => {
  const { outputFiles } = buildSync({ entryPoints: [join(ROOT, entry)], bundle: true, write: false, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
  return mod.exports
}
const rooms = load('src/shared/rooms/index.ts')
const WATCHDOG_MS = 120000
const SHOTS = process.env.TC_ONE_SHOTS

runPanelsSuite('floorzoom', WATCHDOG_MS, async (ctx) => {
  const { IPC_EVENTS, requestFromRendererWith, attachPtyLifecycle, ok, ptyManager, settle, sleep, waitUntil, wc, win } = ctx
  attachPtyLifecycle(win, () => ptyManager.detachAll())
  win.showInactive()
  // A window behind another is drawn once a second, and every flight below would be over in one frame.
  wc.setBackgroundThrottling(false)
  const js = (code) => wc.executeJavaScript(code)
  const shot = async (name) => { if (SHOTS === undefined) return; mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, `${name}.png`), (await wc.capturePage()).toPNG()) }

  const names = ['Ada', 'Bram', 'Cleo', 'Dov', 'Edda', 'Finn', 'Gala', 'Hugo']
  const ids = []
  for (const title of names) {
    const had = await js(`window.__m4aSessions().map((s) => s.id)`)
    wc.send(IPC_EVENTS.PRESET_SPAWN, { command: '/bin/cat', cwd: require('node:os').tmpdir(), args: [], title, focus: false })
    ids.push(await waitUntil(async () => (await js(`window.__m4aSessions().map((s) => s.id)`)).find((id) => !had.includes(id)) ?? null, 8000))
  }
  await settle()
  const tasks = []
  for (const title of ['Export recipes to CSV', 'Say when a plan expires', 'Stop the double charge on retry']) {
    const r = await requestFromRendererWith(wc, IPC_EVENTS.BOARD_ADD, { op: 'add', title }, null, 4000)
    if (r?.kind === 'ok') tasks.push(r.id)
  }
  ok('zoom.setup.1 eight agents and three tasks are really in the app', ids.length === 8 && tasks.length === 3, JSON.stringify(tasks))
  const scene = roomScene(rooms, ids, tasks)
  let stored = scene.rooms
  for (const c of ['room:list', 'room:save']) ipcMain.removeHandler(c)
  ipcMain.handle('room:list', () => stored)
  ipcMain.handle('room:save', (_e, _w, save) => { const r = rooms.saveRooms(stored, save); if (r.kind === 'saved') stored = r.rooms; return r })
  ids.forEach((id, i) => wc.send(IPC_EVENTS.AGENT_STATE, { panelId: id, state: i === 5 ? 'wants-you' : i === 7 ? 'idle' : 'busy' }))
  const media = async (value) => { if (!wc.debugger.isAttached()) wc.debugger.attach('1.3'); await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] }) }
  // The CI Mac asks for less motion: every flight below would be a jump there.
  await media('no-preference')

  // A picture of the canvas, asked for in the current app and refused once this window is over it: its toast must work here.
  let refusePicture = () => {}
  ipcMain.removeHandler('export:canvas-png')
  ipcMain.handle('export:canvas-png', () => new Promise((done) => { refusePicture = () => done({ kind: 'failed', reason: 'the disk is full' }) }))
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }))`)
  await waitUntil(() => js(`document.querySelector('.palette__input') !== null`), 2000)
  const asked = await js(`(() => { const r = document.querySelector('[data-command-id="canvas.export-png"]'); r?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); return r != null })()`)
  await js(`window.canvas.settings.set('labs.oneZoom', true)`)
  wc.send(IPC_EVENTS.SETTINGS_CHANGED, 'labs.oneZoom')
  await waitUntil(() => js(`document.querySelectorAll('.one-floor__card').length > 0`), 8000)

  // In the page: what is at rest, a wheel as a hand sends it, and a watch on every painted frame.
  await js(`window.__one = {
    stage: () => document.querySelector('.one-stage'),
    layers: () => [...document.querySelectorAll('.one-layer')].map((l) => { const r = l.getBoundingClientRect(); return { level: l.dataset.oneLevel, name: l.getAttribute('aria-label'), here: l.hasAttribute('data-here'), inert: l.inert, transform: l.style.transform, seen: ((o) => o <= 0.001 ? 0 : o)(Number(getComputedStyle(l).opacity)), x: r.x, y: r.y, w: r.width, h: r.height } }),
    at: () => { const h = window.__one.layers().find((l) => l.here); return { ...h, moving: window.__one.stage().hasAttribute('data-moving') } },
    wheel: (sel, deltaY, more = {}) => { const el = document.querySelector(sel), r = el.getBoundingClientRect(); el.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true, ...more })) },
    watch: () => { const seen = []; window.__one.born = null; const added = new MutationObserver(() => { const r = window.__one.layers().find((l) => l.level === 'room'); if (r !== undefined && window.__one.born === null) window.__one.born = { seen: r.seen, w: r.w } }); added.observe(document.querySelector('.one-stage'), { childList: true, subtree: true }); let on = true; const step = () => { if (!on) return; seen.push(window.__one.layers().map((l) => ({ level: l.level, seen: l.seen, w: l.w }))); requestAnimationFrame(step) }; step(); window.__one.stop = () => { on = false; added.disconnect(); return seen } }
  }; 0`)
  const at = () => js(`window.__one.at()`)
  const rest = async (level, name) => (await waitUntil(async () => { const a = await at(); return a.level === level && !a.moving && (name === undefined || a.name === name) ? a : null }, 6000)) ?? { ...(await at()), missed: true }
  const { w: W, h: H } = await js(`(() => { const r = window.__one.stage().getBoundingClientRect(); return { w: r.width, h: r.height } })()`)
  const exact = (a) => a.missed !== true && a.transform === 'none' && a.seen === 1 && a.x === 0 && a.y === 0 && a.w === W && a.h === H
  const press = (key, more = {}) => js(`(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify({ key, bubbles: true, cancelable: true, ...more })}))`)
  const focused = () => js(`(() => { const e = document.activeElement; return e?.closest('[data-room-card]')?.dataset.roomCard ?? e?.closest('[data-screen-of]')?.dataset.screenOf ?? e?.dataset?.oneLevel ?? e?.className ?? null })()`)

  // ── The app's toasts ──
  refusePicture()
  await waitUntil(() => js(`document.querySelector('[data-sonner-toast] [data-close-button]') !== null`), 3000)
  // It slides up into place: measured once that is over. Two looks at the same height are not enough: a slow machine paints nothing between them.
  await waitUntil(() => js(`(() => { const t = document.querySelector('[data-sonner-toast]'); return t !== null && t.dataset.mounted === 'true' && t.getAnimations().length === 0 })()`), 6000)
  const toast = await js(`(() => { const t = document.querySelector('[data-sonner-toast]'); if (!t) return null; const c = t.querySelector('[data-close-button]').getBoundingClientRect(), r = t.getBoundingClientRect(); const x = c.x + c.width / 2, y = c.y + c.height / 2; return { x, y, bottom: r.bottom, h: innerHeight, onTop: t.contains(document.elementFromPoint(x, y)), inert: t.closest('[inert]') !== null, bar: document.querySelector('.lead .z8-prompt, .lead form')?.getBoundingClientRect().top ?? null } })()`)
  await shot('0-toast')
  if (toast !== null) for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: Math.round(toast.x), y: Math.round(toast.y), button: 'left', clickCount: 1 })
  const closed = await waitUntil(() => js(`document.querySelector('[data-sonner-toast]') === null`), 2000)
  ok('zoom.toast.1 a toast of the app is over this window, clear of the prompt bar, and its close button closes it', asked && toast !== null && toast.onTop && !toast.inert && closed === true && (toast.bar === null || toast.bottom <= toast.bar), JSON.stringify({ asked, toast, closed }))

  // ── The floor ──
  await sleep(500)
  await shot('1-floor')
  const labels = () => js(`[...document.querySelectorAll('.one-floor__card')].map((c) => c.getAttribute('aria-label'))`)
  // The room lane's runner is running here. These agents are plain terminals, which it cannot hand work to, and it says so: the floor must say it too.
  await waitUntil(async () => (await labels())[0]?.includes('cannot go on'), 5000)
  const said = await labels()
  ok('zoom.floor.1 each room is one button that says who is in it, what waits and what happened last, from the records', said.length === 3
    && said[0].startsWith('Web app: 3 agents, 1 thing waits for you, 0 of 2 accepted. “Export recipes to CSV” cannot go on. ')
    && said[1] === 'Payments: 3 agents, 2 things wait for you, 0 of 1 accepted. “Stop the double charge on retry” cannot go on. The test needs a clean database', JSON.stringify(said))
  const list = await js(`[...document.querySelectorAll('.one-floor__room .one-unseen li')].map((l) => l.textContent)`)
  ok('zoom.floor.2 a screen reader gets a plain list of every agent and its state', list.length === 8 && list[0] === 'Ada, working' && list[5] === 'Finn, needs you' && list[7] === 'Hugo, idle', JSON.stringify(list))
  const spills = await js(`[...document.querySelectorAll('.one-floor__card, .one-floor__crew')].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.className + ' ' + e.textContent.slice(0, 40))`)
  const amber = await js(`({ cards: [...document.querySelectorAll('.one-floor__card[data-needs-you]')].map((c) => c.closest('[data-room-card]').dataset.roomCard), top: document.querySelector('.one-floor__head').textContent })`)
  ok('zoom.floor.4 an agent whose own terminal says it needs you counts in the headline', amber.top.includes('3 things need you') && amber.cards.includes('pay'), JSON.stringify(amber))
  ok('zoom.floor.3 nothing in a card spills out of it', spills.length === 0, JSON.stringify(spills))

  // ── A press flies in, and no frame is blank ──
  await js(`window.__one.watch(); document.querySelector('[data-room-card="web"] .one-floor__card').focus(); document.querySelector('[data-room-card="web"] .one-floor__card').click()`)
  await sleep(330); await shot('2-between')
  const room = await rest('room', 'Web app')
  const frames = await js(`window.__one.stop()`)
  // A slow machine paints too few frames of a flight to say anything: it flies again, and every frame of every flight counts.
  let most = frames.length
  // The first flight, unless it had too few frames to show growing: a room that jumps the first time it is opened, and never again, is a fault. Asked at the
  // moment the room is put in the page, not on the next painted frame: a busy Mac paints that one when it can be seen already.
  const born = await js(`window.__one.born`), first = [...frames], growing = (fs) => fs.some((f) => { const r = f.find((l) => l.level === 'room'); return r !== undefined && r.seen > 0.1 && r.w < W * 0.9 })
  for (let i = 0; i < 4 && most <= 12; i += 1) {
    await press('0', { metaKey: true }); await rest('floor')
    await js(`window.__one.watch(); document.querySelector('[data-room-card="web"] .one-floor__card').click()`); await rest('room', 'Web app')
    const more = await js(`window.__one.stop()`)
    most = Math.max(most, more.length); frames.push(...more)
  }
  const thin = frames.map((f) => Math.max(...f.map((l) => l.seen)))
  ok('zoom.in.1 pressing a room flies to it, and it rests at exactly its true size', exact(room), JSON.stringify(room))
  ok('zoom.in.2 on every painted frame of the way one level or the other is solid', most > 12 && Math.min(...thin) > 0.85, `${most} frames, thinnest ${Math.min(...thin)}`)
  ok('zoom.in.3 the room is in the page before the first moment it can be seen, small and growing', born !== null && born.seen === 0 && born.w < W * 0.9 && growing(first.length > 12 ? first : frames), JSON.stringify({ born, frames: first.length }))
  ok('zoom.in.4 the floor is neither read out nor reached by Tab while you are in a room', await js(`window.__one.layers().find((l) => l.level === 'floor').inert`))
  ok('zoom.in.5 the keyboard went in too', (await focused()) === 'room', await focused())
  await shot('3-room')

  // ── Back, and exactly back ──
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true }))`)
  await sleep(100)
  ok('zoom.keys.0 Escape that puts away a half-written character does not leave the room', (await at()).level === 'room')
  await press('Escape')
  const floor = await rest('floor')
  ok('zoom.out.1 Escape goes out, to exactly where the floor was', exact(floor), JSON.stringify(floor))
  ok('zoom.out.2 the keyboard is back on the room you came from', (await focused()) === 'web', await focused())
  ok('zoom.out.3 the room that was left is gone from the page', await waitUntil(() => js(`window.__one.layers().length === 1`), 2000))

  // ── Stopped on the way ──
  await js(`document.querySelector('[data-room-card="api"] .one-floor__card').click()`)
  await sleep(300)
  const half = await js(`window.__one.layers()`)
  await press('Escape')
  const back = await rest('floor')
  ok('zoom.stop.1 a flight stopped halfway turns round, and ends exactly where it began', half.find((l) => l.level === 'floor').transform.includes('scale') && exact(back), JSON.stringify({ half: half.map((l) => l.transform), back }))
  await js(`document.querySelector('[data-room-card="api"] .one-floor__card').click()`)
  await sleep(120)
  for (let i = 0; i < 6; i += 1) { await press(i % 2 === 0 ? 'Escape' : '+'); await sleep(60) }
  await press('Escape')
  ok('zoom.stop.2 six changes of mind in a row still end at rest and exact', exact(await rest('floor')), JSON.stringify(await at()))

  // ── The wheel and the pinch ──
  for (let i = 0; i < 6; i += 1) { await js(`window.__one.wheel('[data-room-card="pay"]', -60)`); await sleep(16) }
  ok('zoom.wheel.1 zooming in over a room goes to that room', exact(await rest('room', 'Payments')), JSON.stringify(await at()))
  for (let i = 0; i < 6; i += 1) { await js(`window.__one.wheel('.one-layer[data-here]', 60)`); await sleep(16) }
  ok('zoom.wheel.2 and back out to the floor', exact(await rest('floor')), JSON.stringify(await at()))
  await js(`window.__one.wheel('[data-room-card="api"]', -10)`)
  await sleep(40)
  ok('zoom.wheel.3 a nudge moves the picture', (await js(`window.__one.layers().find((l) => l.level === 'floor').transform`)).includes('scale'))
  ok('zoom.wheel.4 and goes back when it is let go', exact(await rest('floor')), JSON.stringify(await at()))
  for (let i = 0; i < 6; i += 1) { await js(`window.__one.wheel('[data-room-card="api"]', -14, { ctrlKey: true })`); await sleep(16) }
  ok('zoom.pinch.1 a pinch does the same', exact(await rest('room', 'Search API')), JSON.stringify(await at()))

  // ── Sideways ──
  const drag = async (dx) => {
    const y = Math.round(H * 0.7), from = Math.round(W / 2 - dx / 2)
    wc.sendInputEvent({ type: 'mouseDown', x: from, y, button: 'left', clickCount: 1 })
    for (let i = 1; i <= 8; i += 1) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(from + (dx * i) / 8), y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(16) }
    wc.sendInputEvent({ type: 'mouseUp', x: from + dx, y, button: 'left', clickCount: 1 })
  }
  await drag(Math.round(W * 0.8))
  ok('zoom.slide.1 a room dragged most of the way aside brings in the one beside it', exact(await rest('room', 'Payments')), JSON.stringify(await at()))
  // Held, not let go: the room at the far edge must be there already.
  const y = Math.round(H * 0.7), x0 = Math.round(W * 0.95)
  wc.sendInputEvent({ type: 'mouseDown', x: x0, y, button: 'left', clickCount: 1 })
  for (let i = 1; i <= 10; i += 1) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(x0 - (W * 0.7 * i) / 10), y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(20) }
  await sleep(500)
  const held = await js(`window.__one.layers()`)
  await shot('5-aside')
  for (let i = 10; i >= 0; i -= 1) { wc.sendInputEvent({ type: 'mouseMove', x: Math.round(x0 - (W * 0.7 * i) / 10), y, button: 'left', modifiers: ['leftButtonDown'] }); await sleep(10) }
  wc.sendInputEvent({ type: 'mouseUp', x: x0, y, button: 'left', clickCount: 1 })
  ok('zoom.slide.3 while a room is held aside the next one is already there', held.some((l) => l.name === 'Search API' && l.seen === 1 && l.x > 0 && l.x < W * 0.5) && exact(await rest('room', 'Payments')), JSON.stringify(held.map((l) => [l.name, l.seen, Math.round(l.x)])))
  await drag(40)
  await sleep(100)
  ok('zoom.slide.2 a small drag comes back', exact(await rest('room', 'Payments')), JSON.stringify(await at()))

  // ── A screen, from its tile ──
  // Edda's own small screen, by her panel: the room has several, and the first of them is somebody else's.
  const edda = `[data-screen-of="${ids[4]}"]`, tile = () => waitUntil(() => js(`document.querySelector('${edda}') !== null`), 4000)
  await tile()
  for (let i = 0; i < 6; i += 1) { await js(`window.__one.wheel('${edda}', -60)`); await sleep(16); if (i === 3) await js(`window.__grow = window.__one.layers().find((l) => l.level === 'screen')`) }
  const screen = await rest('screen', 'Edda')
  const grow = await js(`window.__grow`)
  ok('zoom.screen.1 zooming in over an agent’s small screen goes to that screen, at its true size', exact(screen), JSON.stringify(screen))
  ok('zoom.screen.2 it grew out of the small one', grow != null && grow.x > 100 && grow.w < W, JSON.stringify(grow))
  await press('Escape')
  ok('zoom.screen.3 Escape goes out one level, to the room', exact(await rest('room', 'Payments')), JSON.stringify(await at()))
  ok('zoom.screen.4 and the keyboard to the small screen', (await focused()) === ids[4] && await js(`document.activeElement.matches('.room__who > button:not([aria-label])')`), await js(`document.activeElement.outerHTML.slice(0, 200)`))
  await press('+')
  ok('zoom.screen.5 + goes in to what has the keyboard', exact(await rest('screen', 'Edda')))
  // A push that has not been let go, and then a key: the key has the last word.
  for (const [n, key, more, level] of [[6, 'Escape', {}, 'floor'], [2, 'Escape', {}, 'floor'], [8, '0', { metaKey: true }, 'floor']]) {
    await press('0', { metaKey: true }); await rest('floor')
    await js(`document.querySelector('[data-room-card="pay"] .one-floor__card').click()`); await rest('room', 'Payments'); await tile()
    for (let i = 0; i < n; i += 1) { await js(`window.__one.wheel('${edda}', -60)`); await sleep(16) }
    await press(key, more); await sleep(1600)
    ok(`zoom.word.${n} ${n} steps of the wheel towards a screen and then ${key} ends where the key says`, exact(await rest(level)), JSON.stringify(await at()))
  }
  await js(`document.querySelector('[data-room-card="pay"] .one-floor__card').click()`); await rest('room', 'Payments'); await tile()
  await js(`document.querySelector('${edda} button').focus()`); await press('+'); await rest('screen', 'Edda')
  await press('0', { metaKey: true })
  ok('zoom.screen.6 ⌘0 goes all the way out', exact(await rest('floor')), JSON.stringify(await at()))

  // ── In an agent's own terminal ──
  const inTerminal = async () => {
    await js(`document.querySelector('[data-room-card="pay"] .one-floor__card').click()`); await rest('room', 'Payments')
    await tile()
    await js(`document.querySelector('${edda} button').focus()`); await press('+'); await rest('screen', 'Edda')
    return waitUntil(() => js(`(() => { const t = document.querySelector('.one-layer[data-here] .xterm textarea'); if (!t) return false; t.focus(); return document.activeElement === t })()`), 4000)
  }
  const watching = await inTerminal()
  await press('Escape')
  ok('zoom.terminal.1 in a terminal you only watch, Escape goes out: nothing else would hear it', watching === true && exact(await rest('room', 'Payments')), JSON.stringify({ watching, at: await at() }))
  await press('0', { metaKey: true }); await rest('floor')
  await inTerminal()
  const free = await js(`[...document.querySelectorAll('.one-layer[data-here] button')].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent, [0.1, 0.5, 0.9].every((k) => b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * k)))] })`)
  await shot('6-screen')
  ok('zoom.terminal.0 no button of the screen is under the prompt bar or the levels', free.some(([t]) => t === 'Take over') && free.every(([, clear]) => clear), JSON.stringify(free))
  const draft = (words) => js(`(() => { const t = document.querySelector('.lead textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify('')} + ${JSON.stringify(words)}); t.dispatchEvent(new Event('input', { bubbles: true })) })()`)
  const cells = () => js(`(() => { const t = document.querySelector('.one-layer[data-here] .zv-term'); return [t.clientWidth, t.clientHeight].join() })()`)
  const cellsBefore = await cells()
  // What the Mac's terminal has and a machine without a graphics card has not: a layer of its own over the letters.
  await js(`document.querySelector('.one-layer[data-here] .xterm-screen').insertAdjacentHTML('beforeend', '<i data-stand-in style="position:absolute;inset:0;z-index:2"></i>')`)
  await draft('one\ntwo\nthree\nfour\nfive')
  await sleep(400)
  const tall = await js(`(() => { const b = [...document.querySelectorAll('.one-layer[data-here] button')].find((x) => x.textContent === 'Take over'), r = b.getBoundingClientRect(); return { free: [0.1, 0.5, 0.9].every((k) => b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * k))), top: r.top, bar: document.querySelector('.lead .z8-prompt').getBoundingClientRect().top, window: [innerWidth, innerHeight], over: [0.1, 0.5, 0.9].map((k) => { const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height * k); return e === null ? null : e.tagName + '.' + e.className }), lead: [...document.querySelectorAll('.lead > *')].map((e) => e.className + ' ' + e.getBoundingClientRect().top), grown: document.querySelector('.one')?.style.getPropertyValue('--z-one-grown') } })()`)
  await shot('7-draft')
  ok('zoom.terminal.5 a prompt of five lines does not cover them either, and the terminal keeps its size', tall.free && (await cells()) === cellsBefore, JSON.stringify(tall))
  await js(`document.querySelector('[data-stand-in]').remove()`)
  await draft(''); await sleep(200)
  const took = await js(`(() => { const b = [...document.querySelectorAll('.one-layer[data-here] button')].find((x) => x.textContent === 'Take over'); b?.click(); return b !== undefined })()`)
  await sleep(200)
  await js(`document.querySelector('.one-layer[data-here] .xterm textarea').focus()`)
  await js(`window.__one.wheel('.one-layer[data-here] .xterm', 4, { ctrlKey: true })`); await sleep(60)
  await js(`window.__one.wheel('.one-layer[data-here] .xterm', -4, { ctrlKey: true })`); await sleep(500)
  ok('zoom.terminal.4 a tiny pinch does not take the keyboard out of it', await js(`document.activeElement?.closest('.xterm') != null`), await focused())
  for (let i = 0; i < 6; i += 1) { await js(`window.__one.wheel('.one-layer[data-here]', 6, { ctrlKey: true })`); await sleep(16) }
  for (let i = 0; i < 6; i += 1) { await js(`window.__one.wheel('.one-layer[data-here]', -6, { ctrlKey: true })`); await sleep(16) }
  await sleep(1200)
  ok('zoom.terminal.6 nor does pinching out and back without letting go', (await at()).level === 'screen' && await js(`document.activeElement?.closest('.xterm') != null`), await focused())
  await press('Escape'); await sleep(300)
  ok('zoom.terminal.2 in one you have taken over, Escape is the program’s', took && (await at()).level === 'screen', JSON.stringify({ took, at: await at() }))
  await press('0', { metaKey: true })
  ok('zoom.terminal.3 and ⌘0 still goes all the way out', exact(await rest('floor')), JSON.stringify(await at()))

  // ── Only the keyboard ──
  await js(`document.querySelector('[data-room-card="web"] .one-floor__card').focus()`)
  await press('ArrowRight')
  ok('zoom.keys.1 an arrow goes to the next room', (await focused()) === 'pay', await focused())
  ok('zoom.keys.2 Tab stops at one room, not at all of them', (await js(`[...document.querySelectorAll('.one-floor__card')].filter((c) => c.tabIndex === 0).length`)) === 1)
  await press('End')
  ok('zoom.keys.3 End goes to the last', (await focused()) === 'api', await focused())
  await press('-')
  await sleep(150)
  ok('zoom.keys.4 out from the floor goes nowhere', exact(await at()), JSON.stringify(await at()))

  // ── Reduce Motion ──
  await media('reduce')
  await sleep(100)
  // A slow machine may paint nothing in the 200 ms of the fade, so it is kept: it must run its whole
  // time by itself, and is then put back to its beginning, middle and end to be looked at.
  await js(`(() => { const had = Element.prototype.animate; window.__fades = []; Element.prototype.animate = function (...a) { const made = had.apply(this, a); if (this.matches('.one-layer')) { const f = { el: this, made, from: performance.now(), ran: null }; window.__fades.push(f); made.finished.then(() => { f.ran = performance.now() - f.from }, () => { f.ran = -1 }) } return made }; window.__fadesOver = () => { Element.prototype.animate = had } })()`)
  await js(`window.__one.watch(); document.querySelector('[data-room-card="web"] .one-floor__card').click()`)
  await rest('room', 'Web app')
  // The fade is still running when the camera is already there.
  const still = await waitUntil(async () => { const a = await at(); return exact(a) ? a : null }, 3000) ?? await at()
  const cut = await js(`window.__one.stop()`)
  ok('zoom.still.1 with Reduce Motion nothing flies: no frame shows a level at any size but its own', exact(still) && cut.every((f) => f.every((l) => l.seen === 0 || Math.abs(l.w - W) < 1)), JSON.stringify(still) + JSON.stringify(cut.filter((f) => f.some((l) => l.seen > 0 && Math.abs(l.w - W) >= 1)).slice(0, 3)))
  await waitUntil(() => js(`window.__fades.every((f) => f.ran !== null)`), 3000)
  const fade = await js(`(() => { window.__fadesOver(); const all = window.__fades, f = all[0]; delete window.__fades; delete window.__fadesOver; if (f === undefined) return { n: 0 }; const ran = f.ran, seen = [0, 0.5, 0.99].map((k) => { f.made.pause(); f.made.currentTime = f.made.effect.getTiming().duration * k; return Number(getComputedStyle(f.el).opacity) }); f.made.cancel(); return { n: all.length, level: f.el.dataset.oneLevel, ran, seen, after: Number(getComputedStyle(f.el).opacity) } })()`)
  ok('zoom.still.2 it fades in instead', fade.n === 1 && fade.level === 'room' && fade.ran > 100 && fade.seen[0] < 0.02 && fade.seen[1] > 0.1 && fade.seen[1] < 0.98 && fade.seen[2] > 0.95 && fade.after === 1, JSON.stringify(fade))
  // Everything else holds still now, so two pictures can be compared, but for the rounding of colours (4 of 255 was the most): with the floor under the room, and with it taken out.
  const pixels = async () => { await js(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0))))`); await sleep(250); return (await wc.capturePage()).toBitmap() }
  const differ = (p, q) => { if (p.length !== q.length || p.length === 0) return -1; let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 8) n++; return n }
  const under = (css) => js(`document.querySelector('.one-layer[data-one-level="floor"]').style.${css}; 0`)
  // As the camera left it, before anything here is written on it.
  const moves = await js(`(() => { const f = document.querySelector('.one-layer[data-one-level="floor"]'); return { unseen: f.hasAttribute('data-unseen'), inert: f.inert, drawn: getComputedStyle(f).visibility, opacity: getComputedStyle(f).opacity, running: f.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation && a.playState === 'running').length } })()`)
  const withIt = await pixels(), again = await pixels()
  await under(`display = 'none'`)
  const without = await pixels()
  await under(`display = ''`)
  await under(`opacity = '0.1'`)
  const faint = await pixels()
  await under(`opacity = '${moves.opacity}'`)
  ok('zoom.unseen.1 the level you came from stays drawn for the way back, and is not to be seen in this one', moves.drawn === 'visible' && Number(moves.opacity) > 0 && Number(moves.opacity) < 0.002 && differ(withIt, again) === 0 && differ(withIt, without) === 0 && differ(withIt, faint) > 100, JSON.stringify({ ...moves, again: differ(withIt, again), without: differ(withIt, without), faint: differ(withIt, faint) }))
  await media('no-preference')
  const paused = await js(`(() => { const f = document.querySelector('.one-layer[data-one-level="floor"]'), all = f.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation); return { all: all.length, running: all.filter((a) => a.playState === 'running' && a.effect.getTiming().iterations === Infinity).length } })()`)
  ok('zoom.unseen.2 nothing in it turns on, takes the keyboard or is read out', moves.unseen && moves.inert && paused.all > 0 && paused.running === 0, JSON.stringify(paused))
  await press('Escape'); await rest('floor')
  const awake = await js(`(() => { const f = document.querySelector('.one-layer[data-one-level="floor"]'), all = f.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation); return { unseen: f.hasAttribute('data-unseen'), all: all.length, running: all.filter((a) => a.playState === 'running').length } })()`)
  ok('zoom.unseen.3 back on the floor its agents move again', !awake.unseen && awake.all > 0 && awake.running === awake.all, JSON.stringify(awake))

  // ── A room made ready ahead, and a list that still coasts ──
  await js(`document.querySelector('[data-room-card="web"] .one-floor__card').dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); 0`)
  const ahead = await waitUntil(() => js(`(() => { const l = document.querySelector('.one-layer[data-one-level="room"]'); if (l === null) return null; const once = l.getAnimations({ subtree: true }).filter((a) => a instanceof CSSAnimation && a.effect.getTiming().iterations !== Infinity && a.playState !== 'finished').length, tiles = [...l.querySelectorAll('.room__screens > li')].map((t) => Number(getComputedStyle(t).opacity)); return once === 0 && tiles.length > 0 ? { unseen: l.hasAttribute('data-unseen'), tiles } : null })()`), 3000)
  ok('zoom.unseen.4 a room made ready for the pointer has all its screens whole before it is opened', ahead?.unseen === true && ahead.tiles.every((o) => o === 1), JSON.stringify(ahead))
  await js(`document.querySelector('[data-room-card="web"] .one-floor__card').click(); 0`); await rest('room', 'Web app')
  const coasts = await js(`(async () => {
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:300px;top:300px;width:200px;height:120px;overflow-y:auto'; box.innerHTML = '<p style="height:3000px">long</p>'
    document.querySelector('.one-layer[data-here]').append(box); box.scrollTop = 2000
    const flick = (on = document.elementFromPoint(400, 350) ?? document.body) => on.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, clientX: 400, clientY: 350, bubbles: true, cancelable: true }))
    const left = flick(box.firstChild)
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    let under = 0
    let after = 0
    for (let i = 0; i < 90; i++) { await new Promise((r) => setTimeout(r, 16)); if (window.__one.stage().hasAttribute('data-moving')) under++; else after++; flick() }
    box.remove(); return { left, under, after }
  })()`)
  await sleep(600)
  const home = await rest('floor')
  ok('zoom.keys.coast Escape from a list that still coasts goes out to the floor and stays there', coasts.left === true && coasts.under > 0 && coasts.after > 10 && home.missed !== true, JSON.stringify({ coasts, home }))

  // ── Another window size ──
  win.setContentSize(1000, 700)
  await sleep(500)
  const small = await at()
  ok('zoom.size.1 a window made smaller keeps the floor exact, in its own size', small.transform === 'none' && small.w === (await js(`window.innerWidth`)) && small.w < W, JSON.stringify(small))
  await shot('4-small')

  // ── A tall floor that still coasts ──
  win.setContentSize(700, 420)
  await sleep(500)
  const push = (dy, n, more = '') => js(`(async () => {
    const before = document.querySelector('.one-layer[data-one-level="floor"]').getBoundingClientRect().y, over = () => document.elementFromPoint(350, 200) ?? document.body
    const turn = () => over().dispatchEvent(new WheelEvent('wheel', { deltaY: ${dy}, clientX: 350, clientY: 200, bubbles: true, cancelable: true }))
    for (let i = 0; i < 6; i++) { turn(); await new Promise((r) => setTimeout(r, 16)) }
    const went = before - document.querySelector('.one-layer[data-one-level="floor"]').getBoundingClientRect().y
    ${more}
    let under = 0
    for (let i = 0; i < ${n}; i++) { await new Promise((r) => setTimeout(r, 16)); if (window.__one.stage().hasAttribute('data-moving')) under++; turn() }
    return { went, under }
  })()`)
  const pressed = await push(8, 60, `document.querySelector('[data-room-card="pay"] .one-floor__card').click()`)
  await sleep(700)
  const into = await rest('room', 'Payments')
  ok('zoom.coast.1 a room pressed while a tall floor still coasts is opened, and stays', pressed.went > 20 && pressed.under > 0 && into.missed !== true, JSON.stringify({ pressed, into }))
  await sleep(300)
  await js(`document.querySelector('.one-layer[data-here]').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, clientX: 350, clientY: 200, bubbles: true, cancelable: true })); 0`)
  const turned = await waitUntil(() => js(`window.__one.stage().hasAttribute('data-moving')`), 1000)
  ok('zoom.coast.2 after a pause the wheel zooms again', turned === true, String(turned))
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); 0`)
  await rest('floor'); await js(`document.querySelector('[data-room-card="pay"] .one-floor__card').click(); 0`); await rest('room', 'Payments'); await sleep(300)
  const both = await js(`(async () => {
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:100px;top:100px;width:200px;height:120px;overflow-y:auto'; box.innerHTML = '<p style="height:3000px">long</p>'
    const layer = document.querySelector('.one-layer[data-here]'); layer.append(box)
    const turn = (on, more) => on.dispatchEvent(new WheelEvent('wheel', { clientX: 200, clientY: 150, bubbles: true, cancelable: true, ...more }))
    const left = turn(box.firstChild, { deltaY: 40 }); let moved = false
    for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 16)); turn(layer, { deltaY: 40 }); moved ||= window.__one.stage().hasAttribute('data-moving') }
    box.remove(); return { left, moved }
  })()`)
  ok('zoom.coast.3 in the place where you scrolled, a wheel straight after it over the ground still zooms', both.left === true && both.moved, JSON.stringify(both))
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); 0`)
  await rest('floor'); await js(`document.querySelector('[data-room-card="pay"] .one-floor__card').click(); 0`); await rest('room', 'Payments'); await sleep(300)
  const lean = await js(`(async () => {
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:100px;top:100px;width:200px;height:120px;overflow-y:auto'; box.innerHTML = '<p style="height:3000px">long</p>'
    document.querySelector('.one-layer[data-here]').append(box)
    let moved = false; const left = []
    for (const [x, y] of [[0, 40], [2, 40], [30, 8], [2, 40], [0, 40], [42, 40], [0, 40], [9, 8], [0, 40], [0, 40]]) { left.push(box.firstChild.dispatchEvent(new WheelEvent('wheel', { clientX: 200, clientY: 150, bubbles: true, cancelable: true, deltaX: x, deltaY: y }))); moved ||= window.__one.stage().hasAttribute('data-moving'); await new Promise((r) => setTimeout(r, 16)) }
    box.remove(); return { left, moved }
  })()`)
  ok('zoom.lean.1 fingers that lean sideways, a lot or a little, while they scroll a list go on scrolling it', lean.moved === false && lean.left.every(Boolean), JSON.stringify(lean))
})
