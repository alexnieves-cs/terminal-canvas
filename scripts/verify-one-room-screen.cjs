// suite: electron
/* Run with: npm run affected -- scripts/verify-one-room-screen.cjs, or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-room-screen.cjs
   M1244. The room's own screen, with made-up work (src/web/one-room). What goes wrong silently: a button that takes itself
   away leaves the keyboard on nothing, and a row of screens is cut in a window nobody tried. */
'use strict'
const { app, BrowserWindow } = require('electron')
const checks = require('./lib/checks.cjs').createChecks(), { results } = checks
const ok = (name, pass, seen) => checks.ok(name, pass, JSON.stringify(seen))
const { openGallery } = require('./lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const watchdog = setTimeout(() => { console.log('FAIL  one-room.watchdog did not finish in 90s'); app.exit(1) }, 90000)
app.commandLine.appendSwitch('enable-unsafe-swiftshader')

app.whenReady().then(async () => {
  const page = await openGallery('one-room')
  const win = new BrowserWindow({ width: 1280, height: 820, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
  const until = async (code, what) => { for (let i = 0; i < 300; i += 1) { if (await js(`return Boolean(${code})`)) return true; await sleep(30) } throw new Error(`never: ${what}`) }
  const enter = async () => { for (const type of ['keyDown', 'keyUp']) await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }) }
  await win.loadURL('about:blank'); wc.debugger.attach('1.3'); await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })

  await win.loadURL(page.url('scene=busy')); await until(`document.querySelector('.room__stop')`, 'Stop everybody')
  await js(`document.querySelector('.room__stop').focus()`); await enter()
  await until(`document.querySelector('.room__halt button[data-look="main"]:enabled')`, 'Go on'); await sleep(100)
  const at = await js('return document.activeElement.textContent')
  ok('one-room.screen.1 stopped from the keyboard, the keyboard is on Go on', at === 'Go on', at)

  await win.loadURL(page.url('scene=stopped')); await until(`document.querySelector('.room__halt')`, 'a stopped room'); await sleep(100)
  const quiet = await js('return document.activeElement.tagName')
  ok('one-room.screen.2 a room that was stopped before does not take the keyboard', quiet === 'BODY', quiet)

  const seen = []
  for (const [w, h] of [[880, 820], [820, 820], [720, 760], [1280, 720]]) {
    win.setContentSize(w, h); await win.loadURL(page.url('scene=busy')); await until(`document.querySelectorAll('.room__screens > li').length === 4`, 'four screens'); await sleep(150)
    seen.push(await js(`const t = document.querySelector('.room__team'), box = t.getBoundingClientRect(); return { size: '${w}x${h}', whole: [...t.querySelectorAll('.room__screens > li')].every((l) => { const r = l.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.left >= box.left - 1 && r.right <= box.right + 1 }), width: Math.round(t.querySelector('.room__screen').getBoundingClientRect().width) }`))
  }
  ok('one-room.screen.3 four screens are whole in every window from 720 wide up', seen.every((s) => s.whole && s.width >= 150), seen)

  clearTimeout(watchdog); page.close()
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length} of ${results.length} checks passed`)
  app.exit(bad.length === 0 ? 0 : 1)
}).catch((e) => { console.log(`FAIL  one-room.crash ${e?.stack ?? e}`); app.exit(1) })
