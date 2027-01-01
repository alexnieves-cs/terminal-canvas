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
const watchdog = setTimeout(() => { console.log('FAIL  one.feel.watchdog did not finish in 420s'); app.exit(1) }, 420000)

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
  const open = async (motion, set, width = 1280, height = 820) => {
    const win = new BrowserWindow({ width, height, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true, partition: `feel-${motion}-${Object.keys(set).length}-${width}` } })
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
  const [a, still, dark, far, near] = await Promise.all([open('no-preference', { 'one.sound': 'on' }), open('reduce', {}), open('no-preference', { 'one.light': false, 'one.sound': 'behind' }), open('no-preference', {}, 700, 700), open('no-preference', {}, 1200, 780)])
  // Somebody who is in the room when work is brought to them.
  const brought = (async () => {
    await near.js(`[...document.querySelectorAll('[data-room-card] button')].find((b) => /Faster photos/.test(b.closest('[data-room-card]').textContent)).click()`)
    await near.until(`document.querySelector('.one').dataset.level === 'room' && document.querySelector('.one-stage[data-moving]') === null`, 'the room, before anything is brought')
    await near.js('seen.length = 0')
    await near.until(`seen.some((s) => s.what === 'ring' && s.mark === 'need')`, 'work brought to somebody in the room')
    await sleep(400)
    return near.js(`const q = (e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2].map(Math.round) }; return { ring: q(document.querySelector('.one-feel__ring[data-mark="need"]')), card: q(document.querySelector('.one-layer[data-here] [data-proof-of]')), said: seen.filter((s) => s.what === 'said' && s.mark === 'need').map((s) => s.words) }`)
  })()
  const waits = `seen.some((s) => /^Waiting for you/.test(s.words))`
  await Promise.all([a.until(waits, 'something that needs you'), still.until(waits, 'something that needs you, with Reduce Motion')])
  const met = await brought
  ok('one.feel.page.17 brought to you in the room you are in, its card lights and no words lie over its buttons', met.said.length === 0 && Math.abs(met.ring[0] - met.card[0]) < 4 && Math.abs(met.ring[1] - met.card[1]) < 4, say(met))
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
  // Accepted, the proof goes out by itself in a moment, unless it is touched. Here it is held to be looked at.
  const HOLD = `for (let i = 0; i < 30; i += 1) { document.querySelector('.proof.z8-sheet')?.dispatchEvent(new PointerEvent('pointerdown')); await new Promise((r) => setTimeout(r, 50)) }`
  await a.js(`document.querySelector('[data-proof-confirm]').click(); (async () => { ${HOLD} })()`)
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
  // M1283. Accepted work goes home: folded as the camera leaves, and down where the room says so.
  const accept = async (w, hold = HOLD) => {
    const press = (words) => w.js(`const b = [...document.querySelectorAll('.one-layer[data-here] button')].filter((x) => x.textContent.trim() === ${say(words)}).pop(); b.click()`)
    await w.until(`document.querySelector('.one-stage[data-moving]') === null`, 'a floor at rest')
    await w.js(`if (document.querySelector('.one').dataset.level !== 'room') [...document.querySelectorAll('[data-room-card] button')].find((b) => /Faster photos/.test(b.closest('[data-room-card]').textContent)).click()`)
    await w.until(`document.querySelector('.one').dataset.level === 'room' && document.querySelector('.one-stage[data-moving]') === null && [...document.querySelectorAll('.one-layer[data-here] button')].some((b) => b.textContent.trim() === 'See the proof')`, 'work to accept')
    await press('See the proof')
    await w.until(`document.querySelector('.proof [data-proof]') && document.querySelector('.one-stage[data-moving]') === null`, 'the proof')
    await sleep(900)
    await press('Accept')
    await w.until(`document.querySelector('[data-proof-confirm]:not([aria-disabled="true"], :disabled)')`, 'the question before it merges', 100)
    await sleep(700)
    await w.js(`seen.length = 0; document.querySelector('[data-proof-confirm]').click(); ${hold}`)
    if (hold === '') return
    await w.until(CLOSE, 'the proof to say it is accepted', 200)
    await sleep(500)
  }
  const CLOSE = `[...document.querySelectorAll('.one-layer[data-here] .proof button')].find((b) => b.textContent.trim() === 'Close')`
  const papers = `document.querySelectorAll('.one-feel__paper, .one-feel__slip').length`
  const leave = (w, then = '') => w.js(`seen.length = 0; ${CLOSE}.click(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); ${then}`)
  await dark.js(`await window.canvas.settings.set('one.light', true)`)
  await far.js(`document.querySelector('.one-stage').dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 300, clientX: 350, clientY: 350 }))`)
  await sleep(700)
  await Promise.all([accept(still), accept(dark), accept(far)])
  const set = await leave(a, `const s = document.querySelector('.proof.z8-sheet'); return { papers: ${papers}, sheet: s === null ? 'gone' : getComputedStyle(s).opacity }`)
  await a.until(`seen.some((s) => s.what === 'ring' && s.mark === 'done')`, 'the slip to land', 100)
  const landed = await a.js(`const q = (e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2] }, r = [...document.querySelectorAll('.one-feel__ring[data-mark="done"]')].pop(), l = [...document.querySelectorAll('.room__feed li:has(.room__you)')].pop(); return { ring: q(r), line: q(l), text: l.textContent, slip: seen.find((s) => s.what === 'slip')?.words, papers: ${papers}, moving: document.querySelector('.one-stage[data-moving]') !== null }`)
  ok('one.feel.page.12 an accepted proof folds as you leave it, and its slip comes down on the line that says it was accepted', set.papers === 2 && set.sheet === '0' && /recipe/.test(landed.slip ?? '') && /Accepted/.test(landed.text) && !landed.moving && Math.abs(landed.ring[0] - landed.line[0]) < 12 && Math.abs(landed.ring[1] - landed.line[1]) < 12 && landed.papers === 0, say({ set, landed }))
  await sleep(1500)
  const twice = await a.js(`return { slips: seen.filter((s) => s.what === 'slip').length, left: ${papers} }`)
  ok('one.feel.page.13 it goes home once, and nothing of it stays', twice.slips === 1 && twice.left === 0, say(twice))
  await leave(still)
  await still.until(`seen.some((s) => s.what === 'ring' && s.mark === 'done')`, 'the still ring', 60)
  const quietly = await still.js(`return { kinds: seen.filter((s) => s.mark === 'done').map((s) => s.what + s.moves), papers: seen.filter((s) => s.what === 'paper' || s.what === 'slip').length, ...(() => { const q = (e) => { const b = e.getBoundingClientRect(); return Math.round(b.top + b.height / 2) }, l = [...document.querySelectorAll('.room__feed li:has(.room__you)')].pop(); return { line: l.textContent, off: Math.abs(q(l) - q([...document.querySelectorAll('.one-feel__ring[data-mark="done"]')].pop())) } })() }`)
  ok('one.feel.page.14 with Reduce Motion nothing folds, and a still ring stands by the line that says it', quietly.papers === 0 && quietly.kinds.includes('ring0') && /Accepted/.test(quietly.line) && quietly.off < 12, say(quietly))
  // On the way to the room, somebody chooses the floor.
  const other = await leave(dark, `const was = ${papers}; [...document.querySelectorAll('.one-bar__path button')][0].click(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const s = document.querySelector('.proof.z8-sheet'); return { was, now: ${papers}, sheet: s === null ? 'gone' : getComputedStyle(s).opacity }`)
  await dark.until(`document.querySelector('.one').dataset.level === 'floor' && document.querySelector('.one-stage[data-moving]') === null`, 'the floor')
  ok('one.feel.page.15 chosen another way halfway, it is put away at once', other.was === 2 && other.now === 0 && other.sheet !== '0' && (await dark.js(`return ${papers}`)) === 0, say(other))
  // Pinched all the way out by hand, in a window so small that the floor has scrolled. The sheet has gone under the hand already.
  await far.js(`seen.length = 0; const at = document.querySelector('.proof.z8-sheet'); for (let i = 0; i < 40 && document.querySelector('.one').dataset.level === 'proof'; i += 1) { at.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 22, clientX: 350, clientY: 350 })); await new Promise((r) => setTimeout(r, 16)) }`)
  // Something else may be accepted just then. Ours is the ring that came with the words that say you did it.
  await far.until(`document.querySelector('.one').dataset.level === 'floor' && [...document.querySelectorAll('.one-feel__said')].some((s) => /^You accepted/.test(s.textContent))`, 'the slip to land on the floor', 150)
  const down = await far.js(`const q = (e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2].map(Math.round) }, card = [...document.querySelectorAll('[data-room-card]')].find((c) => /Faster photos/.test(c.textContent)); const ours = [...document.querySelectorAll('.one-feel__said')].find((s) => /^You accepted/.test(s.textContent)).previousElementSibling; return { ring: ours?.matches('.one-feel__ring[data-mark="done"]') ? q(ours) : [-1, -1], card: q(card), scrolled: Math.round(document.querySelector('.one-layer[data-one-level="floor"]').getBoundingClientRect().top), drew: seen.map((s) => s.what + ' ' + s.words) }`)
  ok('one.feel.page.16 pinched out to a floor that has scrolled, no paper comes from nowhere, and the slip lands on the card and says so', down.scrolled < -10 && Math.abs(down.ring[0] - down.card[0]) < 4 && Math.abs(down.ring[1] - down.card[1]) < 4 && !down.drew.some((d) => d.startsWith('paper')) && down.drew.some((d) => d.startsWith('slip')) && down.drew.some((d) => /^said You accepted/.test(d)), say(down))
  // Left alone, the proof goes out by itself, and that is a way home like any other.
  await accept(near, '')
  await near.until(`document.querySelector('.one').dataset.level === 'room' && seen.some((s) => s.what === 'slip') && document.querySelector('.one-feel__ring[data-mark="done"]') && ${papers} === 0`, 'the proof to go home by itself', 150)
  const alone = await near.js(`return seen.map((s) => s.what + ' ' + s.words)`)
  ok('one.feel.page.18 a proof that leaves by itself goes home too', alone.filter((d) => d.startsWith('slip')).length === 1 && alone.some((d) => d.startsWith('paper')), say(alone))
  page.close()
}).catch((e) => { ok(`one.feel threw: ${e.stack ?? e}`, false) }).finally(() => {
  clearTimeout(watchdog)
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length} of ${results.length} checks passed`)
  app.exit(bad.length === 0 ? 0 : 1)
})
