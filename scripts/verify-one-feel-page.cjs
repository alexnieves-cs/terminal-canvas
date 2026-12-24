// suite: electron
/* Run with: npm run affected -- scripts/verify-one-feel-page.cjs, or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-feel-page.cjs
   M1281. What is seen and heard, in the practice room (src/web/try): the real window, and agents that follow a
   script at the pace of people, which is why this takes most of a minute. Three windows at once: one with motion and
   sound, one with Reduce Motion, one with the light turned off.
   What goes wrong silently: an element left on the page, words left hanging where an agent stood before the camera
   moved, a sound nobody asked for, and Reduce Motion that takes away what is told and not only what moves. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
const watchdog = setTimeout(() => { console.log('FAIL  one.feel.watchdog did not finish in 240s'); app.exit(1) }, 240000)

/** Hears sounds without a sound card, and writes down every element that is put on the layers. */
const WATCH = `
  window.made = 0; window.notes = [];
  const node = () => ({ connect: (to) => to, disconnect() {}, gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, frequency: { value: 0 }, Q: { value: 0 }, start(at) { notes.push([Math.round(performance.now()), Math.round(this.frequency.value)]) }, stop() {} });
  window.AudioContext = class { constructor() { made += 1; this.state = 'running'; this.currentTime = 0; this.destination = node() } createBiquadFilter() { return node() } createGain() { return node() } createOscillator() { return node() } resume() { return Promise.resolve() } suspend() { return Promise.resolve() } };
  window.seen = []; window.overlaps = 0;
  setInterval(() => { const b = [...document.querySelectorAll('.one-feel__said')].map((e) => [e.offsetLeft, e.offsetTop, e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight]); b.forEach((p, i) => b.slice(i + 1).forEach((q) => { if (p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3]) overlaps += 1 })) }, 100);
  const see = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && /one-feel__/.test(n.className)) seen.push({ at: Math.round(performance.now()), what: n.className.replace('one-feel__', ''), mark: n.dataset.mark, words: n.textContent, moves: n.getAnimations().length }) });
  for (const l of document.querySelectorAll('.one-feel')) see.observe(l, { childList: true, subtree: true });`

