/* Run with: npm run build && xvfb-run -a node scripts/verify-one-first-room.cjs
   (macOS: npm run affected -- scripts/verify-one-first-room.cjs)
   M1292. The practice room in the BUILT app, in a home with no Claude sign-in: one press on the first card opens a
   window of its own, its agents are scripted, and nothing in it can reach the app or this computer. */
// suite: electron
'use strict'
const { mkdirSync, rmSync, readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const R = require('./lib/real-app.cjs')
const say = (x) => JSON.stringify(x)
const SOCKET = `tc-practice-${process.pid}`, userData = R.scratchUserData('practice')
const home = join(userData, 'home')
const watchdog = setTimeout(() => { console.log('FAIL  practice-window.watchdog did not finish in 100s'); app?.child.kill('SIGKILL'); process.exit(1) }, 100000)
let app = null

async function targets() { const port = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(app.out())[1]; return (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t) => t.type === 'page') }
const rooms = async () => (await targets()).filter((t) => /practice\.html/.test(t.url))
async function drive(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r, { once: true }))
  let n = 0
  const send = (method, params = {}) => new Promise((r) => { const id = ++n; ws.addEventListener('message', function on(m) { const d = JSON.parse(m.data); if (d.id === id) { ws.removeEventListener('message', on); r(d.result) } }); ws.send(JSON.stringify({ id, method, params })) })
  return { send, js: async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'threw'); return r?.result?.value } }
}

async function main() {
  mkdirSync(home)
  // A home and a PATH of its own: no Claude sign-in there, whatever the real one has.
  app = R.launchApp({ userData, socket: SOCKET, env: { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', SHELL: '/bin/sh', TC_FULL: '' } })
  await app.ready()
  await app.js(`localStorage.setItem('tc-only-here', 'mine'); window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
  const button = `[...document.querySelectorAll('.one-first button')].find((b) => b.textContent.trim() === 'See a practice room')`
  const offered = await R.waitUntil(() => app.js(`${button} !== undefined`), 25000, 200)
  const title = await app.js(`document.querySelector('.one-first h1')?.textContent`)
  await app.js(`${button}?.click()`)
  const there = await R.waitUntil(async () => (await rooms())[0], 15000, 150)
  ok('practice-window.1 with no Claude Code, or none signed in, the card offers a practice room, and one press opens it in a window of its own', offered === true && /Claude Code/.test(title) && there !== false, say({ offered, title, there: there && there.url.slice(-30) }))
  const room = await drive(there)
  const named = await R.waitUntil(() => room.js(`document.querySelector('.tc-try summary')?.textContent && document.querySelector('.one .z8-prompt textarea') ? document.querySelector('.tc-try').textContent : ''`), 20000, 200)
  ok('practice-window.2 it says that it is practice, that its agents follow a script and that nothing runs', /Practice copy/.test(named) && /follow a script/.test(named) && /nothing runs on your computer/.test(named), say(named))

  const kept = await room.js(`(async () => {
    const denied = async (f) => { try { await f(); return false } catch { return true } }
    return { mine: localStorage.getItem('tc-only-here'), require: typeof require, process: typeof process, home: (await window.canvas.workspace.list()).map((w) => w.name),
      web: await denied(() => fetch('https://example.com')), asks: (await Promise.all(['microphone', 'camera', 'geolocation', 'notifications'].map((name) => navigator.permissions.query({ name })))).map((p) => p.state).join(), opened: window.open('https://example.com') === null, disk: await denied(async () => { const t = await (await fetch('file:///etc/passwd')).text(); if (!t) throw new Error('empty') }) }
  })()`)
  await room.js(`setTimeout(() => location.assign('https://example.com'), 0)`)
  await R.sleep(500)
  kept.stayed = (await rooms()).length === 1 && await room.js(`document.querySelector('.tc-try') !== null`)
  const before = readFileSync(join(userData, 'layout.json'), 'utf8')
  ok('practice-window.3 it has nothing of the app: not its storage, not its workspaces, no Node, and no web page, window or file, and it may ask for nothing', kept.mine === null && kept.require === 'undefined' && kept.process === 'undefined' && kept.stayed && kept.asks === 'denied,denied,denied,denied' && kept.home.join() === 'Practice' && kept.web && kept.opened && kept.disk, say(kept))

  const count = await room.js(`(async () => { document.querySelector('.tc-try button').click(); await new Promise((r) => setTimeout(r, 200)); const at = document.querySelectorAll('.lead-plan__tasks li').length
    ;[...document.querySelectorAll('.one .z8-prompt button')].at(-1).click(); for (let i = 0; i < 100 && document.querySelectorAll('.lead-plan__tasks li').length <= at; i++) await new Promise((r) => setTimeout(r, 100)); return document.querySelectorAll('.lead-plan__tasks li').length - at })()`)
  await app.js(`${button}?.click()`)
  await R.sleep(600)
  const layout = JSON.parse(readFileSync(join(userData, 'layout.json'), 'utf8')), real = layout.workspaces.flatMap((w) => w.rooms ?? [])
  ok('practice-window.4 a sentence there gets a plan from the scripted lead, the app keeps no room of it, and a second press shows the same window', count > 0 && real.length === 0 && (await rooms()).length === 1, say({ count, real: real.length, before: before.length, rooms: (await rooms()).length }))

  // Its page dies: the window goes, and the app neither counts it nor writes it down as its own.
  void room.send('Page.crash')
  const died = await R.waitUntil(async () => (await rooms()).length === 0, 5000, 100)
  await app.js(`${button}?.click()`)
  const again = await R.waitUntil(async () => (await rooms()).length === 1, 8000, 100)
  const log = join(userData, 'crash-log.jsonl'), counted = existsSync(log) && /renderer gone/.test(readFileSync(log, 'utf8'))
  ok('practice-window.6 a practice room whose page dies is closed, another can be opened, and it is not counted as a crash of the app', died === true && again === true && !counted, say({ died, again, counted }))
  const agents = await app.js(`window.canvas.agentSession.list().then((l) => l.length)`)
  ok('practice-window.5 nothing it did started an agent or was kept on disk, and no project was made for it', agents === 0 && !existsSync(join(userData, 'Partitions', 'tc-practice')) && !existsSync(join(userData, 'practice')), say({ agents }))

  // Closing the app's window closes this one: alone, it would keep a closed app running.
  void app.js(`window.close()`).catch(() => undefined)
  const ended = await R.waitUntil(async () => (await rooms().catch(() => [])).length === 0, 8000, 150)
  ok('practice-window.7 it closes with the app\'s own window', ended === true)
}
main().catch((e) => ok('practice-window.run the check itself ran', false, `${e.stack}\n${app?.out().slice(-800)}`)).finally(async () => {
  clearTimeout(watchdog)
  if (app !== null) await app.quit().catch(() => app.kill())
  R.killTmux(SOCKET)
  rmSync(userData, { recursive: true, force: true })
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length}/${results.length} passed`)
  process.exit(bad.length === 0 ? 0 : 1)
})
