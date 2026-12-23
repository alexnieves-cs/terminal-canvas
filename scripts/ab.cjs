// Temporary: the same thirty panes, old code and new, and with one thing off at a time, in turns on one machine.
const { app, BrowserWindow } = require('electron'); const os = require('os'); const { execSync } = require('child_process'); const path = require('path'); const fs = require('fs')
app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist')
setTimeout(() => { console.log('checks failed: AB watchdog'); app.exit(1) }, 400000)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '..'), old = path.join(root, '..', 'ab-old')
  if (!fs.existsSync(old)) { execSync(`git worktree add --detach ${old} cb9697d`, { cwd: root }); fs.symlinkSync(path.join(root, 'node_modules'), path.join(old, 'node_modules')) }
  const N = await require('./lib/eight-gallery.cjs').openGallery(), O = await require(path.join(old, 'scripts/lib/eight-gallery.cjs')).openGallery()
  const win = new BrowserWindow({ width: 1440, height: 900, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false } }); win.showInactive()
  await win.loadURL(N.url('plain&view=floor')); win.webContents.debugger.attach('1.3')
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  const V = { new: [N, ''], old: [O, ''], noground: [N, '.z8-ground{display:none!important}'], noagents: [N, '.z8-agent *{animation:none!important}'], noring: [N, '.z8-prompt *{animation:none!important}'], groundonly: [N, '.z8-agent *,.z8-prompt *{animation:none!important}'] }
  const out = {}
  for (let r = 0; r < 5; r++) for (const [name, [g, css]] of Object.entries(V)) {
    await win.loadURL(g.url('plain&view=thirty')); if (css) await win.webContents.insertCSS(css); await sleep(2500)
    const m = await win.webContents.executeJavaScript(`(async()=>{const t=[];let l=performance.now();const e=l+3500;while(l<e){const a=await new Promise(requestAnimationFrame);t.push(a-l);l=a}const s=t.slice(3).sort((a,b)=>a-b);return [s[s.length>>1],s[Math.floor(s.length*.95)]].map(Math.round)})()`)
    ;(out[name] ??= []).push(m.join('/'))
  }
  for (const [k, v] of Object.entries(out)) console.log(`AB ${k.padEnd(10)} median/p95 ms by round: ${v.join('  ')} checks passed`)
  console.log(`AB load ${os.loadavg().map((x) => x.toFixed(1))} of ${os.cpus().length} cores checks passed`)
  app.exit(0)
}).catch((e) => { console.log('checks failed: ' + e.stack); app.exit(1) })
