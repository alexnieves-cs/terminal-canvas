// suite: electron
/* M1100. With the One zoom window open over the REAL canvas: every shortcut the
   app has, the bare keys that act on a selection, and undo, redo, copy and
   paste from the menu change nothing under it, and still reach what has the
   keyboard in the new window. Closed again, the same keys work as before.

   Each negative has its positive here: the same key, uncovered, does act. A
   suite whose keys never arrived would otherwise be green forever.
   Run with: npm run build, then this file under Electron. */
let runPanelsSuite
try { ({ runPanelsSuite } = require('./panels-harness.cjs')) } catch (error) { console.error('FAIL  harness failed to load:', error); process.exit(1) }
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { transformSync } = require('esbuild')

const shortcuts = (() => {
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', transformSync(readFileSync(join(__dirname, '../src/shared/shortcuts.ts'), 'utf8'), { loader: 'ts', format: 'cjs' }).code)(mod, mod.exports, () => ({}))
  return mod.exports
})()

/** A keydown for each chord in the one registry, then the keys with no chord that the canvas acts on. */
const NAMES = { BracketLeft: '[', BracketRight: ']', Backslash: '\\', Slash: '/', Period: '.', Comma: ',', Space: ' ', Equal: '=', Minus: '-' }
const keyOf = (code) => NAMES[code] ?? (/^(Key|Digit)/.test(code) ? code.replace(/^(Key|Digit)/, '').toLowerCase() : code)
const chords = shortcuts.SHORTCUTS.map((row) => ({ id: row.id, p: shortcuts.parseChord(row.chord) })).filter((r) => r.p !== null)
  .map(({ id, p }) => ({ id, init: { code: p.code, key: keyOf(p.code), metaKey: p.meta, altKey: p.alt, shiftKey: p.shift, ctrlKey: p.ctrl } }))
