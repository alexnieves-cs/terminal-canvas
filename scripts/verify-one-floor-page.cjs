// suite: electron
/* M1101, M1102. The real floor and the real camera on a page of their own, with thirty
   agents in six rooms: an agent crossing when the lead lends it, a floor with more rooms
   than fit, and frame time. The app itself is verify-one-floor-zoom.cjs. The figures go
   on the summary line, which the Mac job keeps (verify-full.yml, only=one-floor-page). */
'use strict'
const { app, BrowserWindow } = require('electron')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { buildFloorPage } = require('./lib/one-floor-page.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)
// A software GL on a runner without a GPU still draws the ground; without this Chromium gives none.
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
const watchdog = setTimeout(() => { console.log('FAIL  one.page.watchdog did not finish in 240s'); app.exit(1) }, 240000)

app.whenReady().then(async () => {
  const page = buildFloorPage()
  const win = new BrowserWindow({ width: 1440, height: 900, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const wc = win.webContents, errors = []
  wc.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message) })
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
  const open = async (query = {}) => { await win.loadFile(page, { query }); await js('await document.fonts.ready'); await sleep(500) }
  await open()
  wc.debugger.attach('1.3')
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  const media = (value) => wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })
  const machine = await js(`return matchMedia('(prefers-reduced-motion: reduce)').matches`)
  await media('no-preference')
  await open()

  // ── An agent the lead lends crosses to the other room, and its outline stays behind ──
  const face = (room) => `document.querySelector('[data-room-card="${room}"] [data-agent-id="p:a1"]')`
  const look = () => js(`const f = document.querySelector('.one-floor__fly'), t = ${face('api')}; return { flying: f !== null, x: f?.getBoundingClientRect().x, y: f?.getBoundingClientRect().y, hidden: t !== null && getComputedStyle(t).opacity === '0', there: t !== null, left: ${face('web')} !== null }`)
  const from = await js(`const r = ${face('web')}.getBoundingClientRect(); return { x: r.x, y: r.y }`)
  // Watched on every frame, because a build machine without a GPU is late to all of them.
  const way = await js(`const seen = []; page.act({ kind: 'lend', roomId: 'web', agentId: 'p:a1', to: 'api' }); const until = performance.now() + 2600
    while (performance.now() < until) { await new Promise(requestAnimationFrame); const f = document.querySelector('.one-floor__fly'), t = ${face('api')}; if (f !== null) { const r = f.getBoundingClientRect(); seen.push({ x: r.x, y: r.y, twice: t !== null && getComputedStyle(t).opacity !== '0' }) } }
    return seen`)
  const done = await look()
  const to = await js(`const r = ${face('api')}.getBoundingClientRect(); return { x: r.x, y: r.y }`)
  const near = (p, q2) => p !== undefined && Math.hypot(p.x - q2.x, p.y - q2.y) < 60
  ok('one.cross.1 a lent agent leaves from where it was, is drawn once while it crosses, and is there when it lands', way.length > 5 && near(way[0], from) && near(way[way.length - 1], to) && way.every((p) => !p.twice) && !done.flying && done.there && !done.hidden, say({ frames: way.length, from, first: way[0], last: way[way.length - 1], to, done }))
  ok('one.cross.2 its outline stays in the room it came from, and both rooms say where it is', done.left && (await js(`const li = (r) => [...document.querySelectorAll('[data-room-card="' + r + '"] .one-unseen li')].map((l) => l.textContent).find((t) => t.startsWith('Bram')); return li('web') === 'Bram, lent to Search API' && /^Bram, .*on loan from Web app$/.test(li('api'))`)), await js(`return [...document.querySelectorAll('.one-unseen li')].map((l) => l.textContent).filter((t) => t.startsWith('Bram')).join(' | ')`))
  await js(`page.act({ kind: 'return', roomId: 'api', agentId: 'p:a1' })`)
  await sleep(300)
  const home = await js(`const f = document.querySelector('.one-floor__fly'); return f === null ? null : f.getBoundingClientRect().y`)
  await sleep(1300)
  ok('one.cross.3 and it crosses back when it goes home', home !== null && !(await look()).there, say({ home }))
  await media('reduce')
  await js(`while (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise((r) => setTimeout(r, 16))`)
  await js(`page.act({ kind: 'lend', roomId: 'web', agentId: 'p:a1', to: 'api' })`)
  await sleep(120)
  const still = await look()
  ok('one.cross.4 with Reduce Motion it is simply there', !still.flying && still.there && !still.hidden, say(still))
  await media('no-preference')

  // ── More rooms than fit ──
  await open({ rooms: '20', per: '3' })
  const over = await js(`const c = [...document.querySelectorAll('.one-floor__card')].map((e) => e.getBoundingClientRect()); return { n: c.length, last: Math.max(...c.map((r) => r.bottom)), h: innerHeight }`)
  for (let i = 0; i < 30; i += 1) { await js(`document.querySelector('.one-stage').dispatchEvent(new WheelEvent('wheel', { deltaY: 100, clientX: 700, clientY: 500, bubbles: true, cancelable: true }))`); await sleep(8) }
  await sleep(200)
  const end = await js(`const c = [...document.querySelectorAll('.one-floor__card')].map((e) => e.getBoundingClientRect()); return { last: Math.max(...c.map((r) => r.bottom)), w: c[0].width, scale: document.querySelector('.one-layer').style.transform }`)
  ok('one.many.1 twenty rooms are taller than the window, and a wheel scrolls to the last and no further', over.n === 20 && over.last > over.h && end.last < over.h - 100 && end.last > over.h - 180, say({ over, end }))
  await js(`document.querySelector('.one-floor__card').focus(); 0`)
  await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 })
  await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 })
  await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'End', code: 'End', windowsVirtualKeyCode: 35 })
  await sleep(500)
  const seen = await js(`const r = document.activeElement.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight, card: document.activeElement.closest('[data-room-card]')?.dataset.roomCard }`)
  ok('one.many.2 a room reached with the keyboard is brought into view, clear of the prompt bar', seen.card !== undefined && seen.top >= 180 && seen.bottom <= seen.h - 120, say(seen))
  await js(`page.go({ level: 'room', roomId: document.activeElement.closest('[data-room-card]').dataset.roomCard })`)
  await sleep(1500)
  await js(`page.go({ level: 'floor' })`)
  await sleep(1500)
  const again = await js(`const r = document.activeElement.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, card: document.activeElement.closest('[data-room-card]')?.dataset.roomCard }`)
  ok('one.many.3 back from a room far down the floor, that room is in view', again.card === seen.card && again.top >= 180 && again.bottom <= seen.h - 120, say({ seen, again }))

  // By mouse, scrolled part of the way: it comes back to exactly there.
  const wheel = (sel, deltaY, more = '') => js(`const r = document.querySelector('${sel}').getBoundingClientRect(); document.querySelector('.one-stage').dispatchEvent(new WheelEvent('wheel', { deltaY: ${deltaY}, clientX: r.x + r.width / 2, clientY: r.y + 60, bubbles: true, cancelable: true${more} }))`)
  const state = () => js(`const s = document.querySelector('.one-stage'), here = document.querySelector('.one-layer[data-here]'); return { level: here.dataset.oneLevel, name: here.getAttribute('aria-label'), moving: s.hasAttribute('data-moving'), transform: here.style.transform }`)
  await open({ rooms: '20', per: '3' })
  for (let i = 0; i < 4; i += 1) { await wheel('.one-stage', 60); await sleep(16) }
  await sleep(200)
  const before = await state()
  // One you could press, and half under the headline if there is one: getting the keyboard back must not scroll it into view.
  const inView = await js(`const seen = [...document.querySelectorAll('[data-room-card]')].map((c) => { const r = c.getBoundingClientRect(), clear = Math.min(r.bottom, innerHeight - 132) - Math.max(r.top, 186); return { clear, cut: clear < r.height - 2, id: c.dataset.roomCard } }).filter((c) => c.clear > 40).sort((a, b) => Number(b.cut) - Number(a.cut)); return seen[0]?.id ?? null`)
  await js(`page.go({ level: 'room', roomId: '${inView}' })`); await sleep(1500)
  await js(`page.go({ level: 'floor' })`); await sleep(1500)
  const after = await state()
  ok('one.many.4 a floor scrolled part of the way is there again when you come back to it', inView !== null && before.transform.includes('-240px') && after.transform === before.transform && !after.moving, say({ inView, before, after }))

  // The same trip, but another app is in front when it lands: the page hears of the keyboard only when the window is back.
  await js(`page.go({ level: 'room', roomId: '${inView}' })`); await sleep(1500)
  await js(`document.hasFocus = () => false; page.go({ level: 'floor' })`); await sleep(1500)
  await js(`delete document.hasFocus; document.activeElement.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))`); await sleep(500)
  const later = await state()
  ok('one.many.9 nor does it scroll when the window is back after a trip that ended without it', await js(`return document.activeElement.matches('.one-floor__card:focus-visible')`) && later.transform === before.transform, say({ before, later }))

  // The window loses the keyboard with another app in front, the page keeps its place in it, and the floor is scrolled meanwhile.
  await js(`document.querySelector('.one-floor__card').focus(); 0`)
  await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 })
  await sleep(500)
  await js(`const c = document.activeElement; c.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))`)
  for (let i = 0; i < 8; i += 1) { await wheel('.one-stage', 60); await sleep(16) }
  await sleep(300)
  const leftAt = await state()
  await js(`document.activeElement.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))`); await sleep(500)
  const backAt = await state()
  ok('one.many.8 coming back from another app leaves the floor where it was scrolled to', await js(`return document.activeElement.matches('.one-floor__card:focus-visible')`) && leftAt.transform.includes('-') && backAt.transform === leftAt.transform, say({ leftAt, backAt }))
  // A wheel, or the keyboard, while it is still on its way back: something must still land.
  await js(`page.go({ level: 'room', roomId: 'mob' })`); await sleep(1500)
  await js(`page.go({ level: 'floor' })`); await sleep(250)
  await wheel('.one-stage', 20); await sleep(2200)
  const wheeled = await state()
  await js(`page.go({ level: 'room', roomId: 'mob' })`); await sleep(1500)
  await js(`page.go({ level: 'floor' })`); await sleep(250)
  await js(`document.querySelectorAll('.one-floor__card')[7].focus()`)
  await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 })
  await sleep(1800)
  const tabbed = await state()
  ok('one.many.5 a wheel or an arrow key on the way back to a tall floor does not leave it stuck in mid-flight', !wheeled.moving && wheeled.level === 'floor' && !wheeled.transform.includes('scale(1.') && !tabbed.moving && tabbed.level === 'floor', say({ wheeled, tabbed }))

  // Scrolling on while it comes back is scrolling, and a floor dragged up stays there.
  await js(`page.go({ level: 'room', roomId: '${inView}' })`); await sleep(1500)
  await js(`page.go({ level: 'floor' })`); await sleep(200)
  for (let i = 0; i < 4; i += 1) { await wheel('.one-stage', -60); await sleep(16) }
  await sleep(1800)
  const scrolled = await state()
  ok('one.many.6 scrolling up as a tall floor comes back does not open a room', scrolled.level === 'floor' && !scrolled.moving, say(scrolled))
  await open({ rooms: '20', per: '3' })
  const mouse = (type, x, y) => wc.debugger.sendCommand('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
  await mouse('mousePressed', 700, 560)
  for (let i = 1; i <= 10; i += 1) { await mouse('mouseMoved', 700, 560 - i * 30); await sleep(16) }
  await mouse('mouseReleased', 700, 260); await sleep(1500)
  const dragged = await state()
  ok('one.many.7 a tall floor dragged up stays there', /translate\(0px, -(2|3)\d\dpx\)/.test(dragged.transform) && !dragged.moving, say(dragged))

  // ── A card that was passed over gets its words back ──
  await open()
  for (const id of ['web', 'api', 'doc', 'web', 'mob', 'ops']) { await js(`page.go({ level: 'room', roomId: '${id}' })`); await sleep(1300) }
  await js(`page.go({ level: 'floor' })`); await sleep(1500)
  const bare = await js(`return [...document.querySelectorAll('[data-room-card]')].filter((c) => [...c.querySelectorAll('.one-floor__card > *')].some((e) => getComputedStyle(e).opacity !== '1')).map((c) => c.dataset.roomCard)`)
  ok('one.card.back going from room to room and out leaves no card blank', bare.length === 0, say(bare))

  // ── What a push goes to ──
  for (let i = 0; i < 3; i += 1) { await wheel('[data-room-card="pay"]', 60); await sleep(16) }
  await sleep(300)
  for (let i = 0; i < 6; i += 1) { await wheel('[data-room-card="pay"]', -16, ', ctrlKey: true'); await sleep(16) }
  await sleep(1800)
  const again2 = await state()
  ok('one.aim.3 a push made while the floor is still settling back is not swallowed', again2.level === 'room' && !again2.moving, say(again2))
  await open()
  await js(`document.querySelector('[data-room-card="web"] .one-floor__card').focus(); const b = [...document.querySelectorAll('.one-bar button')].find((x) => x.textContent === 'Room'); b.focus(); b.click()`)
  await sleep(1500)
  const barred = await state()
  ok('one.aim.4 Room in the bar goes to the room that had the keyboard', barred.name === 'Web app', say(barred))
  await open()
  await js(`document.querySelector('[data-room-card="web"] .one-floor__card').focus()`)
  await sleep(300)
  for (let i = 0; i < 6; i += 1) { await wheel('[data-room-card="pay"]', -16, ', ctrlKey: true'); await sleep(16) }
  await sleep(1800)
  const under = await state()
  ok('one.aim.1 a push goes to the room under the pointer, whichever room has the keyboard', under.level === 'room' && under.name === 'Payments', say(under))
  await open()
  await js(`page.go({ level: 'room', roomId: 'mob' })`); await sleep(500)
  for (let i = 0; i < 3; i += 1) { await wheel('.one-stage', -60); await sleep(30) }
  await sleep(1800)
  const pushed = await state()
  ok('one.aim.2 pushed on during the flight in, it stops at that room and not in a screen', pushed.level === 'room' && pushed.name === 'Mobile' && !pushed.moving, say(pushed))
  await js(`page.go({ level: 'floor' })`); await sleep(1500)

  // ── A room goes while you are on your way to another ──
  await js(`page.go({ level: 'room', roomId: 'pay' })`); await sleep(200)
  const steps = await js(`const seen = [], w = () => document.querySelector('.one-layer[data-one-level="room"]').getBoundingClientRect().width; seen.push([w(), performance.now()]); page.drop('web'); for (let i = 0; i < 60; i += 1) { await new Promise(requestAnimationFrame); seen.push([w(), performance.now()]) } return seen`)
  await sleep(1500)
  const lost = await state()
  // How much it grew from one frame to the next, for each 50 ms between them: on a busy machine a frame comes late, and the flight has rightly gone on.
  const leap = Math.max(...steps.slice(1).map(([w, t], i) => (w / steps[i][0]) ** (1 / Math.max(1, (t - steps[i][1]) / 50))))
  ok('one.gone.1 a flight goes on when some other room is removed, and still lands', leap < 1.7 && lost.name === 'Payments' && !lost.moving && lost.transform === 'none', say({ leap, lost, steps: steps.slice(0, 8).map((x) => x.map(Math.round)) }))

  // ── What a card shows ──
  for (const [per, words] of [['2', true], ['3', true], ['5', null]]) {
    await open({ per })
    const cut = await js(`return [...document.querySelectorAll('.one-floor__who b, .one-floor__who span, .one-floor__name > span:first-child')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)`)
    const drawn = await js(`return { words: document.querySelectorAll('.one-floor__who').length, spills: [...document.querySelectorAll('.one-floor__crew')].filter((e) => e.scrollHeight > e.clientHeight + 1).length, h: innerHeight, w: innerWidth }`)
    // How many names fit is the window's own; on the size this suite asks for, three do and five do not.
    ok(`one.card.${per} ${per} agents in a card: no name and no word beside one is cut off, and nothing spills`, cut.length === 0 && drawn.spills === 0 && (drawn.h !== 900 || words === null || drawn.words === Number(per) * 6), say({ cut, drawn }))
  }

  // ── Frame time ──
  await open()
  const clock = `const t = []; let on = true, last = performance.now(); (async () => { while (on) { const at = await new Promise(requestAnimationFrame); t.push(at - last); last = at } })(); const read = () => { on = false; const s = t.slice(3).sort((a, b) => a - b), q = (p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1); return { frames: s.length, median: q(0.5), p95: q(0.95), worst: q(1) } }; const wait = (ms) => new Promise((r) => setTimeout(r, ms));`
  await sleep(1500)
  const rest = await js(`${clock} await wait(4000); return read()`)
  const fly = await js(`${clock} for (const id of ['web', 'ops', 'mob']) { page.go({ level: 'room', roomId: id }); await wait(1000); page.go({ level: 'floor' }); await wait(1000) } return read()`)
  await sleep(800)
  const hand = await js(`${clock} const el = document.querySelector('.one-stage'); for (let i = 0; i < 240; i += 1) { await new Promise(requestAnimationFrame); el.dispatchEvent(new WheelEvent('wheel', { deltaY: Math.sin(i / 19) * -3, ctrlKey: true, clientX: 700, clientY: 450, bubbles: true, cancelable: true })) } return read()`)
  const agents = await js(`return document.querySelectorAll('.one-floor__seat').length`)
  const gpu = await js(`const g = document.createElement('canvas').getContext('webgl'), i = g?.getExtension('WEBGL_debug_renderer_info'); return i ? g.getParameter(i.UNMASKED_RENDERER_WEBGL) : 'none'`)
  // Linux draws GL on the processor, so only a Mac's number is a judgement.
  ok('one.speed.1 thirty agents on the floor: flying in and out, and zooming by hand, keep the median frame under 20 ms on a Mac', agents >= 30 && fly.frames > 20 && (process.platform !== 'darwin' || (fly.median < 20 && hand.median < 20)), say({ rest, fly, hand }))

  ok('one.page.1 nothing logged an error', errors.length === 0, say(errors.slice(0, 4)))
  if (process.env.TC_ONE_SHOTS) require('node:fs').writeFileSync(join(process.env.TC_ONE_SHOTS, 'page-electron.png'), (await wc.capturePage()).toPNG())
  clearTimeout(watchdog)
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed. ${agents} agents on ${process.platform}, ms: at rest ${say(rest)}, flying ${say(fly)}, by hand ${say(hand)}, ${gpu}, Reduce Motion ${machine ? 'on' : 'off'} on this machine`)
  if (failed.length > 0) console.log(`FAILED: ${failed.map((r) => r.n).join(', ')}`)
  app.exit(failed.length > 0 ? 1 : 0)
}).catch((error) => { console.log(`FAIL  one.page threw: ${error?.stack ?? error}`); app.exit(1) })
