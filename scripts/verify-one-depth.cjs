// suite: electron
/* M1220. One thing at three depths, under the real camera: the pinch, who it belongs to,
   the place that is kept, the keyboard, what is remembered, and what a movement costs.
   TC_SHOTS=<folder> also leaves pictures there. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { join } = require('node:path')
const { mkdirSync, writeFileSync } = require('node:fs')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { buildDepthPage } = require('./lib/one-depth-page.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)
const same = (a, b) => say(a) === say(b)
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
const watchdog = setTimeout(() => { console.log('FAIL  depth.watchdog did not finish in 200s'); app.exit(1) }, 200000)

/* In the page: a hand, and what it sees. A push is wheel events a frame apart, as a trackpad sends them. */
const HELP = `
  const frame = () => new Promise(requestAnimationFrame), wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const here = () => document.querySelector('.one-layer[data-here]') ?? document
  const card = (id) => here().querySelector('[data-depth-of="' + id + '"]')
  const at = (id) => card(id)?.dataset.depth
  const list = (n = 0) => here().querySelector('[data-col="' + n + '"]')
  const cam = () => ({ moving: document.querySelector('.one-stage').hasAttribute('data-moving'), level: document.querySelector('.one-layer[data-here]')?.dataset.oneLevel })
  const wheel = (x, y, dy, more = {}) => { const e = new WheelEvent('wheel', { deltaY: dy, clientX: x, clientY: y, ctrlKey: true, bubbles: true, cancelable: true, ...more }); document.elementFromPoint(x, y).dispatchEvent(e); return e }
  const push = async (x, y, total, n = 12, each) => { for (let i = 0; i < n; i += 1) { wheel(x, y, total / n); await frame(); each?.() } }
  const mid = (el) => { const r = el.getBoundingClientRect(); return { x: r.x + Math.min(r.width / 2, 160), y: r.y + r.height / 2 } }
  const settled = async () => { await wait(220); for (let i = 0; i < 90 && document.querySelector('.zd[data-moving]') !== null; i += 1) await frame(); await frame(); await frame() }
  const bring = async (id, y = 300) => { const l = card(id).closest('.col'); l.scrollTop += card(id).getBoundingClientRect().top - y; await frame(); await frame() }
`