const bare = ['Delete', 'Backspace', 'Enter', 'Tab', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ...'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => `Key${c.toUpperCase()}`), 'Digit1', 'Digit2', 'Digit3', 'Escape']
  .flatMap((code) => [{ id: code, init: { code, key: keyOf(code) } }, { id: `⇧${code}`, init: { code, key: keyOf(code), shiftKey: true } }])
const more = ['Equal', 'Minus', 'Digit4', 'KeyD', 'KeyP', 'KeyA', 'KeyG', 'KeyE', 'Comma', 'Backspace'].map((code) => ({ id: `⌘${code}`, init: { code, key: keyOf(code), metaKey: true } }))

const WATCHDOG_MS = 60000 // about 25 s alone in the cloud container; the Mac runner has not been measured yet

runPanelsSuite('covered', WATCHDOG_MS, async (ctx) => {
  const { IPC_EVENTS, requestFromRendererWith, attachPtyLifecycle, ok, ptyManager, settle, sleep, waitUntil, wc, win } = ctx
  attachPtyLifecycle(win, () => ptyManager.detachAll())
  const js = (code) => wc.executeJavaScript(code)
  const written = []
  const realWrite = ptyManager.write.bind(ptyManager)
  ptyManager.write = (...args) => { written.push(JSON.stringify(args)); return realWrite(...args) }

  // What a person would find changed on stepping back. Not what a running program prints: a terminal draws by itself.
  const state = () => js(`(() => JSON.stringify({
    panels: [...document.querySelectorAll('.world [data-panel-id]')].filter((e) => !e.classList.contains('panel__terminal')).map((e) => [e.getAttribute('data-panel-id'), e.style.left, e.style.top, e.style.width, e.style.height, /selected/.test(e.className)]),
    view: window.__m4aViewport(), focused: window.__m4aFocusedId(),
    page: document.querySelector('.app').getAttribute('class'),
    parts: [...document.querySelectorAll('.app [role="dialog"], .app aside, .app nav, .app [data-page], .palette, [role="menu"]')].map((e) => [e.tagName, e.className, e.hidden, e.offsetWidth]),
    portals: [...document.body.children].filter((e) => !e.classList.contains('one')).map((e) => [e.tagName, e.id, e.childElementCount]),
    stored: Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])
  }))()`)
  // `nobody`: nothing has the keyboard, which is where focus falls when the thing that had it goes away. The canvas takes that for its own.
  const press = (list, nobody = false) => js(`(async () => {
    if (${nobody}) document.activeElement?.blur()
    for (const init of ${JSON.stringify(list.map((k) => k.init))}) {
      const at = document.activeElement ?? document.body
      at.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true, composed: true }))
      at.dispatchEvent(new KeyboardEvent('keyup', { ...init, bubbles: true, cancelable: true, composed: true }))
      await new Promise((r) => setTimeout(r, 15))
    }
    return true
  })()`)
  const count = () => js(`document.querySelectorAll('.world .panel[data-panel-id]').length`)
  const setOne = async (on) => {
    await js(`window.canvas.settings.set('labs.oneZoom', ${on})`)
    // In the app main says so on every write; this harness registers the write alone.
    wc.send(IPC_EVENTS.SETTINGS_CHANGED, 'labs.oneZoom')
    const there = await waitUntil(async () => (await js(`document.querySelector('.one') !== null`)) === on, 8000)
    await settle()
    return there
  }

  // Two running terminals: `mine` has the canvas's keyboard and is the one undo would take away, `other` is for the new window.
  const running = () => js(`window.__m4aSessions().filter((s) => s.spawned).map((s) => s.id)`)
  const spawn = async (title) => {
    const had = await running()
    wc.send(IPC_EVENTS.PRESET_SPAWN, { cwd: require('node:os').homedir(), args: ['-l'], title, focus: true })
    return waitUntil(async () => (await running()).find((id) => !had.includes(id)) ?? null, 8000)
  }
  const other = await spawn('for the new window')
  const mine = await spawn('made last')
  await settle()

  // The positives first, on the open canvas.
  const before = await count()
  wc.send(IPC_EVENTS.EDIT_UNDO); await settle()
  const undone = await count()
  wc.send(IPC_EVENTS.EDIT_REDO); await settle()
  const redone = await count()
  const scale = await js(`window.__m4aScale()`)
  await press([more[1]], true); await settle()
  const zoomed = await js(`window.__m4aScale()`)
  // The selection a stray Delete takes away: an object on the canvas, not a terminal.
  const plan = (line) => requestFromRendererWith(wc, IPC_EVENTS.CANVAS_PLAN, { line }, null, 5000)
  const shape = async (text) => { await plan(`shape-add decision ${text}`); await settle(); return js(`[...document.querySelectorAll('.shape[data-panel-id]')].pop()?.getAttribute('data-panel-id') ?? null`) }
  const select = async (id) => { await js(`window.__m50Select([${JSON.stringify(id)}])`); await settle() }
  const has = (id) => js(`document.querySelector('.world [data-panel-id=${JSON.stringify(id)}]') !== null`)
  const doomed = await shape('Delete takes this one')
  await select(doomed)
  const hadDoomed = await has(doomed)
  await press(bare.slice(0, 1), true); await settle()
  const deleted = hadDoomed && !(await has(doomed))
  ok('one-floor-covered.open.1 with the new window closed these reach the canvas: undo takes a panel away, redo brings it back, ⌘− zooms out, Delete removes what is selected',
    typeof mine === 'string' && typeof other === 'string' && undone === before - 1 && redone === before && zoomed < scale && deleted, JSON.stringify({ deleted, before, undone, redone, scale, zoomed }))

  // Undo took `mine` away and redo brought it back stopped, so the one to aim at is spawned again.
  const object = await shape('Delete must not take this one')
  const aimed = await spawn('has the keyboard underneath')
  await waitUntil(async () => (await js(`window.__m4aFocusedId()`)) === aimed, 5000)
  await select(object)
  // Stand-ins for what the app keeps on the body: one open, one already inert by its owner.
  const inert = () => js(`['.app', '#portal', '#owned'].map((q) => document.querySelector(q).inert)`)
  await js(`(() => { for (const id of ['portal', 'owned']) { const d = document.createElement('div'); d.id = id; d.className = 'mv'; d.inert = id === 'owned'; d.append(document.createElement('button')); document.body.append(d) } return true })()`)
  // Menus the current app keeps mounted while closed. Radix gives Escape to the layer mounted last, open or not.
  const menus = () => js(`document.querySelectorAll('[role="menu"][data-state="closed"]').length`)
  const escapeTaken = () => js(`(() => { const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); document.querySelector('.one').dispatchEvent(e); return e.defaultPrevented })()`)
  const menusOpen = await menus()
  const open = await setOne(true)
  const under = await inert()
  const holds = await js(`document.querySelector('.one').contains(document.activeElement)`)
  const still = await state()
  const aim = JSON.parse(still)
  written.length = 0
  await press(bare); await press(bare, true); await settle()
  const afterBare = await state()
  await press([...chords, ...more]); await press([...chords, ...more], true); await settle(); await sleep(400)
  const afterChords = await state()
  const firstDiff = (a, b) => { const x = JSON.parse(a), y = JSON.parse(b); return Object.keys(x).filter((k) => JSON.stringify(x[k]) !== JSON.stringify(y[k])).map((k) => `${k}: ${JSON.stringify(x[k]).slice(0, 300)} -> ${JSON.stringify(y[k]).slice(0, 300)}`).join(' | ') }
  ok('one-floor-covered.keys.1 with it open and an object selected underneath, no bare key changes anything there', open && aim.panels.some((p) => p[0] === object && p[5]) && still === afterBare, firstDiff(still, afterBare))
  ok(`one-floor-covered.keys.2 nor does any of the app's ${chords.length} shortcuts`, chords.length > 40 && open && afterBare === afterChords, firstDiff(afterBare, afterChords))

  ok('one-floor-covered.keys.3 Escape reaches the new window with nothing of the app underneath having taken it, or it could never leave a room', menusOpen > 0 && !(await escapeTaken()) && (await menus()) === 0, JSON.stringify({ menusOpen, covered: await menus() }))

  // The page may not write the clipboard of a window without focus, and this one has none on a build machine: what it asks to write is kept instead.
  await js(`(() => { window.__copied = []; navigator.clipboard.writeText = (t) => { window.__copied.push(t); return Promise.resolve() }; return true })()`)
  const copiedNow = () => js(`window.__copied.splice(0)`)
  // That link would open New task on the open canvas (useCanvasClipboard).
  for (const [channel, payload] of [[IPC_EVENTS.EDIT_UNDO], [IPC_EVENTS.EDIT_REDO], [IPC_EVENTS.EDIT_COPY], [IPC_EVENTS.EDIT_PASTE, 'https://github.com/acme/api/issues/42']]) wc.send(channel, payload)
  await settle()
  const afterEdits = await state()
  const kept = await copiedNow()
  ok('one-floor-covered.edit.1 undo, redo, copy and paste with nothing to act on in the new window act on nothing: no panel changes, nothing is typed into an agent, nothing is copied',
    afterChords === afterEdits && written.length === 0 && kept.length === 0, JSON.stringify({ diff: firstDiff(afterChords, afterEdits), written, kept }))

  // A field in the new window.
  await js(`(() => { const f = document.createElement('input'); f.id = 'field'; f.value = 'ab'; document.querySelector('.one').append(f); f.focus(); f.setSelectionRange(1, 1); return document.activeElement === f })()`)
  wc.send(IPC_EVENTS.EDIT_PASTE, 'XY'); await settle()
  const pasted = await js(`document.getElementById('field').value`)
  wc.send(IPC_EVENTS.EDIT_UNDO); await settle()
  const undoneField = await js(`document.getElementById('field').value`)
  wc.send(IPC_EVENTS.EDIT_REDO); await settle()
  await js(`document.getElementById('field').select()`)
  wc.send(IPC_EVENTS.EDIT_COPY); await settle()
  const copied = await copiedNow()
  ok('one-floor-covered.edit.2 in a field of the new window all four do what they say, and only there',
    pasted === 'aXYb' && undoneField === 'ab' && copied.join('|') === 'aXYb' && written.length === 0 && (await state()) === afterEdits, JSON.stringify({ pasted, undoneField, copied, written }))

  // A terminal in the new window: its own host, moved there, as the screens lane will do it. Not the one the canvas has focused.
  const moved = await js(`(() => { const h = document.querySelector('.panel__terminal[data-panel-id="${other}"]'); if (!h) return 'no host'; document.getElementById('field').remove(); window.__home = h.parentElement; document.querySelector('.one').append(h); h.querySelector('textarea').focus(); return document.activeElement.closest('.one') !== null })()`)
  wc.send(IPC_EVENTS.EDIT_PASTE, 'for-this-one'); await settle()
  const got = [...written]
  wc.send(IPC_EVENTS.EDIT_UNDO); await settle()
  await js(`(() => { window.__home.append(document.querySelector('.one .panel__terminal')); return true })()`)
  ok('one-floor-covered.edit.3 a paste goes to the terminal that has the keyboard, once, and not to the one focused underneath; undo there closes no panel',
    moved === true && got.length === 1 && got[0].includes('for-this-one') && got[0].includes(other) && (await count()) === before + 1, JSON.stringify({ moved, got, other, aimed }))

  const answers = {}
  for (const kind of ['new-task', 'new-panel', 'spawn-saved', 'save-command', 'tidy', 'flip', 'reset', 'feedback']) {
    wc.send(IPC_EVENTS.ONE_COMMAND, { kind })
    await sleep(60)
    answers[kind] = await js(`document.querySelector('.one [role="status"]').textContent`)
  }
  wc.send(IPC_EVENTS.ONE_COMMAND, { kind: 'show', panelId: aimed }); await sleep(60)
  answers.show = await js(`document.querySelector('.one [role="status"]').textContent`)
  wc.send(IPC_EVENTS.ONE_COMMAND, { kind: 'show', panelId: 'elsewhere' }); await sleep(60)
  answers.elsewhere = await js(`document.querySelector('.one [role="status"]').textContent`)
  const first = await js(`(window.__said = document.querySelector('.one [role="status"]').firstChild) !== null`)
  wc.send(IPC_EVENTS.ONE_COMMAND, { kind: 'show', panelId: 'elsewhere' }); await sleep(60)
  const again = first && await js(`document.querySelector('.one [role="status"]').firstChild !== window.__said`)
  ok('one-floor-covered.menu.2 the same answer twice is new to a screen reader, and an agent this workspace does not hold is not called roomless',
    again && /not in this workspace/.test(answers.elsewhere) && /not in a room/.test(answers.show), JSON.stringify({ again, answers }))
  ok('one-floor-covered.menu.1 a menu command that belongs to the canvas gets an answer of its own in the new window, never silence',
    new Set(Object.values(answers)).size === 10 && Object.values(answers).every((a) => a !== ''), JSON.stringify(answers))

  const closed = await setOne(false)
  const back = await inert()
  await js(`(() => { document.getElementById('portal').remove(); document.getElementById('owned').remove(); return true })()`)
  ok('one-floor-covered.inert.1 the app and what it has open on the body take no focus while covered, the new window has the keyboard, and closing gives back exactly what was taken',
    under.every(Boolean) && holds && JSON.stringify(back) === '[false,false,true]', JSON.stringify({ under, holds, back }))
  await js(`window.__m50Select([])`)
  const scaleBack = await js(`window.__m4aScale()`)
  await press([more[1]]); await settle()
  const zoomedBack = await js(`window.__m4aScale()`)
  wc.send(IPC_EVENTS.EDIT_UNDO); await settle()
  ok('one-floor-covered.open.2 closed again, the canvas hears both the keys and the menu',
    closed && zoomedBack < scaleBack && (await count()) === before, JSON.stringify({ closed, scaleBack, zoomedBack, n: await count(), before }))

  // Starting a chat from the new window selects its panel, and the current app's inspector mounts underneath with a menu of its own.
  await js(`window.__m50Select([])`); await settle()
  const inspector = () => js(`document.querySelector('[data-inspector-menu]') !== null || document.querySelector('.shell__inspector, .inspector') !== null`)
  // By name: the inspector's own menu is new in the second look, so a count could hide one that was lost.
  const names = () => js(`[...document.querySelectorAll('[role="menu"][data-state="closed"]')].map((m) => m.className)`)
  const menusBefore = await names()
  await setOne(true)
  await spawn('started while covered'); await settle(); await sleep(300)
  const mounted = await inspector(), taken = await escapeTaken()
  await setOne(false)
  const menusAfter = await names()
  ok('one-floor-covered.keys.4 nor after a panel is started while covered; closed again, every one of those menus is back', mounted && !taken && menusBefore.length > 0 && menusBefore.every((n) => menusAfter.includes(n)), JSON.stringify({ mounted, taken, menusBefore, menusAfter }))

  // The View menu open at the moment this window opens: it has to finish closing under there, and work again after.
  const view = async () => {
    const p = await js(`(() => { const r = document.querySelector('.shell__view-trigger').getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
    for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, ...p, button: 'left', clickCount: 1 })
    return (await waitUntil(() => js(`(() => { const m = document.querySelector('.shell__view-menu'); return m !== null && !m.hidden && m.getBoundingClientRect().height > 0 })()`), 2000)) === true
  }
  // A window on a build machine has no focus, and without it no focus event is sent: the menu would not hear that the keyboard left.
  if (!wc.debugger.isAttached()) wc.debugger.attach('1.3')
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  const viewOpen = await view()
  await setOne(true)
  const gone = await waitUntil(() => js(`document.querySelector('.shell__view-menu') === null`), 2000)
  const stuck = await escapeTaken()
  await setOne(false); await settle()
  const word = await js(`document.querySelector('.shell__view-trigger').getAttribute('aria-expanded')`)
  const viewAgain = await view()
  ok('one-floor-covered.keys.5 a menu that was open when it opened is closed underneath, takes no Escape, and opens again after', viewOpen && gone === true && !stuck && word === 'false' && viewAgain, JSON.stringify({ viewOpen, gone, stuck, word, viewAgain }))
})
