// suite: electron
/* Run with: npm run affected -- scripts/verify-one-settings.cjs, or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-settings.cjs
   M1280. The new window's settings, in the practice room (src/web/try): the real window, with real keys.
   What goes wrong silently: the current app is covered and hears no key, so a ⌘, bound the usual way does
   nothing; and a sheet that closes without giving the keyboard back leaves Escape and + dead.
   The sections other lanes fill are asked of the list itself: no lane fills one here. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
const watchdog = setTimeout(() => { console.log('FAIL  one.settings.watchdog did not finish in 90s'); app.exit(1) }, 90000)

function sections() {
  const outfile = join(__dirname, '../out/verify/one-settings-sections.cjs')
  require('esbuild').buildSync({ entryPoints: [join(__dirname, '../src/renderer/one/settings/sections.ts')], outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  return require(outfile)
}
app.whenReady().then(async () => {
  const page = await openGallery('try')
  const win = new BrowserWindow({ width: 1280, height: 820, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
  const until = async (code, what) => { for (let i = 0; i < 200; i += 1) { if (await js(`return Boolean(${code})`)) return; await sleep(50) } throw new Error(`never: ${what}`) }
  await win.loadURL(page.url(''))
  await until(`document.querySelector('.one [data-room-card] button')`, 'the floor')
  wc.debugger.attach('1.3')
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  const CODES = { ',': ['Comma', 188], Escape: ['Escape', 27], Tab: ['Tab', 9], '=': ['Equal', 187] }
  const key = async (name, modifiers = 0) => {
    const base = { key: name, code: CODES[name][0], windowsVirtualKeyCode: CODES[name][1], modifiers }
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    await sleep(150)
  }
  const META = 4, CTRL = 2
  const open = () => js(`return document.querySelector('.one-set') !== null`)
  const has = () => js(`const a = document.activeElement; return a.closest('.one-set') ? 'the sheet' : a.matches('.one') ? 'the window' : a.className`)

  await js(`document.querySelector('.one').focus()`)
  await key(',', META)
  const first = { open: await open(), has: await has() }
  await key(',', META)
  const shut = { open: await open(), has: await has() }
  await js(`document.querySelector('.one .lead textarea').focus()`)
  await key(',', META)
  const typing = await open()
  await key('Escape')
  const back = { open: await open(), field: await js(`return document.activeElement.matches('.lead textarea')`) }
  ok('one.settings.1 ⌘, opens the sheet and takes the keyboard, from the window and from the prompt bar; ⌘, or Escape closes it and gives the keyboard back', first.open && first.has === 'the sheet' && !shut.open && shut.has === 'the window' && typing && !back.open && back.field, say({ first, shut, typing, back }))

  // Inside a room and at one screen. A terminal has the keyboard there in real life: a stand-in is enough to ask who gets the key.
  await js(`document.querySelector('.one').focus()`)
  await key('=', META)
  await until(`document.querySelector('.one').dataset.level === 'room'`, 'the room')
  await sleep(900)
  await key(',', META)
  const room = await open()
  await key('Escape')
  const stayed = { open: await open(), level: await js(`return document.querySelector('.one').dataset.level`) }
  await js(`const t = document.createElement('div'); t.className = 'xterm'; t.tabIndex = 0; t.id = 'stand-in'; document.querySelector('.one').append(t); t.focus()`)
  await key(',', CTRL)
  const ctrl = await open()
  await key(',', META)
  const meta = await open()
  await key('Escape')
  await js(`document.querySelector('#stand-in').remove()`)
  // The camera is behind the sheet. Worked from in here it took away what the keyboard was to go back to, and then no key was heard.
  await js(`document.querySelector('.one').focus()`)
  await key('Escape')
  await until(`document.querySelector('.one').dataset.level === 'floor'`, 'the floor again')
  await sleep(900)
  await js(`document.querySelector('.one [data-room-card] button').focus()`)
  await key(',', META)
  for (const m of [0, META]) await key('=', m)
  await sleep(300)
  const behind = await js(`return document.querySelector('.one').dataset.level`)
  await js(`window.gone = document.querySelector('.one [data-room-card] button'); window.hid = gone.parentNode; gone.remove()`)
  await key('Escape')
  const lost = await has()
  await key(',', META)
  const again = await open()
  await js(`hid.prepend(gone)`)
  await key('Escape')
  // And still there, but in a level the camera has left meanwhile: a command from the app's menu does that.
  await js(`document.querySelector('.one [data-room-card] button').focus()`)
  await key(',', META)
  await js(`document.querySelectorAll('.one-bar__path button')[1].click()`)
  await until(`document.querySelector('.one').dataset.level === 'room'`, 'the room under the sheet')
  await sleep(900)
  await key('Escape')
  const left = { has: await has(), open: await open() }
  await key(',', META)
  left.again = await open()
  await key('Escape'); await key('Escape')
  await until(`document.querySelector('.one').dataset.level === 'floor'`, 'the floor once more')
  ok('one.settings.5 no key pressed in the sheet moves the camera behind it, and when what opened it is gone, or left behind, the keyboard goes to the window', behind === 'floor' && lost === 'the window' && again && left.has === 'the window' && !left.open && left.again, say({ behind, lost, again, left }))
  ok('one.settings.2 it opens inside a room too, Escape closes the sheet and not the room, and Ctrl and a comma stay with a terminal that has the keyboard', room && !stayed.open && stayed.level === 'room' && !ctrl && meta, say({ room, stayed, ctrl, meta }))

  // Pressed where it is drawn: a button nobody can see or reach answers click() all the same.
  const at = await js(`const e = document.querySelector('.one-set__open'), b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, seen: getComputedStyle(e).opacity }`)
  for (const type of ['mousePressed', 'mouseReleased']) await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 })
  await sleep(200)
  await js(`document.querySelector('.one-set [data-choice="dark"]').click()`)
  await until(`document.documentElement.dataset.theme === 'dark'`, 'the dark theme')
  await js(`document.querySelector('.one-set [role="switch"]').click()`)
  await sleep(200)
  const kept = await js(`const rows = await window.canvas.settings.list(), of = (id) => rows.find((r) => r.id === id).value; const s = document.querySelector('.one-set [role="switch"]'); return { theme: of('appearance.theme'), contrast: of('accessibility.highContrast'), shown: s.getAttribute('aria-checked'), page: document.documentElement.dataset.contrast, name: document.getElementById(s.getAttribute('aria-labelledby')).textContent }`)
  await js(`window.canvas.settings.set('accessibility.highContrast', false)`)
  await sleep(200)
  const elsewhere = await js(`return document.querySelector('.one-set [role="switch"]').getAttribute('aria-checked')`)
  ok('one.settings.3 a choice is kept and obeyed at once, a switch has a name, and a change made elsewhere shows here', kept.theme === 'dark' && kept.contrast === true && kept.shown === 'true' && kept.page === 'high' && kept.name === 'Increase contrast' && elsewhere === 'false', say({ kept, elsewhere }))
  // What is said when nothing can be kept, or read.
  const words = () => js(`return { line: document.querySelector('.one-set__problem')?.textContent ?? null, top: document.querySelector('.one-set__unread')?.textContent ?? null }`)
  await js(`const s = window.canvas.settings; window.real = { set: s.set, list: s.list }; let n = 0
    s.set = (id, v) => (n += 1) === 1 ? new Promise((_, no) => setTimeout(() => no(new Error('an older one')), 120)) : n === 2 ? real.set(id, v) : Promise.reject(new Error("Error invoking remote method 'settings:set': Error: the disk is full"))
    document.querySelector('.one-set [data-choice="light"]').click(); await new Promise((r) => setTimeout(r, 30)); document.querySelector('.one-set [data-choice="system"]').click()`)
  await sleep(300)
  const older = await words()
  await js(`document.querySelector('.one-set [data-choice="dark"]').click()`)
  await sleep(100)
  const failed = await words()
  await js(`window.canvas.settings.list = () => Promise.reject(new Error('locked')); await real.set('accessibility.highContrast', true)`)
  await sleep(150)
  const unread = await words()
  await js(`window.canvas.settings.list = real.list; window.canvas.settings.set = real.set`)
  await key('Escape'); await key(',', META)
  await sleep(150)
  const after = await words()
  ok('one.settings.6 it says when a choice was not kept or the settings could not be read, in the reason’s own words, and reads again when it is opened again', older.line === null && failed.line === 'That was not saved: the disk is full' && /could not be read/.test(unread.top) && unread.top.includes('(locked)') && after.top === null && at.seen === '1', say({ older, failed, unread, after, seen: at.seen }))
  await key('Escape')
  // M1281. Sound is off until it is asked for, and asking plays one so that you know what you chose.
  await js(`window.played = 0; const Real = window.AudioContext; window.AudioContext = class extends Real { constructor() { super(); window.played += 1 } }`)
  await key(',', META)
  const quiet = await js(`return { on: document.querySelector('.one-set [data-choice="off"]')?.getAttribute('aria-checked'), played }`)
  await js(`document.querySelector('.one-set [data-choice="behind"]').click()`)
  await sleep(200)
  const loud = await js(`return { kept: (await window.canvas.settings.list()).find((r) => r.id === 'one.sound').value, played }`)
  ok('one.settings.9 sound is off until it is turned on, and turning it on lets you hear one', quiet.on === 'true' && quiet.played === 0 && loud.kept === 'behind' && loud.played === 1, say({ quiet, loud }))
  await key('Escape')
  // The practice page has no current app to go back to and hides the way back. In the app it is there, so here it is shown;
  // hidden, it is 0 wide and nothing can lie on it.
  await js(`document.head.insertAdjacentHTML('beforeend', '<style>body .one .one__leave { display: inline-flex !important; }</style>')`)
  const box = await js(`const b = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom } }; return { gear: b('.one-set__open'), leave: b('.one__leave'), path: b('.one-bar__path') }`)
  ok('one.settings.4 its button stands clear of the way back and of the level bar', box.leave.r > box.leave.l && box.gear.r <= box.leave.l + 1 && box.gear.l > box.path.r && box.gear.t >= 0, say(box))
  // A long name, and a narrow window: the button, the way back and the levels each keep their own place.
  const places = []
  await js(`document.querySelector('.one').focus()`)
  await key('=', META)
  await until(`document.querySelector('.one').dataset.level === 'room'`, 'the room again')
  for (const width of [1280, 1000, 700, 640]) {
    win.setContentSize(width, 820)
    await sleep(250)
    places.push(await js(`const names = [...document.querySelectorAll('.one-bar__path button')]; names[1].textContent = 'A room whose name is as long as names of rooms get'; const b = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)] }; return { width: innerWidth, gear: b('.one-set__open'), path: b('.one-bar__path'), leave: b('.one__leave') }`))
  }
  const apart = (a, b) => a[1] <= b[0] + 1 || b[1] <= a[0] + 1
  ok('one.settings.7 nothing in the top bar lies on anything else, with a long room name and down to 640 across', places.every((p) => p.leave[1] > p.leave[0] && apart(p.gear, p.path) && apart(p.gear, p.leave) && apart(p.path, p.leave)), say(places))
  const { fillSection, filledSections } = sections()
  const none = filledSections().length
  fillSection('phone', () => null); fillSection('agents', () => null)
  ok('one.settings.8 a lane fills its section, in the sheet’s order, and an empty one is not there', none === 0 && filledSections().map((s) => s.title).join() === 'Agents and plans,Phone')
  page.close()
}).catch((e) => { ok(`one.settings threw: ${e.stack ?? e}`, false) }).finally(() => {
  clearTimeout(watchdog)
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length} of ${results.length} checks passed`)
  app.exit(bad.length === 0 ? 0 : 1)
})
