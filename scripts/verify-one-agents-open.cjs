// suite: electron
/* Run with: npm run affected -- scripts/verify-one-agents-open.cjs, or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-agents-open.cjs
   M1252. An agent's profile, opened with real clicks in the practice room (src/web/try).
   What goes wrong silently: a shape on a card also flies you into the room; a profile opened from Settings lies
   under it; and a choice looks saved while the agent keeps what it had. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
const watchdog = setTimeout(() => { console.log('FAIL  one.agents.watchdog did not finish in 90s'); app.exit(1) }, 90000)

app.whenReady().then(async () => {
  const page = await openGallery('try')
  const win = new BrowserWindow({ width: 1280, height: 820, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
  const until = async (code, what) => { for (let i = 0; i < 200; i += 1) { if (await js(`return Boolean(${code})`)) return; await sleep(50) } throw new Error(`never: ${what}`) }
  await win.loadURL(page.url(''))
  await until(`document.querySelector('.one [data-room-card] [data-agent-id]')`, 'an agent on the floor')
  await until(`document.querySelector('.startup-splash') === null`, 'the app without its splash')
  wc.debugger.attach('1.3')
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  // Where it is drawn, and only if nothing lies over it there.
  const click = async (find) => {
    const at = await js(`const e = ${find}; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, top = document.elementFromPoint(x, y); return { x, y, over: e === top || e.contains(top) ? null : top?.className ?? 'nothing' }`)
    if (at === null || at.over !== null) throw new Error(`cannot be clicked: ${find} ${say(at)}`)
    for (const type of ['mousePressed', 'mouseReleased']) await wc.debugger.sendCommand('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 })
    await sleep(200)
  }
  const key = async (name, code, n) => { for (const type of ['rawKeyDown', 'keyUp']) await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: n }); await sleep(200) }
  const escape = () => key('Escape', 'Escape', 27)
  const button = (words, inside = '.one-agent') => `[...document.querySelectorAll('${inside} button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === '${words}')`
  const now = () => js(`return { level: document.querySelector('.one').dataset.level, who: document.querySelector('.one-agent h2')?.textContent ?? null, on: document.querySelector('.one-agent__on')?.textContent ?? null, sheets: document.querySelectorAll('.z8-sheet').length }`)
  await js(`const at = Date.now(); window.canvas.env.engines = async () => [{ backend: 'claude', installed: true, signIn: 'found', models: { kind: 'list', at, models: [{ value: 'big', name: 'Big', says: 'For hard work', standard: true }, { value: 'small', name: 'Small', says: 'For simpler tasks' }] }, plan: { kind: 'silent', why: 'Claude Code reports no plan limits for this sign-in' } }]`)

  const face = `document.querySelector('.one [data-room-card] [data-agent-id^="t:"]')`
  const id = await js(`return ${face}.dataset.agentId`)
  await click(face)
  const opened = await now()
  await sleep(700)
  const stayed = await now()
  ok('one.agents.open.1 a click on a shape on a card opens that agent and does not go into the room', opened.who !== null && stayed.level === 'floor' && stayed.who === opened.who, say({ opened, stayed }))
  await until(`/Big/.test(document.querySelector('.one-agent__on')?.textContent)`, 'its model')
  const plan = await js(`return document.querySelector('.one-agent').textContent`)
  ok('one.agents.open.2 where the service gives no plan figure the profile says that, and shows no bar', plan.includes('reports no plan limits') && !/% used/.test(plan), plan.slice(0, 600))

  const kept = () => js(`return (await window.canvas.teammate.list()).find((t) => 't:' + t.id === ${say(id)})?.engine ?? null`)
  await click(button('Change'))
  await click(`[...document.querySelectorAll('.one-agent__models label')].find((l) => /Small/.test(l.textContent))`)
  await click(button('Use it'))
  await until(`/Small/.test(document.querySelector('.one-agent__on')?.textContent)`, 'the new model')
  const chosen = await kept()
  await click(button('Undo'))
  await until(`/Big/.test(document.querySelector('.one-agent__on')?.textContent)`, 'the old model')
  const undone = await kept()
  ok('one.agents.open.3 a model chosen here is kept with the agent as your choice, and Undo takes it back', chosen?.model === 'small' && chosen.by === 'you' && undone?.model === undefined, say({ chosen, undone }))
  await escape()
  const closed = await now()
  ok('one.agents.open.4 Escape closes the profile and nothing else', closed.who === null && closed.level === 'floor', say(closed))

  // A keyboard on the card means the card.
  await js(`document.querySelector('.one [data-room-card] button').focus()`)
  await key('Enter', 'Enter', 13)
  await js(`if (document.querySelector('.one').dataset.level === 'floor' && !document.querySelector('.one-agent')) document.activeElement.click()`)
  await until(`document.querySelector('.one').dataset.level === 'room'`, 'the room')
  await sleep(900)
  const entered = await now()
  await click(`[...document.querySelectorAll('.one [data-agent-id^="t:"]')].find((e) => { const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return b.width > 0 && !e.closest('button, label, [data-room-card]') && (e === t || e.contains(t)) })`)
  const inside = await now()
  ok('one.agents.open.5 a card worked from the keyboard still goes into its room, and a shape in the room opens its agent too', entered.who === null && inside.who !== null && inside.level === 'room', say({ entered, inside }))
  await escape()

  await click(`document.querySelector('.one-set__open')`)
  const name = await js(`return [...document.querySelectorAll('.one-set button')].map((b) => b.getAttribute('aria-label') ?? '').find((l) => l.startsWith('Open '))`)
  await click(button(name, '.one-set'))
  const over = await js(`const p = document.querySelector('.one-agent'), b = p.getBoundingClientRect(); return { who: p.querySelector('h2').textContent, onTop: p.contains(document.elementFromPoint(b.left + b.width / 2, b.top + 30)), has: p.contains(document.activeElement) }`)
  await escape()
  const back = { ...(await now()), has: await js(`return document.activeElement.closest('.one-set') !== null`) }
  ok('one.agents.open.6 from the list in Settings a profile lies on top and has the keyboard, and Escape goes back to the list', `Open ${over.who}` === name && over.onTop && over.has && back.who === null && back.sheets === 1 && back.has, say({ name, over, back }))
  page.close()
}).catch((e) => { ok(`one.agents.open threw: ${e.stack ?? e}`, false) }).finally(() => {
  clearTimeout(watchdog)
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length} of ${results.length} checks passed`)
  app.exit(bad.length === 0 ? 0 : 1)
})
