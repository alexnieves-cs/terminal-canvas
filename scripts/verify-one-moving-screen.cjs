// suite: electron
/* Run with: npm run affected -- scripts/verify-one-moving-screen.cjs, or on Linux:
     xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-moving-screen.cjs
   M1302. Bringing a canvas into rooms, on the real floor and the real room (src/web/one-moving), with real keys.
   What goes wrong silently: a yes to something other than what was on screen, a room that starts because
   somebody only opened it, and a keyboard that is nowhere after its button has gone. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
app.commandLine.appendSwitch('enable-unsafe-swiftshader')
app.commandLine.appendSwitch('ignore-gpu-blocklist')
const watchdog = setTimeout(() => { console.log('FAIL  moving.screen.watchdog did not finish in 120s'); app.exit(1) }, 120000)
const eq = (id, got, want) => ok(id, require('node:util').isDeepStrictEqual(got, want), JSON.stringify({ got, want }))

app.whenReady().then(async () => {
  const page = await openGallery('one-moving')
  const win = new BrowserWindow({ width: 1280, height: 820, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: false } })
  win.showInactive()
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(`(async () => { ${code} })()`, true)
  const until = async (code, what) => { for (let i = 0; i < 200; i += 1) { if (await js(`return Boolean(${code})`)) return; await sleep(40) } throw new Error(`never: ${what}`) }
  const CODES = { Escape: ['Escape', 27], Tab: ['Tab', 9], Enter: ['Enter', 13, '\r'], ' ': ['Space', 32, ' '] }
  const key = async (name) => {
    const base = { key: name, code: CODES[name][0], windowsVirtualKeyCode: CODES[name][1], ...(CODES[name][2] ? { text: CODES[name][2] } : {}) }
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: CODES[name][2] ? 'keyDown' : 'rawKeyDown', ...base })
    await wc.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    await sleep(80)
  }
  const HELP = `
    window.btn = (words, root = document) => [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).startsWith(words) && b.getClientRects().length > 0)
    window.cards = () => [...document.querySelectorAll('.one-move__room')]
    window.names = () => cards().map((c) => c.querySelector('input').value)
    window.field = (el, v) => { Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) }
    window.sel = (label) => document.querySelector('select[aria-label="Where ' + label + ' goes"]')
    window.rooms = () => movingLog.rooms()`
  const open = async (query, wait = `document.querySelector('.one-moving')`) => { await win.loadURL(page.url(query)); await js(HELP); await until(wait, `the page ?${query}`) }
  const sheet = async () => { await js(`btn('See what').click()`); await until(`cards().length > 0`, 'the plan') }

  // The menus fill when they get the focus, which a window nobody is looking at never gives.
  await open('')
  wc.debugger.attach('1.3')
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  const card = await js(`return { says: document.querySelector('.one-moving').textContent, empty: getComputedStyle(document.querySelector('.one-floor__empty')).visibility, others: document.querySelectorAll('.one-moving__later').length }`)
  await sheet()
  const plan = await js(`return { names: names(), made: movingLog.makes.length, rooms: rooms().length, lead: document.querySelector('.one-move__lead').textContent }`)
  ok('moving.screen.1 a canvas with work and no rooms is offered on the floor, in the place of its empty words, and what would happen is shown with nothing made', card.says.includes('5 rooms') && card.empty === 'hidden' && card.others === 0 && plan.names.length === 5 && plan.made === 0 && plan.rooms === 0 && plan.lead.startsWith('Nothing starts'), JSON.stringify({ card, plan }))

  // The person's own changes, and a yes pressed before the last answer has come.
  await js(`field(cards()[1].querySelector('input'), 'Rate limits')`)
  await until(`names()[1] === 'Rate limits' && btn('Leave out Rate limits')`, 'the new name')
  await js(`btn('Leave out Search spike').click()`)
  await until(`cards().length === 4 && document.querySelector('.one-move__out')`, 'a room left out')
  const kb = await js(`return document.activeElement.className`)
  await js(`sel('Rotate the signing keys').focus()`)
  await sleep(60)
  const list = await js(`return [...sel('Rotate the signing keys').options].map((o) => o.textContent)`)
  await js(`field(sel('Rotate the signing keys'), 'new')`)
  await until(`cards().length === 5`, 'a room of its own')
  const followed = await js(`return document.activeElement.dataset.ref`)
  await js(`sel('Refund part of an order').focus()`); await sleep(60)
  await js(`field(cards()[2].querySelector('input'), '')`); await sleep(150)
  const typing = await js(`return document.querySelectorAll('.one-move [role=alert]').length`)
  await js(`field(cards()[2].querySelector('input'), 'shop')`); await sleep(150)
  await js(`sel('Refund part of an order').focus()`); await sleep(60)
  await js(`field(sel('Refund part of an order'), 'stay'); btn('Make ').click()`)
  await until(`document.querySelector('.one-move__trouble')`, 'the newest plan')
  const early = await js(`return { made: movingLog.makes.length, says: document.querySelector('.one-move__trouble').textContent, gone: sel('Refund part of an order') === null }`)
  await js(`btn('Make ').click()`)
  await until(`document.querySelector('.one-moving__said')`, 'the rooms')
  const after = await js(`return { floor: [...document.querySelectorAll('.one-floor__name > span:first-child')].map((x) => x.textContent), said: document.querySelector('.one-moving__said').textContent, unread: rooms().every((r) => r.reviewed === false), work: rooms().flatMap((r) => r.plan).length, sheet: document.querySelectorAll('.z8-sheet').length }`)
  eq('moving.screen.13 the keyboard goes with what was moved, and a name that is cleared to type another is no error', [followed, typing], ['task:keys', 0])
  ok('moving.screen.2 renamed, left out, given a room of its own and kept on the canvas: the yes makes that, and pressed before the last answer came it shows that answer first', kb === 'one-move__lead' && list.slice(-2).join() === 'A new room,Stays on the canvas' && list.length === 6 && after.floor.length === 5 && after.floor.includes('Rate limits') && after.floor.includes('Rotate the signing keys') && !after.floor.includes('Search spike') && after.work === 6 && after.sheet === 0 && early.made === 0 && early.gone && early.says.startsWith('Your last change'), JSON.stringify({ kb, list, early, after }))
  ok('moving.screen.3 it says that nothing has started, and every room waits to be looked over', after.said.startsWith('5 rooms are here. Nothing has started.') && after.unread, JSON.stringify(after))
  await js(`btn('Undo').click()`)
  await until(`document.querySelector('.one-moving__said')?.textContent.startsWith('Undone') && document.querySelector('.one-moving')`, 'the undo')
  eq('moving.screen.4 undone in one press, the floor is as it was, and the keyboard is on the line that says so', await js(`return [rooms().length, movingLog.undone.length, document.querySelectorAll('.one-floor__card').length, document.activeElement.className]`), [0, 1, 0, 'one-moving__said'])
  await js(`window.canvas.moving.look = async () => ({ kind: 'refused', reason: 'The reason main gives' }); btn('See what').click()`)
  await until(`document.querySelector('.one-moving__said')?.textContent === 'The reason main gives'`, 'the reason main gives')

  await open('make=changed'); await sheet()
  await js(`btn('Make ').click()`)
  await until(`document.querySelector('.one-move__trouble')`, 'the change')
  const changed = await js(`return { made: rooms().length, open: document.querySelectorAll('.z8-sheet').length, at: document.activeElement.className, says: document.querySelector('.one-move__trouble').textContent }`)
  await js(`btn('Make ').click()`)
  await until(`rooms().length > 0`, 'the second yes')
  ok('moving.screen.5 a canvas that changed meanwhile makes nothing: the new plan is shown, said aloud, and a second yes makes that one', changed.made === 0 && changed.open === 1 && changed.at === 'one-move__lead' && changed.says.includes('changed'), JSON.stringify(changed))
  await open('make=refused'); await sheet()
  await js(`btn('Make ').click()`)
  await until(`document.querySelector('.one-move__trouble')`, 'the refusal')
  eq('moving.screen.6 a refusal is shown in the sheet, and the button is there to press again', await js(`return [document.querySelector('.one-move__trouble').textContent, btn('Make ').disabled, rooms().length]`), ['The disk is full', false, 0])

  await open(''); await sheet()
  await js(`window.realLook = canvas.moving.look; canvas.moving.look = async () => { throw new Error('No answer') }; field(cards()[1].querySelector('input'), 'Rate limits')`)
  await until(`document.querySelector('.one-move__trouble')?.textContent === 'No answer'`, 'the failed look')
  await js(`canvas.moving.look = window.realLook; btn('Make ').click()`); await until(`names()[1] === 'Rate limits' && document.querySelector('.one-move__trouble').textContent.startsWith('Your last')`, 'asked again')
  await js(`btn('Make ').click()`); await until(`rooms().length === 5`, 'the rooms after a failed look')
  eq('moving.screen.14 an answer that failed is asked for again by the button', await js(`return rooms().some((r) => r.name === 'Rate limits')`), true)

  // By keyboard alone.
  await open('')
  await js(`btn('See what').focus()`); await key('Enter'); await until(`cards().length > 0`, 'the plan by keyboard')
  await key('Escape')
  const closed = await js(`return [document.querySelectorAll('.z8-sheet').length, document.activeElement.textContent]`)
  await key('Enter'); await until(`cards().length > 0`, 'the plan again')
  await js(`btn('Make ').focus()`); await key('Enter'); await until(`document.querySelectorAll('.one-floor__card').length === 5`, 'the rooms by keyboard')
  await js(`[...document.querySelectorAll('.one-floor__card')].find((c) => c.textContent.startsWith('Checkout')).focus()`); await key('Enter')
  await until(`document.querySelector('.one-unread') && document.querySelector('.room')`, 'the room')
  await js(`btn('Look it over').focus()`); await key('Enter'); await until(`document.querySelector('.one-look')`, 'the look over')
  const look = await js(`return { says: document.querySelector('.one-look [role=status]').textContent, quiet: btn('Open it, start') !== undefined, work: [...document.querySelectorAll('.one-look__work li')].map((x) => x.textContent), begun: [...document.querySelectorAll('.one-look__begun li')].map((x) => [x.querySelector('small').textContent, x.querySelector('[role=switch]').getAttribute('aria-checked')]), reviewed: rooms().find((r) => r.name.startsWith('Checkout')).reviewed }`)
  await js(`btn('Open the room').focus()`); await key('Enter'); await until(`!document.querySelector('.one-unread')`, 'the room open')
  const room = await js(`const r = rooms().find((x) => x.name.startsWith('Checkout')); return { reviewed: r.reviewed ?? 'yes', held: r.handovers.map((h) => h.events.map((e) => e.kind)), others: rooms().filter((x) => x !== r).every((x) => x.reviewed === false), sheet: document.querySelectorAll('.z8-sheet').length }`)
  eq('moving.screen.7 by keyboard: Escape gives it back to what opened the sheet, the rooms are made, and one is looked over', closed, [0, 'See what would happen'])
  eq('moving.screen.8 the look over says what would start and what had begun; begun work waits, and only this room is open', { look, room }, { look: { says: 'Nobody here is given work, because only an agent with a name takes it, and the lead cannot tell whom to bring in. Nothing starts until you hire somebody for this, or ask for a plan here.', quiet: false, work: ['Say why a card was refused'], begun: [['It was being worked on', 'false']], reviewed: false }, room: { reviewed: 'yes', held: [['blocked']], others: true, sheet: 0 } })

  await open(''); await js(`btn('Not now').click()`); await until(`document.querySelector('.one-moving__later')`, 'the small way in')
  const later = await js(`return [document.querySelectorAll('.one-moving').length, getComputedStyle(document.querySelector('.one-floor__empty')).visibility]`)
  await open('keep=1', `btn('Bring in work')`)
  await js(`btn('Bring in work').click()`); await until(`cards().length === 5`, 'the plan from the small way in')
  eq('moving.screen.9 put off, it is a small button, also after a relaunch, and the floor has its own words back', [later, await js(`return document.querySelectorAll('.one-moving').length`)], [[0, 'visible'], 0])
  await js(`document.querySelector('.one-move__stays summary').click(); document.querySelector('.one-move__stays button[aria-label$="in the current app"]').click()`)
  eq('moving.screen.10 something that stays is one press from where it is', await js(`return [movingLog.settings, movingLog.shown.length]`), [[['labs.oneZoom', false]], 1])

  await open('look=newer', `document.querySelector('.one-moving__said')`)
  const newer = await js(`return [document.querySelectorAll('.one-moving').length, document.querySelector('.one-moving__said').textContent.startsWith('A newer Terminal Canvas')]`)
  await open('look=none', `document.querySelector('.one-floor__empty')`); await sleep(200)
  eq('moving.screen.11 a canvas only a newer app can read is said to be that, and where nothing can be moved nothing is offered', [newer, await js(`return document.querySelectorAll('.one-moving, .one-moving__later').length`)], [[0, true], 0])

  await open('many=200')
  const slow = await js(`
    let worst = 0; const seen = new PerformanceObserver((l) => { for (const e of l.getEntries()) worst = Math.max(worst, e.duration) }); seen.observe({ entryTypes: ['longtask'] })
    const t = performance.now(); btn('See what').click()
    while (cards().length === 0) await new Promise((r) => requestAnimationFrame(r))
    await new Promise((r) => setTimeout(r, 200))
    return { ms: performance.now() - t - 200, worst, rooms: cards().length, rows: document.querySelectorAll('.one-move select').length, options: document.querySelectorAll('.one-move option').length }`)
  ok('moving.screen.12 200 panels and 200 tasks open as a plan in under a second, with the rooms listed in no menu nobody opened', slow.ms < 1000 && slow.rooms === 20 && slow.options === slow.rows, JSON.stringify(slow))

  clearTimeout(watchdog); page.close()
  const bad = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - bad}/${results.length} passed`)
  app.exit(bad === 0 ? 0 : 1)
}).catch((e) => { console.log(`FAIL  moving.screen.run ${e.stack}`); app.exit(1) })
