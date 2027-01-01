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
    for (let i = 0; i < 9; i += 1) {
      const kind = ['escape', 'finder', 'escape'][i % 3], block = false
      for (const f of readdirSync(v.userData)) if (/voice|menu-bar|panel/.test(f) && f.endsWith('.json')) rmSync(join(v.userData, f))
      if (!(await v.windows()).app.visible) await v.main.js(`require('electron').app.emit('activate')`)
      await sleep(1200)
      const seen = await v.js(loop)
      if (kind !== 'app') { await v.tray(); await sleep(400) }
      if (mac) { execFileSync('open', ['-a', 'Finder']); await sleep(1200) }
      if (kind === 'escape') await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
      if (block) await v.main.js(`globalThis.__b = require('electron').powerSaveBlocker.start('prevent-app-suspension')`)
      await v.main.js(`(() => { __log.length = 0; __t = Date.now() })()`)
      await v.inApp('(w) => { setTimeout(() => w.close(), 0) }')
      const during = []
      for (let k = 0; k < 2; k += 1) { during.push(await Promise.race([v.js(loop), sleep(25000).then(() => null)])); await sleep(600) }
      console.log('PASS  probe ' + JSON.stringify({ i, kind, block, seen, during, windows: Object.fromEntries(Object.entries(await v.windows()).map(([a, b]) => [a, b.visible])), log: await v.main.js('__log.slice(0, 40)') }))
      if (block) await v.main.js(`require('electron').powerSaveBlocker.stop(__b)`)
    }
  } catch (e) { console.log('FAIL  probe ' + (e?.stack ?? e)) }
  try { if (v) await v.end() } catch {}
  process.exit(0)
})
