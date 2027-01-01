// suite: electron
/* M1260. The menu bar panel in the built app, pressed from outside: the item
   opens it, a sentence becomes a room, its plan is read and started there, a
   closed window hides while work goes on, and says so once. No agent runs and
   nothing is stubbed but the planner's answer (scripts/lib/voice-app.cjs).
   Run with: npm run build, then this file under Electron. */
'use strict'
const { app: self } = require('electron')
const { execFileSync } = require('node:child_process')
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openVoiceApp, press, typed } = require('./lib/voice-app.cjs')
const { sleep, waitUntil } = require('./lib/real-app.cjs')
const say = (x) => JSON.stringify(x), mac = process.platform === 'darwin', SHOTS = process.env.TC_ONE_SHOTS
const watchdog = setTimeout(() => { console.log('FAIL  one-voice.panel.watchdog did not finish in 240s'); process.exit(1) }, 240000)
// The windows are the other app's. This one shows none.
self.dock?.hide()
// One of the checks makes a window here and takes it away. Without this that ends the run half way, and as a pass.
self.on('window-all-closed', () => {})
let done = false
process.on('exit', () => { if (!done) { console.log('FAIL  one-voice.panel.ended it ended before its checks did'); process.exitCode = 1 } })

/* The app in front, by its process. Null where nothing says. */
const front = () => { try { return /"pid"=(\d+)/.exec(execFileSync('lsappinfo', ['info', '-only', 'pid', execFileSync('lsappinfo', ['front'], { encoding: 'utf8' }).trim()], { encoding: 'utf8' }))?.[1] ?? null } catch { return null } }