app.whenReady().then(async () => {
  const page = await openGallery('try')
  const open = async (motion, set) => {
    const win = new BrowserWindow({ width: 1280, height: 820, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true, partition: `feel-${motion}-${Object.keys(set).length}` } })
    win.showInactive()
    const wc = win.webContents
    await win.loadURL(page.url(''))
    wc.debugger.attach('1.3')
    await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
    // Said, not assumed: the CI Mac has Reduce Motion on.
    await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] })
    const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
    const until = async (code, what, tries = 900) => { for (let i = 0; i < tries; i += 1) { if (await js(`return Boolean(${code})`)) return; await sleep(80) } throw new Error(`never: ${what}`) }
    await until(`document.querySelector('.one [data-room-card] button') && document.querySelectorAll('.one-feel').length === 2`, 'the floor')
    await js(WATCH + Object.entries(set).map(([id, v]) => `await window.canvas.settings.set(${say(id)}, ${say(v)});`).join(''))
    return { js, until }
  }
  const [a, still, dark] = await Promise.all([open('no-preference', { 'one.sound': 'on' }), open('reduce', {}), open('no-preference', { 'one.light': false, 'one.sound': 'behind' })])
  const waits = `seen.some((s) => /^Waiting for you/.test(s.words))`
  await Promise.all([a.until(waits, 'something that needs you'), still.until(waits, 'something that needs you, with Reduce Motion')])
  const seen = await a.js('return seen'), calm = await still.js('return seen')
  const kind = (list, what, mark) => list.filter((s) => s.what === what && (mark === undefined || s.mark === mark))
  ok('one.feel.page.1 work is seen to go from one agent to the other, and a break, a clean read and what needs you each have a shape of their own and words',
    kind(seen, 'spark').length >= 4 && kind(seen, 'pieces', 'fail').length > 0 && kind(seen, 'round', 'done').length > 0 && seen.some((s) => s.what === 'said' && s.mark === 'fail' && /found a problem in “/.test(s.words)) && seen.some((s) => /found nothing wrong in “/.test(s.words)) && kind(seen, 'said', 'need').length === 1, say(seen.map((s) => `${s.what} ${s.mark} ${s.words}`)))
  ok('one.feel.page.2 with Reduce Motion nothing moves and everything is still told, by a ring and by words', calm.length > 0 && calm.every((s) => s.what === 'ring' || s.what === 'said') && ['fail', 'done', 'need'].every((m) => kind(calm, 'said', m).length > 0 && kind(calm, 'ring', m).length > 0) && calm.every((s) => s.moves === 0) && calm.some((s) => / has “.+” now$/.test(s.words)), say(calm.map((s) => `${s.what} ${s.mark} ${s.moves}`)))
  const wave = await a.js(`return document.querySelector('.z8-ground').dataset.wave`)
  ok('one.feel.page.9 the ground answers what happened, and what needs you swells slowly', wave === 'need slow', say(wave))
  const layer = await a.js(`const l = [...document.querySelectorAll('.one-feel')]; return { hidden: l.every((x) => x.ariaHidden === 'true'), pointer: l.map((x) => getComputedStyle(x).pointerEvents).join() }`)
  const up = `document.querySelector('.one-feel__here').childElementCount`
  await a.until(`${up} > 0`, 'something drawn on the floor')
  // The talk between the agents goes to its newest line by itself. One is stood in for it here.
  const stays = await a.js(`const was = ${up}, list = document.createElement('div'); list.style.cssText = 'position:absolute;height:20px;width:20px;overflow:auto;opacity:0'; list.innerHTML = '<div style="height:900px"></div>'; document.querySelector('.one-layer[data-here]').append(list); const now = await new Promise((r) => { list.addEventListener('scroll', () => r(${up})); setTimeout(() => r(-1), 3000); list.scrollTop = 900 }); list.remove(); return { was, now }`)
  ok('one.feel.page.11 a list that scrolls by itself beside a mark does not take it away', stays.was > 0 && stays.now > 0, say(stays))
  const scrolled = await a.js(`const was = ${up}; document.querySelector('[data-room-card]').dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 1 })); return { was, now: ${up} }`)
  ok('one.feel.page.8 what stood by a card goes when the floor is scrolled under it', scrolled.was > 0 && scrolled.now === 0, say(scrolled))
  // Into the room while the words are up: they go with what they stood by.
  await a.until(`${up} > 0`, 'something drawn on the floor again')
  await a.js(`[...document.querySelectorAll('[data-room-card] button')].find((b) => /Faster photos/.test(b.textContent) || /Faster photos/.test(b.closest('[data-room-card]').textContent)).click()`)
  await sleep(250)
  const left = await a.js(`return document.querySelector('.one-feel__here').childElementCount`)
  await a.until(`document.querySelector('.one').dataset.level === 'room' && document.querySelector('.one-stage[data-moving]') === null`, 'the room')
  ok('one.feel.page.3 the layers take no pointer and are not read aloud, and what stood by an agent goes when the camera sets off', layer.hidden && layer.pointer === 'none,none' && left === 0, say({ layer, left }))
  const click = (words) => a.js(`const b = [...document.querySelectorAll('.one-layer[data-here] button')].filter((x) => x.textContent.trim() === ${say(words)}).pop(); b.click()`)
  await sleep(600)
  await click('See the proof')
  await a.until(`document.querySelector('.proof [data-proof]') && document.querySelector('.one-stage[data-moving]') === null`, 'the proof')
  await sleep(900)
  await a.js('seen.length = 0')
  await click('Accept')
  await a.until(`document.querySelector('[data-proof-confirm]:not([aria-disabled="true"], :disabled)')`, 'the question before it merges', 100)
  await sleep(600)
  await a.js(`document.querySelector('[data-proof-confirm]').click()`)
  await a.until(`seen.some((s) => s.what === 'ring' && s.mark === 'done')`, 'the light of accepting', 100).catch(async (e) => { throw new Error(`${e.message}: ${await a.js(`return document.querySelector('.one-layer[data-here]')?.innerText.slice(-300) + JSON.stringify(seen.map((s) => s.what + s.mark))`)}`) })
  const lit = await a.js(`const r = document.querySelector('.one-feel__ring'), s = document.querySelector('.proof.z8-sheet'), q = (e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.width] }; return r === null ? null : { ring: q(r), sheet: q(s) }`)
  ok('one.feel.page.4 accepting lights the proof itself', lit !== null && Math.abs(lit.ring[0] - lit.sheet[0]) < 3 && Math.abs(lit.ring[1] - lit.sheet[1]) < 3 && Math.abs(lit.ring[2] - lit.sheet[2]) < lit.sheet[2] * 0.06, say(lit))
  const sounds = await a.js('return { made, notes }'), none = await still.js('return made'), behind = await dark.js('return { made, seen: seen.length, happened: document.querySelectorAll("[data-room-card][data-needs-you], [data-room-card] [data-needs-you]").length }')
  const fell = [494, 330], bell = [440, 659]
  const has = (pair) => pair.every((hz) => sounds.notes.some((n) => n[1] === hz))
  ok('one.feel.page.5 turned on, a break falls and what needs you rings, on one audio context; it is silent until it is turned on, and in the background means not while you are here', sounds.made === 1 && has(fell) && has(bell) && none === 0 && behind.made === 0, say({ made: sounds.made, heard: sounds.notes.map((n) => n[1]), none, behind }))
  ok('one.feel.page.6 with the light turned off nothing is drawn', behind.seen === 0 && behind.happened > 0, say(behind))
  // The agents go on working, so it is asked of each thing by itself: is it still there well after its time?
  await a.js(`window.old = [...document.querySelectorAll('.one-feel__here > *, .one-feel > :not(.one-feel__here)')]`)
  await sleep(4200)
  ok('one.feel.page.10 no words lie on other words', await a.js(`return overlaps`) === 0)
  const after = await a.js(`return old.filter((e) => e.isConnected).map((e) => e.className)`)
  const count = await a.js(`return old.length`)
  ok('one.feel.page.7 nothing it drew stays on the page', count > 0 && after.length === 0, say({ count, after }))
  page.close()
}).catch((e) => { ok(`one.feel threw: ${e.stack ?? e}`, false) }).finally(() => {
  clearTimeout(watchdog)
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length} of ${results.length} checks passed`)
  app.exit(bad.length === 0 ? 0 : 1)
})
