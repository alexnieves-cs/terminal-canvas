// suite: electron
/* Run with: npm run affected -- scripts/verify-one-memory-sheet.cjs, or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-memory-sheet.cjs
   M1242. What a room has learned, in the real room with made-up work (src/web/one-room), with real keys. What goes
   wrong silently: the row you press in goes away and the keyboard falls to the page behind the sheet; Escape in a
   sentence you are changing closes the whole sheet; and a refusal that is not said looks like a yes. */
'use strict'
const { app, BrowserWindow } = require('electron')
const checks = require('./lib/checks.cjs').createChecks(), { results } = checks
const ok = (name, pass, seen) => checks.ok(name, pass, JSON.stringify(seen))
const { openGallery } = require('./lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const watchdog = setTimeout(() => { console.log('FAIL  one-memory.watchdog did not finish in 90s'); app.exit(1) }, 90000)
app.commandLine.appendSwitch('enable-unsafe-swiftshader')

app.whenReady().then(async () => {
  const page = await openGallery('one-room')
  const win = new BrowserWindow({ width: 1280, height: 820, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
  const until = async (code, what) => { for (let i = 0; i < 100; i += 1) { if (await js(`return Boolean(${code})`)) return true; await sleep(30) } throw new Error(`never: ${what}`) }
  const key = async (name, code, n, modifiers = 0) => { const base = { key: name, code, windowsVirtualKeyCode: n, modifiers, ...(name === 'Enter' ? { text: '\r' } : {}) }; await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', ...base }); await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await sleep(80) }
  const enter = () => key('Enter', 'Enter', 13), escape = () => key('Escape', 'Escape', 27)
  // Not by key: on a Mac it is another one, and the words went in after those that were there.
  const write = async (words) => { await js(`document.activeElement.select()`); await wc.debugger.sendCommand('Input.insertText', { text: words }); await sleep(60) }
  const has = () => js(`const a = document.activeElement, s = document.querySelector('.z8-sheet'); return s === null ? (a.closest('.memory') ? 'the lines' : a.tagName) : s.contains(a) ? 'the sheet' : 'outside'`)
  const rules = () => js(`return [...document.querySelectorAll('section[aria-label="Rules"] li > p')].map((p) => p.textContent)`)
  const press = (label, within = '.z8-sheet') => js(`const b = [...document.querySelectorAll('${within} button')].find((x) => x.textContent === ${JSON.stringify(label)}); if (!b) return false; b.focus(); b.click(); return true`)
  const text = () => js(`return document.querySelector('.z8-sheet')?.innerText ?? ''`)
  const open = async (scene) => { await win.loadURL(page.url(`scene=${scene}`)); await until(`document.querySelector('.memory > button')`, 'the lines'); await js(`document.querySelector('.memory > button').focus()`); await enter(); await until(`document.querySelector('.z8-sheet')`, 'the sheet') }
  await win.loadURL('about:blank'); wc.debugger.attach('1.3'); await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })

  await open('learned')
  const first = { has: await has(), text: await text(), rules: await rules() }
  ok('one-memory.sheet.1 the lines in the room open the sheet by key, and it says your words, the rule from them, who was given each rule and when it last came up', first.has === 'the sheet' && ['You sent “Export recipes to CSV” back', 'Ada fixed it and put it this way', 'Given to Ada, Bram and Cleo, for 6 tasks.', 'Bram found it kept in “Export recipes to CSV”', 'It has not come up in a check yet.', 'Nobody has needed this for a month'].every((t) => first.text.includes(t)) && first.rules.length === 2, first)

  await js(`document.querySelector('.memory__offer textarea').focus()`)
  await write('Newest first, in every list.')
  await enter(); await until(`!document.querySelector('.memory__offer')`, 'the offer to go')
  await sleep(120)
  const yes = { rules: await rules(), has: await has(), said: (await text()).includes('It is a rule now.') }
  ok('one-memory.sheet.2 your words become the rule, the offer goes, and the keyboard stays in the sheet', yes.rules.includes('Newest first, in every list.') && yes.has === 'the sheet' && yes.said, yes)

  await press('Undo'); await until(`document.querySelector('.memory__offer')`, 'the offer again')
  const undone = await rules()
  await press('Not a rule'); await until(`!document.querySelector('.memory__offer')`, 'the offer to go'); await sleep(120)
  const no = { rules: await rules(), has: await has() }
  ok('one-memory.sheet.3 Undo brings the offer back, and a no takes it away without making a rule', undone.length === 2 && no.rules.length === 2 && no.has === 'the sheet', { undone, no })

  await press('Change'); await until(`document.querySelector('section[aria-label="Rules"] li textarea')`, 'the field')
  const inIt = await js(`return document.activeElement.tagName`)
  await write('Something else'); await escape()
  const kept = { sheet: await js(`return document.querySelector('.z8-sheet') !== null`), rules: await rules(), has: await has() }
  await press('Change'); await sleep(80); await write('A failing test comes first.'); await enter()
  await until(`document.querySelector('section[aria-label="Rules"] li > p')?.textContent === 'A failing test comes first.'`, 'the new words')
  ok('one-memory.sheet.4 a rule is changed where it stands: Escape drops what you wrote and keeps the sheet, Enter keeps it', inIt === 'TEXTAREA' && kept.sheet && kept.rules[0] === 'A failing test first, then the fix' && kept.has === 'the sheet', kept)

  await js(`document.querySelector('.memory__add textarea').focus()`)
  await write('A failing test comes first.'); await enter(); await sleep(200)
  const twice = { rules: await rules(), alert: await js(`return document.querySelector('.memory__problem')?.textContent ?? null`), field: await js(`return document.querySelector('.memory__add textarea').value`) }
  ok('one-memory.sheet.5 what is refused is said, and what you wrote is still there', twice.rules.length === 2 && twice.alert !== null && twice.field !== '', twice)

  await press('Make it a rule'); await sleep(200)
  const note = { rules: await rules(), notes: await js(`return document.querySelector('section[aria-label="Notes"]') === null`) }
  await press('For every room too'); await until(`document.querySelector('.z8-sheet').innerText.includes('Only for this room')`, 'it to be lent')
  ok('one-memory.sheet.6 what an agent wrote down becomes a rule only by your press, and one rule can be lent to every room', note.rules.length === 3 && note.notes, note)

  const back = async (clicks, label = 'Only for this room') => { const at = await js(`const b = [...document.querySelectorAll('.z8-sheet button')].find((x) => x.textContent === '${label}'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.x + 8, y: r.y + r.height / 2 }`); for (let n = 1; n <= clicks; n += 1) for (const type of ['mousePressed', 'mouseReleased']) await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: n }); await sleep(250) }
  await back(2)
  const lent = await js(`return [...document.querySelectorAll('.z8-sheet button')].filter((x) => x.textContent === 'Only for this room').length`)
  await press('Change'); await until(`document.querySelector('section[aria-label="Rules"] li textarea')`, 'the field'); await write('Mine.')
  await js(`return window.elsewhere({ kind: 'learn', roomId: 'web', noteId: 'n0', text: 'Theirs.' })`); await sleep(150)
  const changed = (await text()).includes('It was changed while you were writing. It says now: Theirs.')
  await js(`return window.elsewhere({ kind: 'forget', roomId: 'web', noteId: 'n0' })`); await sleep(200)
  const removed = await js(`return document.querySelector('.memory__problem')?.textContent ?? null`)
  ok('one-memory.sheet.10 two clicks are one, and a rule that is changed or removed elsewhere while you write says so and gives your words back', lent === 0 && changed && removed !== null && removed.endsWith('You had written: Mine.'), { lent, changed, removed })

  const before = await rules(); await back(2, 'Remove'); await sleep(200)
  const after = await rules()
  ok('one-memory.sheet.11 a double click on Remove takes one rule, not the next one that moved under the pointer as well', before.length >= 2 && after.length === before.length - 1, { before, after })

  // The second half of that double click lands on whatever came up under it. Where the letters are taller that is the field, with words in it, and there the first Escape only leaves the field.
  const at = await js(`const a = document.activeElement; return a.tagName + ' ' + (a.value ?? '')`)
  await js(`document.querySelector('.memory__all').focus()`)
  await escape(); for (let i = 0; i < 60 && (await has()) !== 'the lines'; i += 1) await sleep(50)
  ok('one-memory.sheet.7 Escape closes it and the keyboard is back where it was', (await has()) === 'the lines', { has: await has(), at })
  console.log(`      after the double click the keyboard was in: ${at}`)

  await open('empty')
  const none = await text()
  ok('one-memory.sheet.8 a room that has learned nothing says how it would, and takes a rule you write', none.includes('Write the first one, in a sentence') && await js(`return document.querySelector('.memory > button').innerText.includes('Send work back with a sentence')`), none)

  const seen = []
  for (const [w, h] of [[1440, 900], [1200, 700], [880, 760]]) {
    win.setContentSize(w, h); await win.loadURL(page.url('scene=learned')); await until(`document.querySelector('.memory > button')`, 'the lines'); await sleep(200)
    seen.push(await js(`const b = document.querySelector('.memory > button'); const r = b.getBoundingClientRect(); return { size: '${w}x${h}', reached: b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)), said: b.innerText.includes('could be a rule') }`))
  }
  ok('one-memory.sheet.9 when something waits for your yes, the room shows it without scrolling, in a large window and in a small one', seen.every((s) => s.reached && s.said), seen)

  clearTimeout(watchdog); page.close()
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length} of ${results.length} checks passed`)
  app.exit(bad.length === 0 ? 0 : 1)
}).catch((e) => { console.log(`FAIL  one-memory.crash ${e?.stack ?? e}`); app.exit(1) })
