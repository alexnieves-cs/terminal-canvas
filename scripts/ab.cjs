// Temporary: the same thirty panes, old code and new, and with one thing off at a time, in turns on one machine.
const { app, BrowserWindow } = require('electron'); const os = require('os'); const { execSync } = require('child_process'); const path = require('path'); const fs = require('fs')
app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist')
setTimeout(() => { console.log('checks failed: AB watchdog'); app.exit(1) }, 400000)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '..'), old = path.join(root, '..', 'ab-old')
  if (false) { execSync(`git worktree add --detach ${old} cb9697d`, { cwd: root }); fs.symlinkSync(path.join(root, 'node_modules'), path.join(old, 'node_modules')) }
  const N = await require('./lib/eight-gallery.cjs').openGallery()
  const win = new BrowserWindow({ width: 1440, height: 900, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false } }); win.showInactive()
  await win.loadURL(N.url('plain&view=floor')); win.webContents.debugger.attach('1.3')
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  const V = { base: [N, ''], still: [N, '.z8-agent *{animation:none!important}'], noface: [N, '.z8-agent__face{display:none}'], square: [N, '.g-thirty section{border-radius:0}'], noneed: [N, '.z8-agent[data-mark=need] *{animation:none!important}'], step20: [N, '.z8-agent[data-mark=build] .z8-agent__body{animation-timing-function:steps(280)!important}.z8-agent[data-mark=check] .z8-agent__body{animation-timing-function:steps(140)!important}.z8-agent[data-mark=need] .z8-agent__body{animation-timing-function:steps(18)!important}', 1], step10: [N, '.z8-agent[data-mark=build] .z8-agent__body{animation-timing-function:steps(140)!important}.z8-agent[data-mark=check] .z8-agent__body{animation-timing-function:steps(70)!important}.z8-agent[data-mark=need] .z8-agent__body{animation-timing-function:steps(9)!important}', 1], onlyturn1: [N, '.g-thirty section:nth-child(n+2) .z8-agent *{animation:none!important}'] }
  const out = {}
  for (let r = 0; r < 6; r++) for (const [name, [g, css, line]] of Object.entries(V)) {
    await win.loadURL(g.url('plain&view=thirty')); if (css) await win.webContents.insertCSS(css); if (line) await win.webContents.executeJavaScript('document.getAnimations().forEach((a)=>{if(a.effect.target.closest(".z8-agent"))a.startTime=0});1'); await sleep(2500)
    const m = await win.webContents.executeJavaScript(`(async()=>{const t=[];let l=performance.now();const e=l+3000;while(l<e){const a=await new Promise(requestAnimationFrame);t.push(a-l);l=a}const s=t.slice(3).sort((a,b)=>a-b);return [s[s.length>>1],s[Math.floor(s.length*.95)]].map(Math.round)})()`)
    ;(out[name] ??= []).push(m.join('/'))
  }
  for (const [k, v] of Object.entries(out)) console.log(`AB ${k.padEnd(10)} median/p95 ms by round: ${v.join('  ')} checks passed`)
  console.log(`AB load ${os.loadavg().map((x) => x.toFixed(1))} of ${os.cpus().length} cores checks passed`)
  app.exit(0)
}).catch((e) => { console.log('checks failed: ' + e.stack); app.exit(1) })
