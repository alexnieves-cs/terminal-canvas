// suite: electron
/* Run with: npm run affected -- scripts/verify-one-settings.cjs, or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-settings.cjs
   M1280. The new window's settings, in the practice room (src/web/try): the real window, with real keys.
   What goes wrong silently: the current app is covered and hears no key, so a ⌘, bound the usual way does
   nothing; and a sheet that closes without giving the keyboard back leaves Escape and + dead. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
const watchdog = setTimeout(() => { console.log('FAIL  one.settings.watchdog did not finish in 90s'); app.exit(1) }, 90000)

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
  ok('one.settings.2 it opens inside a room too, Escape closes the sheet and not the room, and Ctrl and a comma stay with a terminal that has the keyboard', room && !stayed.open && stayed.level === 'room' && !ctrl && meta, say({ room, stayed, ctrl, meta }))

  await js(`document.querySelector('.one-set__open').click()`)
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
  const box = await js(`const b = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom } }; return { gear: b('.one-set__open'), leave: b('.one__leave'), path: b('.one-bar__path') }`)
  ok('one.settings.4 its button stands clear of the way back and of the level bar', box.gear.r <= box.leave.l + 1 && box.gear.l > box.path.r && box.gear.t >= 0, say(box))
  page.close()
}).catch((e) => { ok(`one.settings threw: ${e.stack ?? e}`, false) }).finally(() => {
  clearTimeout(watchdog)
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length} of ${results.length} checks passed`)
  app.exit(bad.length === 0 ? 0 : 1)
})