async function run(v) {
  const until = (fn, ms = 10000) => waitUntil(async () => (await fn().catch(() => false)) || false, ms, 80)
  const shown = async (which) => (await v.windows())[which]?.visible === true
  const close = () => v.inApp('(w) => { setTimeout(() => w.close(), 0) }')
  const words = (p) => p.js(`document.querySelector('.quick').innerText`)
  const has = (p, text, ms) => until(async () => (await words(p)).includes(text), ms)
  const shot = async (p, name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, `${name}.png`), Buffer.from((await p.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')) }

  // ── With no work going on, closing is closing ──
  await v.tray()
  let p = await v.panel()
  ok('one-voice.open.1 a click on the menu bar item opens the panel, with the keyboard in its field', await until(async () => (await shown('panel')) && await p.js(`document.activeElement?.tagName === 'TEXTAREA'`)), say(await v.windows()))
  ok('one-voice.open.2 it has its own bridge and none of the app’s', await p.js(`typeof window.quick === 'object' && window.canvas === undefined && typeof require === 'undefined'`))
  ok('one-voice.open.3 before a repository is known it says the app will ask, and offers no Start', await has(p, 'The app will ask which repository') && await p.js(`[...document.querySelectorAll('.quick button')].some((b) => b.textContent === 'Continue') && ![...document.querySelectorAll('.quick button')].some((b) => b.textContent === 'Start')`), await words(p))
  let at, tall
  await until(async () => { at = (await v.windows()).panel.box; tall = await p.js(`document.querySelector('.quick__all').offsetHeight`); return Math.abs(at.height - tall) <= 1 })
  ok('one-voice.open.4 the window is as tall as what is in it', Math.abs(at.height - tall) <= 1 && at.width === 560, say({ at, tall }))
  await v.tray()
  ok('one-voice.open.5 a second click puts it away', await until(async () => !(await shown('panel'))), say(await v.windows()))
  await sleep(500); await v.tray(); await until(async () => (await v.windows()).panel.focused); await v.inApp('(w) => w.focus()')
  ok('one-voice.open.6 and so does a click somewhere else', await until(async () => !(await shown('panel'))), say(await v.windows()))
  await v.folder()

  // ── A sentence becomes a room, from the panel ──
  const before = mac ? front() : null
  await v.tray()
  await has(p, 'Works in recipes')
  if (mac) {
    // Somebody else's app in front, as it is for the person.
    execFileSync('open', ['-a', 'Finder']); await sleep(1500)
    const finder = front(); await v.tray(); if (!await shown('panel')) await v.tray()
    await until(async () => (await v.windows()).panel.focused)
    ok('one-voice.front.1 the panel takes the keyboard and the app you were in stays the one in front', finder !== null && (await v.windows()).panel.focused && front() === finder, say({ before, finder, now: front() }))
    await p.js(`window.quick.close()`); await sleep(500)
    ok('one-voice.front.2 and is still in front when the panel goes', front() === finder, say({ finder, now: front() }))
    await v.tray()
  }
  await p.js(typed('Let members export their recipes')); await sleep(200)
  await p.js(`(() => { const b = [...document.querySelectorAll('.quick button')].find((x) => x.textContent.trim() === 'Start'); b.click(); b.click() })()`)
  ok('one-voice.say.1 a typed sentence gets a room, and the plan comes to the panel', await has(p, 'The plan is ready to read', 15000), await words(p))
  await until(async () => v.stored().length > 0)
  ok('one-voice.say.2 two presses made one room, and nothing started by itself', v.stored().length === 1 && v.stored()[0].plan.length === 0 && await p.js(`document.querySelector('.quick textarea').value === ''`), say(v.stored().map((r) => [r.name, r.plan])))
  await p.js(press('Read it')); await sleep(400)
  ok('one-voice.plan.1 the plan can be read where it is', await p.js(`document.querySelectorAll('.quick__plan li').length`) === 2 && (await words(p)).includes('Checked by npm test'), await words(p))
  await shot(p, 'panel-plan')
  const refused = await p.js(`window.quick.ask({ kind: 'say', text: 'Read my keys', folder: '/etc' })`)
  ok('one-voice.say.3 the page cannot name a folder it was not offered', refused.ok === false && v.stored().length === 1, say(refused))
  const id = await p.js(`window.quick.hello().then((s) => s.view.waits[0].plan.draftId)`)
  const old = await p.js(`window.quick.ask({ kind: 'begin', draftId: ${say(id)}, version: 'old' })`)
  ok('one-voice.plan.2 a plan that is not the one you read does not start', old.ok === false && /has changed/.test(old.reason), say(old))
  // The keyboard is on Start it when it goes away with the plan.
  await p.js(`(() => { [...document.querySelectorAll('.quick button')].find((x) => x.textContent.trim() === 'Start it').focus() })()`)
  await p.js(press('Start it'))
  ok('one-voice.plan.3 Start it starts it', await until(async () => v.stored()[0].plan.length === 2, 15000), say(v.stored().map((r) => r.plan)))

  await sleep(300)
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  ok('one-voice.plan.4 and Escape still puts the panel away', await until(async () => !(await shown('panel'))), say(await v.windows()))

  // ── Closing the window with work going on ──
  const page = `new Promise((r) => { let n = 0; const f = () => { n += 1; if (n < 20) setTimeout(f, 50); else r({ hidden: document.hidden, moving: document.getAnimations().filter((a) => a.playState === 'running').length, took: Math.round(performance.now() - t) }) }; const t = performance.now(); f() })`
  const seen = await v.js(page)
  await close()
  ok('one-voice.stay.1 closing the window hides it while a room goes on, and the panel says so', await until(async () => !(await shown('app')) && await shown('panel')) && await has(p, 'your rooms go on working'), say(await v.windows()))
  await shot(p, 'panel-stayed')
  // macOS says what happened up to 50 ms late. Said on purpose here: that the window was shown, and that the panel lost the keyboard it had before.
  await v.inApp(`(w, e) => { w.emit('show'); w.emit('restore'); e.BrowserWindow.getAllWindows().find((x) => x !== w).emit('blur') }`); await sleep(400)
  ok('one-voice.stay.11 late word about the time before does not put that away', await shown('panel') && (await words(p)).includes('your rooms go on working') && !(await shown('app')), say(await v.windows()))
  // Hidden while it draws, a page Chromium knows is hidden can stop until it is shown again, and every room with it.
  const goes = await Promise.race([v.js(page), sleep(8000).then(() => null)])
  // Twenty waits of 50 ms. Slowed down by Chromium they are a second each, so 19 s; a busy Mac runner takes up to 2.6 s.
  ok('one-voice.stay.7 the hidden page goes on without being slowed down, knows nobody sees it, and moves nothing', goes !== null && goes.hidden && goes.moving === 0 && goes.took < 6000, say({ hidden: goes, seen: seen.took }))
  if (mac) ok('one-voice.stay.2 it does not take the keyboard to say it', (await v.windows()).panel?.focused === false, say(await v.windows()))
  await p.js(typed('x'.repeat(2001)))
  await p.js(press('Start')); await sleep(200); await p.js(typed('')); await p.js(`window.quick.ask({ kind: 'begin', draftId: 'none', version: 'none' })`)
  ok('one-voice.stay.8 once the panel is used, its answers have the place of what it said about the window', !(await words(p)).includes('your rooms go on working') && (await words(p)).includes('under 2000'), await words(p))
  await v.tray()
  await sleep(300); if (!await shown('panel')) await v.tray()
  ok('one-voice.stay.3 the panel works on with the window hidden', await p.js(`window.quick.hello().then((s) => s.app === 'here' && s.view.rooms.length === 1)`), await words(p))
  const where = await p.js(`window.quick.hello().then((s) => s.view.folder)`)
  ok('one-voice.say.4 with an agent at work in a copy of its own, the next sentence still goes to the repository', where?.path === v.repo, say(where))
  await p.js(`document.querySelector('.quick__rooms button, .quick__waits button').click()`)
  ok('one-voice.stay.4 opening something brings the window back at that place, and the panel goes', await until(async () => (await shown('app')) && !(await shown('panel'))), say({ ...(await v.windows()), words: await words(p) }))
  await close(); await sleep(1500)
  ok('one-voice.stay.5 the second time it says nothing', !(await shown('app')) && !(await shown('panel')), say(await v.windows()))
  await v.main.js(`require('electron').app.emit('activate')`)
  ok('one-voice.stay.6 the Dock brings it back', await until(() => shown('app')) && await until(() => v.js('!document.hidden')), say(await v.windows()))
  await v.inApp("(w) => { w.emit('minimize') }"); await sleep(400)
  const unmoved = await v.js('!document.hidden')
  // What a Mac says of a window that another one covers, and when it can be seen again.
  await v.inApp("(w) => { w.emit('hide') }"); await sleep(400)
  const covered = (await v.js('document.hidden')) && !(await v.inApp('(w) => w.webContents.getBackgroundThrottling()'))
  await v.inApp("(w) => { w.emit('show') }"); await sleep(400)
  ok('one-voice.stay.12 a window that is covered counts as one nobody sees until it is seen again, and one that is not minimised is not taken for it', unmoved && covered && await v.js('!document.hidden') && await v.inApp('(w) => w.webContents.getBackgroundThrottling()'), say({ unmoved, covered }))
  if (mac) {
    // Covered for real, by a window of somebody else's: this one.
    const box = (await v.windows()).app.box, { BrowserWindow } = require('electron')
    const over = new BrowserWindow({ x: box.x, y: box.y, width: box.width, height: box.height, frame: false, alwaysOnTop: true, backgroundColor: '#000' })
    await over.loadURL('about:blank'); over.setBounds({ x: box.x - 10, y: box.y, width: box.width + 20, height: box.height + 20 }); await sleep(4000)
    const pace = await Promise.race([v.js(page), sleep(8000).then(() => null)]), told = !(await v.inApp('(w) => w.webContents.getBackgroundThrottling()'))
    ok('one-voice.hid.3 covered by another window it goes on without being slowed down', pace !== null && pace.took < 6000, say({ pace, told, over: over.getBounds(), box }))
    over.destroy(); await sleep(800)
    ok('one-voice.hid.4 and draws again once it is seen', await v.js('!document.hidden'), say(await v.windows()))
  }

  if (mac) {
    // Elsewhere the app ends with its window.
    await v.inApp('(w) => w.destroy()'); await sleep(500); await v.tray()
    ok('one-voice.none.1 with no window at all, the panel opens the rooms without showing the app', await has(p, 'Let members export their recipes', 30000) && !(await shown('app')), say(await v.windows()))
    await p.js(`window.quick.close()`); await v.main.js(`require('electron').app.emit('activate')`); await until(() => shown('app'))
  }

  // ── A page that loads again, and one that stays dead ──
  if (!mac) {
    await v.inApp('(w) => { w.webContents.reload(); setTimeout(() => w.close(), 400) }'); await sleep(2500)
    ok('one-voice.stay.9 closed in the second it loads again, it is hidden and not gone', (await v.windows()).app?.visible === false, say(await v.windows()))
    const t = Date.now(), carried = await p.js(`window.quick.ask({ kind: 'go', place: { level: 'floor' } })`)
    ok('one-voice.stay.10 an ask made with the panel away is still carried', carried.ok && Date.now() - t < 8000 && await until(() => shown('app')), say({ carried, ms: Date.now() - t }))
  } else {
    await v.main.js(`require('electron').app.hide()`); await sleep(1000)
    ok('one-voice.hid.2 hidden by ⌘H it goes on at full speed too', (await v.inApp('(w) => w.webContents.getBackgroundThrottling()')) === false && await v.inApp(`(w) => w.webContents.executeJavaScript('document.hidden')`), say(await v.windows()))
    await v.tray(); await sleep(800)
    ok('one-voice.hid.1 with the app hidden by ⌘H the panel still opens', (await shown('panel')) && await p.js(`document.visibilityState === 'visible'`), say(await v.windows()))
    await p.js(`window.quick.close()`); await v.main.js(`require('electron').app.show()`); await sleep(500)
  }

  for (let i = 0; i < 4; i += 1) { await v.inApp('(w) => { w.webContents.forcefullyCrashRenderer() }'); await sleep(1800) }
  await p.js(`window.quick.close()`); await v.tray()
  ok('one-voice.dead.1 with a page that stays dead, the panel says so after half a minute', await has(p, 'has not opened its rooms', 36000), await words(p))
  await p.js(press('Open Terminal Canvas'))
  ok('one-voice.dead.2 and opening it from there loads it again', await until(async () => (await shown('app')) && !(await v.inApp('(w) => w.webContents.isCrashed()')) && await v.inApp(`(w) => w.webContents.executeJavaScript("document.querySelector('.one') !== null")`), 20000), say(await v.windows()))

  if (mac) {
    // Until the guard has given up on it and it stays dead. Elsewhere the app ends with its window.
    let dead = false
    for (let i = 0; i < 4 && !dead; i += 1) { await v.inApp('(w) => { w.webContents.forcefullyCrashRenderer() }'); await sleep(1800); dead = await v.inApp('(w) => w.webContents.isCrashed()') }
    await close()
    ok('one-voice.dead.3 a window whose page is dead closes, though a room was going on', dead === true && await until(async () => (await v.windows()).app === undefined), say({ dead, ...(await v.windows()) }))
    await v.main.js(`require('electron').app.emit('activate')`)
    ok('one-voice.dead.4 and the Dock makes a new one that works', await until(async () => (await shown('app')) && await v.inApp(`(w) => w.webContents.executeJavaScript("document.querySelector('.one') !== null")`).catch(() => false), 20000), say(await v.windows().catch(() => null)))
  }

  if (!await shown('panel')) await v.tray()
  await has(p, 'Works in')
  await v.inApp(`(w) => w.webContents.executeJavaScript("location.href = 'https://example.invalid/'; true")`); await sleep(1500)
  ok('one-voice.stay.13 a link the app stops does not make the panel think the app is starting', await p.js(`window.quick.hello().then((s) => s.app === 'here' && s.view !== null)`), await words(p))
  await p.js(`window.quick.close()`)

  // ── Work last begun in an agent's copy, which the prompt bar can do ──
  const inPage = (x) => v.inApp(`(w) => w.webContents.executeJavaScript(${say(x)})`)
  const copy = await inPage(`Promise.all([window.canvas.worktree.list(), window.canvas.workspace.list()]).then(([all, l]) => { const k = 'tc-lead:' + l.find((x) => x.active).id; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), folder: all[0].path })); return all[0].path })`)
  await v.inApp('(w) => { w.webContents.reload() }'); await sleep(3000); if (!await shown('panel')) await v.tray()
  await until(async () => (await p.js(`window.quick.hello().then((s) => s.view?.folder?.path ?? null)`)) !== null, 15000)
  const from = await p.js(`window.quick.hello().then((s) => s.view?.folder)`)
  ok('one-voice.say.5 an agent’s copy is never offered, also where work was last begun in one', from?.name === 'recipes', say({ copy, from, state: await p.js(`window.quick.hello()`), kept: await inPage(`JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('tc-lead')))`), w: await v.windows() }))
  await p.js(`window.quick.close()`)

  // ── With the canvas in front: no panel, and the rooms go on (M1408, verify-one-behind.cjs) ──
  // By main: on a Mac the page this file first held is gone with its window.
  await v.inApp(`(w) => w.webContents.executeJavaScript("window.canvas.settings.set('labs.oneZoom', false).then(() => true)")`); await sleep(1200)
  await v.tray(); await sleep(800)
  ok('one-voice.off.1 with the canvas in front, the item opens no panel', !(await shown('panel')), say(await v.windows()))
  await close()
  ok('one-voice.off.2 and a room that goes on keeps the closed window there too', await until(async () => (await v.windows()).app?.visible === false), say(await v.windows().catch(String)))
}

self.whenReady().then(async () => {
  let v
  try { v = await openVoiceApp(); await run(v) } catch (e) { ok('one-voice.panel.0 the app was driven to the end', false, String(e?.stack ?? e)) }
  try { if (v) await v.end() } catch (e) { console.log('end:', e?.message) }
  clearTimeout(watchdog)
  const bad = results.filter((r) => !r.pass)
  done = true
  console.log(`\n${results.length - bad.length}/${results.length} passed`)
  process.exit(bad.length === 0 ? 0 : 1)
})
