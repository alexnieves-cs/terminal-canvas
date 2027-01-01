// suite: electron
// TEMPORARY: writes down what a Mac does when the window is hidden. Removed before the merge.
const { app: self } = require('electron')
const { execFileSync } = require('node:child_process')
const { rmSync, readdirSync } = require('node:fs')
const { join } = require('node:path')
const { openVoiceApp, typed } = require('./lib/voice-app.cjs')
const { sleep, waitUntil } = require('./lib/real-app.cjs')
const mac = process.platform === 'darwin'
self.dock?.hide()
setTimeout(() => { console.log('FAIL  probe watchdog'); process.exit(1) }, 200000)
const loop = `new Promise((r) => { let n = 0, last = performance.now(), worst = 0; const t = last; const f = () => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; n += 1; if (n < 21) setTimeout(f, 50); else r({ hidden: document.hidden, took: Math.round(now - t), worst: Math.round(worst) }) }; f() })`
self.whenReady().then(async () => {
  let v
  try {
    v = await openVoiceApp(); await v.tray(); const p = await v.panel(); await v.folder(); await v.tray(); await sleep(1500)
    await p.js(typed('Let members export their recipes')); await sleep(200)
    await p.js(`[...document.querySelectorAll('.quick button')].find((x) => x.textContent.trim() === 'Start').click()`)
    await waitUntil(async () => (await p.js(`document.querySelector('.quick').innerText`)).includes('The plan is ready'), 15000, 100)
    await v.main.js(`(() => { const e = require('electron'); globalThis.__log = []; globalThis.__t = Date.now(); for (const w of e.BrowserWindow.getAllWindows()) { const n = /panel\\.html/.test(w.webContents.getURL()) ? 'panel' : 'app'; for (const m of ['hide', 'show', 'showInactive', 'focus']) { const was = w[m].bind(w); w[m] = () => { __log.push(n + '!' + m + '@' + (Date.now() - __t) + ' ' + new Error().stack.split('\\n').slice(2, 5).map((l) => l.trim().split(' ')[1]).join('<')); return was() } } for (const k of ['show', 'hide', 'blur', 'focus', 'close']) w.prependListener(k, () => __log.push(n + '.' + k + (w.isVisible() ? '+' : '-') + '@' + (Date.now() - __t))) } for (const k of ['did-resign-active', 'did-become-active']) e.app.on(k, () => __log.push(k + '@' + (Date.now() - __t))) })()`)
    for (let i = 0; i < 12; i += 1) {
      const wait = [0, 5, 15, 30, 60, 120][i % 6]
      for (const f of readdirSync(v.userData)) if (f === 'voice.json') rmSync(join(v.userData, f))
      await v.main.js(`(() => { __log.length = 0; __t = Date.now() })()`)
      await v.main.js(`require('electron').app.emit('activate')`); await sleep(1500)
      const back = await v.main.js('__log.slice(0, 20)')
      // All of it covered, then uncovered and closed at once: what macOS says about the first comes after the second.
      await v.main.js(`(() => { const e = require('electron'); const a = e.BrowserWindow.getAllWindows().find((w) => !/panel\\.html/.test(w.webContents.getURL())); const b = a.getBounds(); globalThis.__cover = new e.BrowserWindow({ x: b.x - 20, y: b.y - 20, width: b.width + 40, height: b.height + 40, backgroundColor: '#000', frame: false, hasShadow: false, alwaysOnTop: true }); __cover.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height + 10 }); __cover.loadURL('about:blank') })()`)
      await sleep(2000)
      const covered = await v.main.js('__log.slice(-3)')
      await v.main.js(`(() => { const a = require('electron').BrowserWindow.getAllWindows().find((w) => w !== __cover && !/panel\\.html/.test(w.webContents.getURL())); __log.length = 0; __t = Date.now(); __cover.destroy(); setTimeout(() => a.close(), ${wait}) })()`)
      await sleep(1500)
      console.log('PASS  probe ' + JSON.stringify({ i, wait, note: (await v.windows()).panel.visible, back, covered, log: await v.main.js('__log.slice(0, 40)') }))
    }
  } catch (e) { console.log('FAIL  probe ' + (e?.stack ?? e)) }
  try { if (v) await v.end() } catch {}
  process.exit(0)
})