app.whenReady().then(async () => {
  const page = buildDepthPage(), shots = process.env.TC_SHOTS
  if (shots) mkdirSync(shots, { recursive: true })
  const win = new BrowserWindow({ width: 1440, height: 900, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const wc = win.webContents, errors = []
  wc.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message) })
  const js = (code) => wc.executeJavaScript(`(async () => { ${HELP}; ${code} })()`, true)
  const open = async (query = {}) => { await win.loadFile(page, { query }); await js('await document.fonts.ready'); await sleep(600) }
  const shot = async (name) => { if (shots) writeFileSync(join(shots, `${name}.png`), (await wc.capturePage()).toPNG()) }
  await open()
  wc.debugger.attach('1.3')
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  const media = (value) => wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })
  const key = async (k, code = k, vk = 0) => { const text = k.length === 1 ? { text: k } : k === 'Enter' ? { text: '\r' } : {}; await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: text.text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, ...text }); await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }) }
  await media('no-preference')
  await open()
  await shot('rest-light')

  // ── The pinch ──
  const inOne = await js(`await bring('0:change'); const p = mid(card('0:change').querySelector('.zd__line')), was = at('0:change'); await push(p.x, p.y, -22); const during = card('0:change').hasAttribute('data-moving'); await settled(); return { was, during, now: at('0:change'), cam: cam(), left: card('0:change').querySelector('.zd__stage').getAttribute('style') }`)
  ok('depth.pinch.1 a pinch over a card opens it one form, moving with the fingers, and the camera stays', inOne.was === 'short' && inOne.during && inOne.now === 'full' && inOne.cam.level === 'room' && !inOne.cam.moving && !inOne.left, say(inOne))
  await shot('change-full')
  const back = await js(`const p = mid(card('0:change').querySelector('.zd__line')); await push(p.x, p.y, 22); await settled(); const one = at('0:change'); await push(p.x, p.y, 66, 24); await settled(); return { one, two: at('0:change'), cam: cam() }`)
  ok('depth.pinch.2 pinched back it folds, and one long pinch goes to its end', back.one === 'short' && back.two === 'line' && back.cam.level === 'room', say(back))
  const nearly = await js(`const p = mid(card('0:change').querySelector('.zd__line')), h = card('0:change').offsetHeight; await push(p.x, p.y, -8, 6); const mid1 = card('0:change').offsetHeight; await settled(); return { h, mid1, end: card('0:change').offsetHeight, now: at('0:change') }`)
  ok('depth.pinch.3 let go too soon, it goes back to where it was', nearly.now === 'line' && nearly.end === nearly.h && nearly.mid1 > nearly.h, say(nearly))
  const notch = await js(`const p = mid(card('0:change').querySelector('.zd__line')); wheel(p.x, p.y, -100); await settled(); const one = at('0:change'); wheel(p.x, p.y, 100); await settled(); const two = at('0:change'); for (let i = 0; i < 10; i += 1) { wheel(p.x, p.y, -14, { ctrlKey: false, metaKey: true }); await frame() } await settled(); const meta = at('0:change'); const plain = wheel(p.x, p.y, 4, { ctrlKey: false }); return { one, two, meta, plain: plain.defaultPrevented, now: at('0:change') }`)
  ok('depth.pinch.4 a mouse wheel does it too: one click with ctrl is one form, and ⌘ scrolls through them; a plain wheel is left alone', notch.one === 'short' && notch.two === 'line' && notch.meta === 'short' && notch.now === 'short', say(notch))

  // ── Whose pinch it is ──
  const hand = await js(`card('0:small').querySelector('[data-mark="line"]').click(); await settled(); const p = mid(card('0:small').querySelector('.zd__line')); const last = card('0:small').querySelectorAll('[data-mark]').length; let e = null, leaned = false
    await push(p.x, p.y, -90, 30, () => { leaned ||= card('0:small').hasAttribute('data-leaning') }); const same = cam(); const lean = card('0:small').hasAttribute('data-leaning'); await settled(); const rest = { ...cam(), leaning: card('0:small').hasAttribute('data-leaning'), at: at('0:small') }
    // A frame as long as the pause between two pushes makes this two, and the second is rightly the camera's: then it is pushed again.
    let next, long = 0
    for (let n = 0; n < 5; n += 1) { let was = performance.now(); long = 0; await push(p.x, p.y, 22, 8, () => { const now = performance.now(); long = Math.max(long, now - was); was = now }); next = cam(); await settled(); if (long < 120) break; card('0:small').querySelector('[data-mark="short"]').click(); await settled() }
    return { last, same, rest, leaned, next, long: Math.round(long), now: at('0:small') }`)
  ok('depth.hand.1 a push that reaches the last form leans there and is not passed on to the camera', hand.same.level === 'room' && !hand.same.moving && !hand.rest.moving && !hand.rest.leaning && hand.leaned && hand.rest.at === 'short' && !hand.next.moving && hand.now === 'line', say(hand))
  await js(`card('0:small').querySelector('[data-mark="short"]').click(); await settled()`)
  const next = await js(`const p = mid(card('0:small').querySelector('.zd__line')); let took = false; for (let i = 0; i < 6; i += 1) { wheel(p.x, p.y, -6); await frame(); took ||= cam().moving } const now = at('0:small'); await wait(900); return { took, now, after: cam() }`)
  ok('depth.hand.2 and the next push the same way is the camera\'s', next.took && next.now === 'short', say(next))
  await open()
  const out = await js(`const c = card('0:plan'); await bring('0:plan'); const p = mid(c.querySelector('.zd__line')); let took = false; for (let i = 0; i < 6; i += 1) { wheel(p.x, p.y, 6); await frame(); took ||= cam().moving } const inFlight = at('0:plan'); let held = 0, kept = inFlight, moving = false; for (let i = 0; i < 4 && cam().moving && c.isConnected; i += 1) { held += 1; wheel(p.x, p.y, -9); await frame(); if (c.isConnected) { kept = at('0:plan') ?? kept; moving ||= document.querySelector('.zd[data-moving]') !== null } } await wait(1200); return { took, inFlight, held, kept, moving }`)
  // A slow machine has the camera on the floor, and the room gone, before the four are through.
  ok('depth.hand.3 outward from one line it is the camera\'s, and while the camera has a hand on it no card takes the pinch away', out.took && out.held > 0 && out.kept === 'line' && !out.moving, say(out))
  await open()
  const ground = await js(`const r = list(0).getBoundingClientRect(); let took = false; for (let i = 0; i < 6; i += 1) { wheel(r.x - 10, 500, 6); await frame(); took ||= cam().moving } return { took, any: document.querySelector('.zd[data-moving]') !== null }`)
  ok('depth.hand.4 over the ground it is the camera\'s at once', ground.took && !ground.any, say(ground))
  await open()
  const nest = await js(`await bring('0:outer'); const o = card('0:outer'); let p = mid(o.querySelector('.zd__line')); wheel(p.x, p.y, -100); await settled(); await bring('0:outer'); p = mid(card('0:inner').querySelector('.zd__line')); const a = [at('0:outer'), at('0:inner')]; wheel(p.x, p.y, -100); await settled(); const b = [at('0:outer'), at('0:inner')]; p = mid(card('0:inner').querySelector('.zd__line')); wheel(p.x, p.y, -100); await settled(); const c = [at('0:outer'), at('0:inner')]; return { a, b, c }`)
  ok('depth.hand.5 a card in a card: the inner one first, and when it has no more the one it is in', same(nest, { a: ['short', 'line'], b: ['short', 'short'], c: ['full', null] }), say(nest))
  const trusted = await js(`await bring('1:plan'); return mid(card('1:plan').querySelector('.zd__line'))`)
  for (let i = 0; i < 8; i += 1) { await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', x: trusted.x, y: trusted.y, deltaX: 0, deltaY: -4, modifiers: 2 }); await sleep(12) }
  await sleep(700)
  ok('depth.hand.6 a ctrl scroll that comes through Chromium itself', await js(`return at('1:plan') === 'short' && !cam().moving && cam().level === 'room'`), await js(`return JSON.stringify([at('1:plan'), cam()])`))

  // Under a hand, a card becomes another, runs empty, goes away; two move at once.
  await open()
  const swap = (to, more = '') => js(`await bring('swap:a'); const c = card('swap:a'), p = mid(c.querySelector('.zd__line')); await push(p.x, p.y, -10, 5); swap('${to}'); await frame(); ${more}; await wait(500); const now = card('swap:a') ?? card('swap:b'); const out = { moving: document.querySelector('.zd[data-moving]') !== null, style: now?.querySelector('.zd__stage')?.getAttribute('style') || null, anchor: list(2).style.overflowAnchor, a: at('swap:a') ?? null, b: at('swap:b') ?? null, cam: cam() }; swap('a'); await wait(100); if (at('swap:a') !== 'line') { card('swap:a').querySelector('[data-mark="line"]').click(); await settled() } return out`)
  const empty = await swap('empty'), gone = await swap('gone', 'const r = list(2).getBoundingClientRect(); for (let i = 0; i < 12; i += 1) { wheel(r.x - 8, 500, 6); await frame() }'), other = await swap('b', 'await push(p.x, p.y, -40, 20)')
  ok('depth.swap.1 one that runs empty under the fingers is let go of whole', !empty.moving && empty.style === null && empty.anchor === '', say(empty))
  ok('depth.swap.2 one that goes away does not hand the rest of the push to the camera', !gone.moving && gone.anchor === '' && !gone.cam.moving && gone.cam.level === 'room', say(gone))
  ok('depth.swap.3 one that becomes another thing does not open it', !other.moving && other.b === 'line' && other.style === null, say(other))
  const grown = await js(`await bring('swap:a'); card('swap:a').querySelector('[data-mark="full"]').click(); await wait(60); swap('less'); await wait(400); const now = at('swap:a'); swap('a'); await wait(100); const back = at('swap:a'); card('swap:a').querySelector('[data-mark="line"]').click(); await settled(); return { now, back }`)
  ok('depth.swap.5 opened while its forms change, it still ends at what was asked for', grown.now === 'short' && grown.back === 'full', say(grown))
  const nudge = await js(`await bring('0:test'); const c = card('0:test'); c.querySelector('[data-mark="line"]').click(); await settled(); const p = mid(c.querySelector('.zd__line')); const ends = []; for (const gap of [172, 178, 190, 215]) { await push(p.x, p.y, -18.5, 8); await wait(gap); await push(p.x, p.y, -2.5, 2); await settled(); ends.push(at('0:test')); c.querySelector('[data-mark="line"]').click(); await settled() } return ends`)
  ok('depth.pinch.5 caught on its way and pushed on a little, it goes on', nudge.every((d) => d !== 'line'), say(nudge))
  const twice = await js(`await bring('0:plan', 200); card('0:plan').querySelector('[data-mark="full"]').click(); await wait(60); card('0:outer').querySelector('[data-mark="short"]').click(); await settled(); return { anchor: list(0).style.overflowAnchor, at: [at('0:plan'), at('0:outer')] }`)
  ok('depth.swap.4 two that move at once give the list back as it was', twice.anchor === '' && same(twice.at, ['full', 'short']), say(twice))
  await js(`page.go({ level: 'screen', roomId: 'web', panelId: 'x' }); await wait(1500)`)
  const slow = await js(`await bring('0:small'); card('0:small').querySelector('[data-mark="line"]').click(); await settled(); let heard = 0; const l = () => { heard += 1 }; document.addEventListener('wheel', l, { capture: true }); const p = mid(card('0:small').querySelector('.zd__line')); for (let i = 0; i < 24; i += 1) { wheel(p.x, p.y, 1); await frame() } document.removeEventListener('wheel', l, { capture: true }); return heard`)
  ok('depth.hand.7 a slow pinch that is the camera\'s reaches it whole, not every second part of it', slow >= 22, `${slow} of 24`)

  // ── The place that is kept ──
  await open()
  const keep = await js(`await bring('0:test', 120); const c = card('0:test'), lines = [...c.querySelectorAll('[data-at]')], one = lines.find((l) => l.textContent.includes('AssertionError'));
    const key = one.dataset.at, r = one.getBoundingClientRect(), x = r.x + 60, y = r.y + 8; let worst = 0, seen = 0, n = 0; const off = []
    const plain = [...list(0).children].indexOf(c)
    // In a narrow card the short form folds a line and the whole does not: held is the same part of it, not the same pixels.
    const look = () => { n += 1; for (const f of c.querySelectorAll('.zd__form')) { const l = f.querySelector('[data-at="' + key + '"]'); if (l !== null) { const to = l.getBoundingClientRect(), by = to.y + to.height * (8 / r.height) - y; seen += 1; worst = Math.max(worst, Math.abs(by)); if (Math.abs(by) >= 1.5 && off.length < 12) off.push([n, f.dataset.form ?? f.className, +by.toFixed(1), c.style.cssText, f.style.cssText.slice(0, 80), list(0).scrollTop, list(0).scrollHeight - list(0).clientHeight]) } } }
    await push(x, y, -24, 14, look); for (let i = 0; i < 40; i += 1) { await frame(); look() } await settled(); look()
    return { key, at: at('0:test'), worst, seen, off, under: document.elementFromPoint(x, y).textContent.slice(0, 40), rows: c.querySelectorAll('[data-at]').length }`)
  ok('depth.place.1 the line under the pointer stays under it on every frame, into the middle of the whole output', keep.at === 'full' && keep.worst < 1.5 && keep.seen > 15 && keep.under.includes('AssertionError'), say(keep))
  await shot('test-full')
  const words = await js(`await bring('0:said', 160); const c = card('0:said'); const b = c.querySelector('[data-at="b1"]').getBoundingClientRect(), x = b.x + 80, y = b.y + b.height / 2; let worst = 0; const look = () => { for (const l of c.querySelectorAll('[data-at="b1"]')) { const r = l.getBoundingClientRect(); worst = Math.max(worst, Math.abs(r.y + r.height / 2 - y)) } }; await push(x, y, 22, 12, look); for (let i = 0; i < 40; i += 1) { await frame(); look() } await settled(); look(); return { at: at('0:said'), worst }`)
  ok('depth.place.2 the same in what somebody wrote', words.at === 'short' && words.worst < 1.5, say(words))
  const others = await js(`await bring('0:change', 400); const c = card('0:change'), all = [...list(0).children], i = all.indexOf(c), top = c.getBoundingClientRect().top, ups = all.slice(0, i).map((e) => e.getBoundingClientRect().y), side = list(1).firstElementChild.getBoundingClientRect().y; const p = mid(c.querySelector('.zd__line')); let worst = 0; const look = () => { all.slice(0, i).forEach((e, n) => { worst = Math.max(worst, Math.abs(e.getBoundingClientRect().y - ups[n])) }); worst = Math.max(worst, Math.abs(c.getBoundingClientRect().top - top), Math.abs(list(1).firstElementChild.getBoundingClientRect().y - side)) }; await push(p.x, p.y, -22, 12, look); for (let k = 0; k < 40; k += 1) { await frame(); look() } await settled(); look(); return { worst, now: at('0:change') }`)
  ok('depth.place.3 opened by its title, nothing above it and nothing beside it moves', others.worst < 1.5 && others.now === 'full', say(others))

  // ── Without a pinch ──
  await open()
  await js(`await bring('0:test'); card('0:test').querySelector('.zd__marks').focus({ preventScroll: true })`)
  await key('+', 'Equal', 187); await js('await settled()')
  const k1 = await js(`return { at: at('0:test'), focus: document.activeElement.className, camera: window.cameraKeys ?? 0 }`)
  await key('+', 'Equal', 187); await js('await settled()')
  const k2 = await js(`return { at: at('0:test'), camera: window.cameraKeys ?? 0 }`)
  await key('-', 'Minus', 189); await key('-', 'Minus', 189); await js('await settled()')
  const k3 = await js(`return { at: at('0:test'), camera: window.cameraKeys ?? 0 }`)
  ok('depth.keys.1 plus and minus do what a pinch does, two quick presses are two forms, and past the end the camera hears it', k1.at === 'full' && k1.camera === 0 && k2.camera === 1 && k3.at === 'line' && k3.camera === 1, say({ k1, k2, k3 }))
  await key('End', 'End', 35); await js('await settled()')
  const m1 = await js(`const m = card('0:test').querySelector('.zd__marks'); return { at: at('0:test'), role: m.getAttribute('role'), now: m.getAttribute('aria-valuenow'), text: m.getAttribute('aria-valuetext'), name: m.getAttribute('aria-label') }`)
  await key('Home', 'Home', 36); await js('await settled()')
  await key('Enter', 'Enter', 13); await js('await settled()')
  ok('depth.keys.2 the marks are one slider, with its words said', m1.at === 'full' && m1.role === 'slider' && m1.now === '2' && m1.text === 'All of it' && m1.name.includes('npm test') && await js(`return at('0:test') === 'short'`), say(m1))
  const mouse = await js(`const c = card('0:test'); c.querySelector('[data-mark="line"]').click(); await settled(); const a = at('0:test'); c.querySelector('.zd-run').click(); await settled(); const b = at('0:test'); c.querySelector('button.zd__more').click(); await settled(); return { a, b, c: at('0:test') }`)
  ok('depth.keys.3 a mouse alone: a mark, the line, and what says how much more there is', mouse.a === 'line' && mouse.b === 'short' && mouse.c === 'full', say(mouse))
  const lost = await js(`const r = card('0:test').querySelector('.zd-lines'); r.focus(); card('0:test').querySelector('[data-mark="line"]').click(); await settled(); return document.activeElement.className`)
  ok('depth.keys.4 the keyboard is never left on something that folded away', lost === 'zd__marks', lost)

  // ── What is remembered ──
  const kept = await js(`const was = at('0:test'); card('0:plan').querySelector('[data-mark="full"]').click(); await settled(); page.go({ level: 'screen', roomId: 'web', panelId: 'x' }); await wait(1500); const inside = at('0:plan'); page.go({ level: 'room', roomId: 'web' }); await wait(1500); const back = [at('0:test'), at('0:plan')]; page.go({ level: 'floor' }); await wait(2500); page.go({ level: 'room', roomId: 'web' }); await wait(1500); return { was, inside, back, again: [at('0:test'), at('0:plan')] }`)
  ok('depth.keep.1 each thing keeps its depth while you are in the room, in a screen of it too, and starts again after you left', kept.was === 'line' && kept.inside === 'full' && kept.back[0] === 'line' && kept.back[1] === 'full' && kept.again[0] === 'short' && kept.again[1] === 'line', say(kept))
  await open()
  const all = await js(`const pick = (w) => [...document.querySelectorAll('.zd-all button, .zd-all [role="radio"]')].find((b) => b.textContent === w); await bring('0:plan', 300); const top = card('0:plan').getBoundingClientRect().top; const first = [...list(0).querySelectorAll('.zd')].find((c) => c.getBoundingClientRect().bottom > list(0).getBoundingClientRect().top + 1), t0 = Math.max(first.getBoundingClientRect().top, list(0).getBoundingClientRect().top); pick('All of it').click(); await frame(); await frame(); const full = [...document.querySelectorAll('.zd')].map((c) => [c.dataset.depth, c.querySelectorAll('[data-mark]').length]); const t1 = first.getBoundingClientRect().top; pick('One line').click(); await frame(); await frame(); const line = [...document.querySelectorAll('.zd')].map((c) => c.dataset.depth); return { full: full.filter((x) => x[1] === 3 && x[0] !== 'full').length, line: line.filter((x) => x !== 'line').length, n: full.length, moved: t1 - t0 }`)
  ok('depth.all.1 one control sets everything in the room, and the first thing in view stays there', all.n > 20 && all.full === 0 && all.line === 0 && Math.abs(all.moved) < 2, say(all))
  await shot('all-line')

  const mid1 = await js(`const c = card('0:plan'); c.querySelector('[data-mark="full"]').click(); for (let i = 0; i < 20 && !c.hasAttribute('data-moving'); i += 1) await frame(); const moving = c.hasAttribute('data-moving'); [...document.querySelectorAll('.zd-all button, .zd-all [role="radio"]')].find((b) => b.textContent === 'One line').click(); await wait(500); const all = document.querySelector('.zd-all [aria-checked="true"], .zd-all [aria-pressed="true"]')?.textContent ?? null; const p = mid(card('0:change').querySelector('.zd__line')); await push(p.x, p.y, -6, 4); await settled(); return { moving, now: at('0:plan'), all, after: document.querySelector('.zd-all [aria-checked="true"], .zd-all [aria-pressed="true"]')?.textContent ?? null }`)
  ok('depth.all.2 it holds for one that was on its way somewhere else, and a nudge that springs back does not undo it', mid1.moving && mid1.now === 'line' && mid1.all === 'One line' && mid1.after === 'One line', say(mid1))

  // The room is still there behind a screen of it, and what is in it must not count.
  const behind = await js(`const there = () => document.querySelector('.zd-all') !== null; const room = there(); page.go({ level: 'screen', roomId: 'web', panelId: 'terminal' }); await wait(1500); const terminal = there(); page.go({ level: 'room', roomId: 'web' }); await wait(1500); page.go({ level: 'screen', roomId: 'web', panelId: 'x' }); await wait(1500); const chat = there(); page.go({ level: 'room', roomId: 'web' }); await wait(1500); return { room, terminal, chat, back: there() }`)
  ok('depth.all.4 it is not there on a screen with nothing to set, though the room behind it has some', behind.room && !behind.terminal && behind.chat && behind.back, say(behind))

  // It can go while the keyboard is in it, and a key is heard only inside the window's own part.
  const inIt = `document.querySelector('.zd-all [role="radio"], .zd-all button').focus(); const was = document.activeElement.closest('.zd-all') !== null;`, where = `{ was, gone: document.querySelector('.zd-all') === null, on: document.activeElement.className }`
  const held = [await js(`${inIt} page.go({ level: 'floor' }); await wait(1500); return ${where}`)]
  await open()
  await js(inIt); win.setContentSize(1000, 900)
  held.push(await js(`const was = true; await wait(400); return ${where}`)); win.setContentSize(1440, 900)
  ok('depth.all.3 when it goes, on the way out or in a narrow window, the keyboard goes back to the window and is not lost', held.every((h) => h.was && h.gone && h.on === 'one'), say(held))

  // ── Reduce Motion ──
  await open()
  await media('reduce')
  await js(`while (!matchMedia('(prefers-reduced-motion: reduce)').matches) await wait(16)`)
  const calm = await js(`await bring('0:plan'); const c = card('0:plan'); let between = 0; c.querySelector('[data-mark="full"]').click(); const now = at('0:plan'); for (let i = 0; i < 20; i += 1) { await frame(); if (c.hasAttribute('data-moving')) between += 1 } const p = mid(c.querySelector('.zd__line')); await push(p.x, p.y, 22, 11, () => { if (c.hasAttribute('data-moving')) between += 1 }); await settled(); const pinched = at('0:plan'); wheel(p.x, p.y, -9); await frame(); wheel(p.x, p.y, -9); await frame(); const up = at('0:plan'); wheel(p.x, p.y, 3); await settled(); return { now, between, pinched, up, after: at('0:plan') }`)
  ok('depth.calm.1 with Reduce Motion the other form is simply there', calm.now === 'full' && calm.between === 0 && calm.pinched !== 'full' && calm.up !== calm.pinched && calm.after === calm.up, say(calm))
  await media('no-preference')

  // ── Five thousand changed lines ──
  await open({ big: '5000' })
  await wc.debugger.sendCommand('Performance.enable')
  const metrics = async () => Object.fromEntries((await wc.debugger.sendCommand('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  const m0 = await metrics()
  const big = await js(`await bring('0:change', 120); const c = card('0:change'); c.querySelector('[data-mark="full"]').click(); await settled(); const l = c.querySelector('.zd-lines'); let rows = 0, blank = 0; const times = []; let last = await frame(); for (let i = 0; i < 90; i += 1) { l.scrollTop += 900; const now = await frame(); times.push(now - last); last = now; rows = Math.max(rows, l.querySelectorAll('.zd-row').length); const b = l.getBoundingClientRect(); if (document.elementFromPoint(b.x + 200, b.y + b.height / 2)?.closest('.zd-row') === null) blank += 1 } times.sort((a, b) => a - b); const end = l.scrollHeight; l.scrollTop = 1e9; await frame(); await frame(); const tail = [...l.querySelectorAll('.zd-row')].pop().textContent; l.scrollTop = 0; await frame(); l.querySelector('.zd-lines__head button:last-of-type').click(); await frame(); await frame(); return { rows, blank, end, p95: Math.round(times[85]), head: l.querySelector('.zd-lines__head b').textContent, tail, wide: l.scrollWidth > l.clientWidth, line: c.querySelector('.zd-change').textContent }`)
  const m1b = await metrics()
  // The work of the page, apart from a build machine drawing without a GPU.
  big.work = Number(((['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration'].reduce((n, k) => n + m1b[k] - m0[k], 0) * 1000) / 110).toFixed(1))
  ok('depth.big.2 and a frame of scrolling through it leaves room in 16 ms', big.work < 16, `${big.work} ms a frame`)
  ok('depth.big.1 five thousand changed lines: only what is in view is on the page, it never scrolls to nothing, and you can go by file', big.rows < 110 && big.blank === 0 && big.end > 90000 && big.head === 'src/export/quote.ts' && big.tail.includes('}'), say(big))
  await shot('big')

  // ── What it costs while thirty others write (asked by the camera's lane) ──
  await open({ lists: '30' })
  const layout = async () => ({ ...await metrics() })
  const busy = `let frames = 0; const until = performance.now() + 1200; const t = []; let last = performance.now();`
  const idle0 = await layout()
  await wc.debugger.sendCommand('Performance.enable')
  const idleFrames = await js(`${busy} while (performance.now() < until) { page.tick(); const n = await frame(); t.push(n - last); last = n; frames += 1 } return frames`)
  const idle1 = await layout()
  await js(`await bring('0:test', 120)`)
  const cost = await js(`${busy} let i = 0; while (performance.now() < until) { page.tick(); const p = mid(card('0:test').querySelector('.zd__line')); wheel(p.x, p.y, (i++ % 24) < 12 ? -3 : 3); const n = await frame(); t.push(n - last); last = n; frames += 1 } t.sort((a, b) => a - b); return { frames, p50: Math.round(t[t.length >> 1]), p95: Math.round(t[Math.floor(t.length * 0.95)]) }`)
  const run1 = await layout()
  // By frame, not by layout: a movement asks for many small ones, and their average falls as the frame gets dearer.
  const per = (a, b, n) => Number((((b.LayoutDuration - a.LayoutDuration) * 1000) / n).toFixed(2))
  const each = { writing: per(idle0, idle1, idleFrames), moving: per(idle1, run1, cost.frames) }
  ok('depth.cost.1 with thirty lists writing, a card in motion adds little to what a frame spends on layout', cost.frames > 5 && each.moving < each.writing + 5, say({ ...cost, ...each }))
  await shot('thirty')

  // ── An answer that ends while somebody has some of it selected ──
  await open({ writing: '1' })
  const picked = await js(`const p = document.querySelector('.col[data-col="0"] .zd-plain p'); getSelection().selectAllChildren(p); const before = String(getSelection()).length; page.tick(); await frame(); await frame(); const after = String(getSelection()).length, folded = card('0:said') !== null; getSelection().removeAllRanges(); for (let i = 0; i < 6; i += 1) await frame(); return { before, after, folded, then: card('0:said')?.dataset.depth }`)
  ok('depth.live.1 what is selected in an answer stays selected when the answer ends, and it gets its marks after', picked.before > 50 && picked.after === picked.before && !picked.folded && picked.then === 'full', say(picked))

  await open({ theme: 'dark' })
  await js(`await bring('0:small', 90); for (const id of ['0:small', '0:change', '1:test', '2:outer']) { card(id).querySelector('[data-mark="full"], [data-mark="short"]').click(); await settled() } await bring('1:test', 100); card('1:test').querySelector('[data-mark="full"]').click(); await settled()`)
  await shot('dark')
  ok('depth.quiet.1 the page said nothing in its console', errors.length === 0, errors.slice(0, 3).join(' | '))
  clearTimeout(watchdog)
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed (frames ${cost.p50}/${cost.p95} ms, layout ${each.writing} ms writing, ${each.moving} ms moving; 5,000 lines ${big.work} ms of work)`)
  app.exit(failed === 0 ? 0 : 1)
}).catch((e) => { console.log('FAIL  depth.crash ' + (e?.stack ?? e)); app.exit(1) })
