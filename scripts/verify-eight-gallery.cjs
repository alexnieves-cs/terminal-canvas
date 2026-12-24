/* Run with: npm run verify:eight:gallery   (macOS), or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-eight-gallery.cjs
   M1043. The One zoom parts, driven in a real window with real key events. What a
   source check cannot see: a prompt bar that sends in the middle of a Japanese word,
   a ground that goes on drawing over an idle canvas and drains a battery, thirty
   panes that make it stutter. Every part comes from the gallery (src/web/eight/). */
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)
// A software GL on a runner without a GPU still draws; without this Chromium gives none and the ground is never tested.
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
const watchdog = setTimeout(() => { console.log('FAIL  eight.gallery.watchdog did not finish in 120s'); app.exit(1) }, 120000)

app.whenReady().then(async () => {
  const gallery = await openGallery()
  const win = new BrowserWindow({ width: 1440, height: 900, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  // Shown, without taking the keyboard: a hidden window is composited about once a second on Linux, and its frame times mean nothing anywhere.
  win.showInactive()
  const wc = win.webContents
  const errors = []
  wc.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message) })
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
  const open = async (query) => { await win.loadURL(gallery.url(`plain&${query}`)); await js('await document.fonts.ready'); await sleep(400) }
  // A page first: the DevTools protocol never answers for a window that has none.
  await open('view=floor')
  wc.debugger.attach('1.3')
  const cdp = (method, params) => wc.debugger.sendCommand(method, params)
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  const KEYS = { Enter: 13, Escape: 27, Tab: 9, ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35, ' ': 32 }
  const key = async (name, { shift = false } = {}) => {
    const base = { key: name, code: name === ' ' ? 'Space' : name, windowsVirtualKeyCode: KEYS[name], modifiers: shift ? 8 : 0 }
    const text = name === 'Enter' ? '\r' : name === ' ' ? ' ' : undefined
    await cdp('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...base, ...(text ? { text } : {}) })
    await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    await sleep(40)
  }
  const type = async (text) => { await cdp('Input.insertText', { text }); await sleep(60) }
  const media = (value) => cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })

  // Said, not assumed: the CI Mac has Reduce Motion on, and with it everything here rests and is fast.
  const machine = await js(`return matchMedia('(prefers-reduced-motion: reduce)').matches`)
  await media('no-preference')
  // ── the prompt bar ────────────────────────────────────────────────────────
  const bar = () => js(`const t = document.querySelector('.z8-prompt textarea'); return { value: t.value, height: t.offsetHeight, tall: t.closest('form').dataset.tall === 'true', scrolls: getComputedStyle(t).overflowY, bar: t.closest('form').offsetHeight, focus: document.activeElement === t }`)
  const line = () => js(`return document.querySelector('.z8-line').textContent`)
  await js(`document.querySelector('.z8-prompt .z8-btn').click()`)
  const empty = { ...(await bar()), line: await line() }
  ok('eight.prompt.1 with nothing to send, Start puts you in the field and starts nothing', empty.focus && !empty.line.startsWith('Started'), say(empty))
  const one = await bar()
  await type('Let members export')
  await key('Enter', { shift: true })
  await type('every recipe')
  const two = await bar()
  await type(' and keep the photos'.repeat(40))
  const many = await bar()
  ok('eight.prompt.2 the bar grows with its text, breaks a line on Shift and Enter, and past its limit scrolls instead', two.value === 'Let members export\nevery recipe' && two.height > one.height && many.height > two.height && many.height <= 168 && many.scrolls === 'auto' && two.scrolls === 'hidden', say({ one: one.height, two: two.height, many: many.height, scrolls: many.scrolls }))
  await cdp('Input.imeSetComposition', { text: 'レシピ', selectionStart: 3, selectionEnd: 3 })
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true, cancelable: true }))`)
  const composing = await line()
  await cdp('Input.insertText', { text: 'レシピ' })
  await key('Enter')
  await sleep(120)
  const sent = { ...(await bar()), line: await line() }
  ok('eight.prompt.3 Enter sends and empties the bar, but not while a word is being composed', !composing.startsWith('Started') && sent.line.startsWith('Started: Let members export') && sent.value === '' && sent.bar === one.bar && sent.focus, say({ composing, sent }))
  // Typed one letter at a time across the wrap: the layout may change once, never back and forth.
  const flips = await js(`const t = document.querySelector('.z8-prompt textarea'), f = t.closest('form'); let n = 0, was = f.dataset.tall
    for (const c of 'the retry must never take a second charge from the same card today') { document.execCommand('insertText', false, c); await new Promise(requestAnimationFrame); if (f.dataset.tall !== was) { n++; was = f.dataset.tall } } return { n, tall: was }`)
  ok('eight.prompt.4 typing across the wrap changes the layout once and never flickers', flips.n === 1 && flips.tall === 'true', say(flips))
  await js(`const t = document.querySelector('.z8-prompt textarea'); t.select(); document.execCommand('delete')`)
  await type('hi')
  await key('Enter', { shift: true })
  const broke = await bar()
  await js(`const t = document.querySelector('.z8-prompt textarea'); t.select(); document.execCommand('delete')`)
  const folded = await bar()
  ok('eight.prompt.8 a line broken after two letters and then cleared folds the bar back', broke.tall && !folded.tall && folded.bar === one.bar, say({ broke: broke.bar, folded: folded.bar }))
  const chips = () => js(`return [...document.querySelectorAll('.z8-prompt__files li')].map((x) => x.textContent)`)
  await js(`const t = document.querySelector('.z8-prompt textarea'), d = new DataTransfer(); d.items.add(new File(['a'], 'shot.png', { type: 'image/png' })); t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }))`)
  const pasted = await chips()
  const cell = await js(`const t = document.querySelector('.z8-prompt textarea'), d = new DataTransfer(); d.setData('text/plain', 'a cell'); d.items.add(new File(['a'], 'cell.png', { type: 'image/png' })); const e = new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }); t.dispatchEvent(e); return e.defaultPrevented`)
  const dropped = await js(`let leaked = 0; const count = () => leaked++; window.addEventListener('drop', count)
    const f = document.querySelector('.z8-prompt'), d = new DataTransfer(); d.items.add(new File(['a'], 'recipes.csv', { type: 'text/csv' }))
    const fire = (n, el, to) => el.dispatchEvent(new DragEvent(n, { relatedTarget: to, dataTransfer: d, bubbles: true, cancelable: true }))
    const wait = () => new Promise((r) => setTimeout(r, 40))
    fire('dragenter', f); fire('dragenter', f.querySelector('textarea')); fire('dragleave', f, f.querySelector('textarea')); await wait(); const during = f.dataset.over === 'true'
    fire('drop', f); await wait(); window.removeEventListener('drop', count); return { during, after: f.dataset.over === 'true', leaked }`)
  const both = await chips()
  ok('eight.prompt.5 a pasted picture and a dropped file attach, a pasted cell stays words, and the canvas behind never sees the drop', pasted.length === 1 && !cell && both.length === 2 && dropped.during && !dropped.after && dropped.leaked === 0, say({ pasted, cell, both, dropped }))
  const stuck = await js(`const f = document.querySelector('.z8-prompt'), d = new DataTransfer(); d.items.add(new File(['a'], 'x.csv')); f.querySelector('.z8-btn').dispatchEvent(new DragEvent('dragenter', { dataTransfer: d, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 40)); const on = f.dataset.over === 'true'; await new Promise((r) => setTimeout(r, 900)); return { on, still: f.dataset.over === 'true' }`)
  ok('eight.prompt.7 a drag that ends without saying so does not leave its overlay on the bar', stuck.on && !stuck.still, say(stuck))
  // Keyboard only: from the field, forward through every control, then remove a file, then send.
  await js(`document.querySelector('.z8-prompt__orb').focus()`)
  const order = []
  for (let i = 0; i < 7; i++) { order.push(await js(`const a = document.activeElement; return a.getAttribute('aria-label') ?? a.textContent`)); await key('Tab') }
  await js(`document.querySelector('.z8-prompt__files button').focus()`)
  await key(' ')
  const removed = { chips: await chips(), focus: (await bar()).focus }
  ok('eight.prompt.6 every control is reached by Tab, and removing a file hands the keyboard back to the field', ['What the lead has been doing', 'Say what you want done', 'Attach a file', 'Speak', 'Start'].every((n) => order.includes(n)) && removed.chips.length === 1 && removed.focus, say({ order, removed }))

  const told = async () => (await line()).replace(/Undo$/, '')
  // ── names in the words ────────────────────────────────────────────────────
  await open('view=floor')
  await js(`document.querySelector('.z8-prompt textarea').focus()`)
  const plain = await js(`return document.querySelector('.z8-prompt__marks') === null`)
  await type('Ask Ada to look at src/export.ts ')
  // Each name's tint against the same letters in the field: a copy of the field's own box, measured letter by letter.
  const fits = () => js(`const t = document.querySelector('.z8-prompt textarea'), box = t.getBoundingClientRect(), css = getComputedStyle(t)
    const twin = document.createElement('div'); for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'fontVariationSettings', 'letterSpacing', 'padding', 'boxSizing', 'whiteSpace', 'overflowWrap', 'wordBreak', 'textAlign']) twin.style[k] = css[k]
    Object.assign(twin.style, { position: 'fixed', left: box.left + 'px', top: box.top - t.scrollTop + 'px', width: t.clientWidth + 'px' }); twin.textContent = t.value + '\u200b'; t.closest('.z8-prompt__field').append(twin)
    const off = [...document.querySelectorAll('.z8-prompt__marks mark')].map((m) => { const r = document.createRange(), i = t.value.lastIndexOf(m.textContent, m.dataset.at === '0' ? t.value.indexOf(m.textContent) : Infinity); r.setStart(twin.firstChild, i); r.setEnd(twin.firstChild, i + m.textContent.length); const a = r.getBoundingClientRect(), b = m.getBoundingClientRect(); return [m.textContent, Math.round(Math.abs(a.left - b.left) + Math.abs(a.right - b.right) + Math.abs(a.top - b.top) - 0)] })
    twin.remove(); return off`)
  const near = (list) => list.length > 0 && list.every(([, off]) => off <= 4)
  const short = await fits()
  await type('and then tell everybody in the other rooms what came of it, one after another, before the evening. '.repeat(4) + 'Then Payments')
  const deep = { fits: await fits(), scrolled: await js(`const t = document.querySelector('.z8-prompt textarea'), l = document.querySelector('.z8-prompt__marks'); return { by: t.scrollTop, same: t.scrollTop === l.scrollTop }`) }
  ok('eight.marks.1 with no names there is no layer, and with them each tint lies on its own word, wrapped and scrolled as the field is', plain && short.length === 2 && near(short) && near(deep.fits) && deep.scrolled.by > 0 && deep.scrolled.same, say({ plain, short, deep }))
  const opens = () => js(`return document.querySelector('.z8-prompt__open span')?.textContent ?? null`)
  const barBefore = await bar()
  // Being written, it can be opened and offers nothing: the button takes a line of its own, and the bar would jump at every name.
  const writing = await opens()
  await js(`const t = document.querySelector('.z8-prompt textarea'), n = t.value.length; t.setSelectionRange(n - 2, n - 2)`)
  await sleep(60)
  const inName = await opens()
  const clear = await js(`const b = document.querySelector('.z8-prompt__open').getBoundingClientRect(), p = document.querySelector('.z8-prompt__paper').getBoundingClientRect(), t = document.querySelector('.z8-prompt textarea').getBoundingClientRect(); return b.top >= p.top && b.bottom <= t.top + 1 && b.height >= 32`)
  const seen = await js(`const css = getComputedStyle(document.querySelector('.z8-prompt__marks mark')); return !/, 0\\)$|transparent/.test(css.backgroundColor) && css.textDecorationLine === 'underline'`)
  await cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 4 })
  await sleep(60)
  const byKey = { line: await told(), kept: (await bar()).value === barBefore.value }
  await js(`const t = document.querySelector('.z8-prompt textarea'); t.setSelectionRange(5, 5); t.scrollTop = 0`)
  await sleep(60)
  const inAda = await opens()
  await key('Tab')
  const tabbed = await js(`return document.activeElement.className`)
  await key(' ')
  const byButton = await told()
  await js(`const t = document.querySelector('.z8-prompt textarea'); t.focus(); t.setSelectionRange(1, 1)`)
  await sleep(60)
  const outside = await opens()
  const steady = (await bar()).bar === barBefore.bar
  const press = async (sel, modifiers, from = 0.5) => {
    const p = await js(`const b = document.querySelector('${sel}').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height * ${from} }`)
    // As long as a finger is down: what the press itself moves has moved by then.
    for (const kind of ['mousePressed', 'mouseReleased']) { await cdp('Input.dispatchMouseEvent', { type: kind, ...p, button: 'left', clickCount: 1, modifiers }); await sleep(90) }
  }
  await press('.z8-prompt__marks [data-kind="file"]', 0)
  const click = await told()
  // Near its top, with the caret elsewhere: the line for the button comes in while the finger is down, and moves the word.
  await js(`document.querySelector('.z8-prompt textarea').setSelectionRange(1, 1)`)
  await sleep(60)
  await press('.z8-prompt__marks [data-kind="file"]', 4, 0.12)
  const held = await told()
  ok('eight.marks.2 a name opens from ⌘Enter, from the button Tab reaches next and from a ⌘-click, and a plain click, or the caret elsewhere, opens nothing', inName === 'Open Payments, a room' && byKey.line === 'Started: opened Payments, a room' && byKey.kept && inAda === 'Open Ada, an agent' && tabbed === 'z8-prompt__open' && byButton === 'Started: opened Ada, an agent' && writing === null && clear && seen && outside === null && click === byButton && held === 'Started: opened src/export.ts, a file' && steady, say({ writing, clear, seen, inName, byKey, inAda, tabbed, byButton, outside, click, held, steady }))
  // The key can come before the page has said where the caret is, and then it either starts work nobody meant to start or opens a name instead of sending.
  const write = (text) => js(`const t = document.querySelector('.z8-prompt textarea'); t.focus(); t.select(); document.execCommand('insertText', false, ${JSON.stringify(text)})`)
  const quick = []
  for (let i = 0; i < 3; i += 1) {
    await write('Tell'); await sleep(80)
    await js(`document.execCommand('insertText', false, ' Ada'); document.querySelector('.z8-prompt textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }))`)
    await sleep(60); quick.push(await told())
    await js(`document.execCommand('insertText', false, ' go'); document.querySelector('.z8-prompt textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true }))`)
    await sleep(60); quick.push(await told())
  }
  ok('eight.marks.3 ⌘Enter goes by where the caret is and not by where it was', quick.every((q, i) => q === (i % 2 === 0 ? 'Started: opened Ada, an agent' : 'Started: Tell Ada go')), say(quick))

  // ── a choice and a sheet ──────────────────────────────────────────────────
  await open('view=parts')
  await js(`document.querySelector('.z8-choice [aria-checked="true"]').focus()`)
  await key('ArrowRight')
  const choice = () => js(`const c = document.querySelector('.z8-choice'); return { on: c.querySelector('[aria-checked="true"]').textContent, focus: document.activeElement.textContent, stops: c.querySelectorAll('[tabindex="0"]').length }`)
  const right = await choice()
  await key('ArrowRight')
  const round = await choice()
  ok('eight.choice.1 the arrows move the choice and wrap, with one Tab stop', right.on === 'Go ahead' && right.focus === 'Go ahead' && round.on === 'Ask me' && round.stops === 1, say({ right, round }))
  await js(`const b = [...document.querySelectorAll('.z8-btn')].find((x) => x.textContent === 'Open a sheet over everything'); b.focus(); b.click()`)
  await sleep(500)
  const inside = []
  for (let i = 0; i < 6; i++) { await key('Tab'); inside.push(await js(`return document.activeElement.closest('.z8-sheet[data-modal]') !== null`)) }
  // The button in use goes away: the keyboard falls to the page, and the sheet must still hear it.
  const fell = await js(`const b = document.querySelector('.z8-sheet[data-modal] .z8-btn'); b.focus(); b.disabled = true; b.blur(); return document.activeElement === document.body`)
  await key('Tab')
  const caught = await js(`const at = document.activeElement.closest('.z8-sheet[data-modal]') !== null; document.activeElement.blur(); return at`)
  await key('Escape')
  const closed = await js(`return { open: document.querySelector('.z8-sheet[data-modal]') !== null, focus: document.activeElement.textContent }`)
  ok('eight.sheet.1 a modal sheet keeps Tab inside, Escape closes it, and focus goes back to what opened it', inside.every(Boolean) && fell && caught && !closed.open && closed.focus === 'Open a sheet over everything', say({ inside, fell, caught, closed }))

  const drawn = async (ms) => { const a = await js('return window.eightGround.frames'); await sleep(ms); return (await js('return window.eightGround.frames')) - a }
  await open('edge&plain')
  await sleep(400)
  await js(`document.querySelector('[data-layer]').focus()`)
  await key('Tab')
  await js(`document.querySelector('[data-layer]').focus()`)
  await key('Escape')
  const layer = await js(`return document.querySelector('output').textContent`)
  await js(`document.activeElement.blur()`)
  await key('Escape')
  const answered = await js(`return document.querySelector('output').textContent`)
  await key('Escape')
  const inTurn = await js(`return document.querySelector('output').textContent`)
  ok('eight.sheet.2 of two sheets that open together the inner one answers, then the outer, and neither takes keys from a layer above them', layer === '' && answered === 'inner ' && inTurn === 'inner outer ', say({ layer, answered, inTurn }))
  await js(`window.go = window.eightPause()`)
  await sleep(300)
  const paused = await js(`return document.querySelector('i')?.textContent === 'Waiting'`)
  await js(`window.go()`)
  await sleep(500)
  const resumed = await js(`return { flat: document.querySelector('.z8-ground').hasAttribute('data-flat'), canvases: document.querySelectorAll('.z8-ground > canvas').length }`)
  const lit = await drawn(1000)
  ok('eight.ground.7 the ground comes back, lights and all, after React puts it away and shows it again', paused && !resumed.flat && resumed.canvases === 1 && lit > 3, say({ paused, resumed, lit }))

  // ── the ground ────────────────────────────────────────────────────────────
  await open('view=thirty&quiet')
  await sleep(1500)
  const painted = await js('return window.eightGround.frames')
  const quiet = await drawn(1500)
  ok('eight.ground.1 with nobody at work the ground has been drawn and then draws nothing at all', painted > 0 && quiet === 0, say({ painted, quiet }))
  // The lights fade in first, and a fade draws every frame.
  await open('view=thirty')
  await sleep(3500)
  const busy = await drawn(2000)
  ok('eight.ground.2 with agents at work it drifts, and at no more than 26 frames a second', busy >= 4 && busy <= 54, say({ in2s: busy }))
  await js(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))`)
  await sleep(300)
  const hidden = await drawn(1200)
  await js(`delete document.hidden; document.dispatchEvent(new Event('visibilitychange'))`)
  const back = await drawn(1200)
  ok('eight.ground.3 a hidden window stops it, and showing the window starts it again', hidden === 0 && back > 3, say({ hidden, back }))
  // A bad number from a caller must not outlive the call that brought it.
  await js(`window.eightLights([{ id: 'a', x: NaN, y: 10, state: 'build', weight: 1 }, { id: 'b', x: 10, y: 10, state: 'build', weight: NaN }])`)
  await sleep(2500)
  await js(`window.eightLights([])`)
  await sleep(2500)
  const poisoned = await drawn(900)
  ok('eight.ground.5 a light with a bad number is left out, and the ground still comes to rest', poisoned === 0, say({ poisoned }))
  // Something can wait for a person all night. It breathes at first, and then it only glows.
  await js(`window.eightLights([{ id: 'n', x: 200, y: 200, state: 'need', weight: 1 }])`)
  await sleep(1500)
  const calls = await drawn(1000)
  await js(`const now = performance.now.bind(performance); performance.now = () => now() + 21000`)
  await sleep(5000)
  const waits = await drawn(900)
  ok('eight.ground.6 something waiting for you breathes, and after 20 seconds the ground rests', calls > 3 && waits === 0, say({ calls, waits }))
  await open('view=thirty')
  await media('reduce')
  await sleep(900)
  const still = await drawn(1200)
  const running = await js(`return document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().duration > 1).map((a) => a.animationName ?? a.transitionProperty)`)
  ok('eight.ground.4 Reduce Motion stops the ground and every animation in the parts', still === 0 && running.length === 0, say({ still, running }))
  await media('no-preference')

  // ── speed ─────────────────────────────────────────────────────────────────
  const measure = () => js(`const t = []; let last = performance.now(); const end = last + 6000
    while (last < end) { const at = await new Promise(requestAnimationFrame); t.push(at - last); last = at }
    const s = t.slice(5).sort((a, b) => a - b), q = (p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(1)
    return { frames: s.length, median: q(0.5), p95: q(0.95), worst: q(1) }`)
  await open('view=thirty&quiet')
  await sleep(1200)
  const rest = await measure()
  await open('view=thirty')
  await sleep(1200)
  const before = await js('return window.eightGround.frames')
  const work = { ...(await measure()), ground: (await js('return window.eightGround.frames')) - before }
  const gpu = await js(`const g = document.createElement('canvas').getContext('webgl'), i = g?.getExtension('WEBGL_debug_renderer_info'); return i ? g.getParameter(i.UNMASKED_RENDERER_WEBGL) : 'none'`)
  console.log(`MEASURED  thirty panes, frame time in ms, on ${gpu}\n  nothing moving ${say(rest)}\n  everything moving ${say(work)}`)
  // Linux runners draw GL on the processor, so only a Mac's number is a judgement.
  ok('eight.speed.1 thirty panes over a fully lit ground keep the median frame under 34 ms on a Mac', work.ground > 20 && (process.platform !== 'darwin' || work.median < 34), say({ rest, work, gpu }))

  ok('eight.gallery.1 no part logged an error', errors.length === 0, say(errors.slice(0, 4)))
  gallery.close()
  clearTimeout(watchdog)
  const failed = results.filter((r) => !r.pass)
  // The numbers go on the summary, the one line the Mac job's log keeps from a green run (verify-full.yml, `only`).
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed. Thirty panes on ${process.platform}, ms: working ${say(work)}, at rest ${say(rest)}, ${gpu}, Reduce Motion ${machine ? 'on' : 'off'} on this machine`)
  if (failed.length > 0) console.log(`FAILED: ${failed.map((r) => r.n).join(', ')}`)
  app.exit(failed.length > 0 ? 1 : 0)
}).catch((error) => { console.log(`FAIL  eight.gallery threw: ${error?.stack ?? error}`); app.exit(1) })
