/* M1121. The screens themselves, in a real window: what a tile paints and when
   it stops, taking over and handing back by hand, what is asked, and thirty of
   them at once with what a frame then costs. The numbers it prints are the
   measurement; the limits are wide, because a hosted machine is not a Mac on a
   desk. */
// suite: electron
'use strict'
const { join } = require('node:path')
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { buildStage } = require('./lib/one-screen-stage.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const page = buildStage()
app.on('window-all-closed', () => {})
setTimeout(() => { console.log('FAIL view.watchdog the suite did not finish in 120s'); app.exit(1) }, 120_000).unref()

/* Runs in the page, before anything is drawn: counts the paints of each tile. */
const COUNT = `window.paints = 0
const get = HTMLCanvasElement.prototype.getContext
HTMLCanvasElement.prototype.getContext = function (...a) { if (this.classList.contains('zv-picture')) window.paints++; return get.apply(this, a) }`

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1440, height: 900, webPreferences: { backgroundThrottling: false } })
  const errors = []
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message) })
  await win.loadFile(page)
  win.showInactive()
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const s = window.stage, $ = (q) => document.querySelector(q), all = (q) => [...document.querySelectorAll(q)], sleep = (ms) => new Promise((r) => setTimeout(r, ms)); ${code} })()`)
  const press = (keyCode, modifiers = []) => { for (const type of ['keyDown', 'char', 'keyUp']) if (type !== 'char' || keyCode.length === 1) win.webContents.sendInputEvent({ type, keyCode, modifiers }) }
  const soon = async (that) => { if (!await run(`for (const end = Date.now() + 5000; Date.now() < end;) { if (${that}) return true; await sleep(20) }; return false`)) ok('view.wait.1 this came within 5 seconds', false, that) }
  const click = (words) => run(`const b = all('.zv-full button').find((x) => x.textContent.startsWith(${JSON.stringify(words)})); b?.click(); await sleep(150); return b !== undefined`)
  const hud = () => run(`return $('.zv-hud p')?.textContent`)

  await run(`${COUNT}
    s.add('t1', false, 'Mara'); s.add('c1', true, 'Otto'); s.add('t2', false, 'Kit')
    s.registry.ensure('t2').dormant = true
    s.say('c1', [{ id: 'u', role: 'user', at: 1, blocks: [{ type: 'text', text: 'Add an export button.' }] },
      { id: 'a', role: 'assistant', at: 1, blocks: [{ type: 'text', text: 'Adding it.' }, { type: 'tool_use', id: 'x', name: 'Edit', input: { file_path: '/w/a.ts', old_string: 'one\\ntwo', new_string: 'one\\n2' } }, { type: 'tool_use', id: 'y', name: 'Bash', input: { command: 'npm test' } }] },
      { id: 'r', role: 'user', at: 1, blocks: [{ type: 'tool_result', toolUseId: 'y', content: '3 passed', isError: false }] }])
    s.refresh(); await sleep(300)`)
  const grid = await run(`const h = s.registry.get('t1'); return { spawned: h.spawned, size: h.handle.size(), sent: s.resized.length }`)
  ok('view.start.1 an agent off the canvas starts when its screen is seen, with a real grid; one asleep does not', grid.spawned && grid.size.cols > 60 && await run(`return !s.registry.get('t2').spawned && document.body.textContent.includes('Kit is asleep')`), JSON.stringify(grid))
  const tile = await run(`s.data('t1', '\\x1b[31mhello\\x1b[0m\\r\\n'); await sleep(500)
    const c = $('.zv-picture'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] < 120 && d[i + 2] < 120) red++
    return red`)
  ok('view.tile.1 a terminal\'s output is on its tile, in its colours', tile > 20, `${tile} red pixels`)
  const work = await run(`return $('.zv-work').innerText`)
  ok('view.tile.2 a chat\'s tile shows what it said, the file it changed and the command it ran', ['Adding it.', 'a.ts', '- two', '+ 2', 'npm test', '3 passed'].every((w) => work.includes(w)), JSON.stringify(work))

  const count = (where) => run(`document.getElementById('root').style.transform = ${JSON.stringify(where)}; await sleep(300); window.paints = 0; const from = performance.now()
    for (let i = 0; i < 20; i++) { s.data('t1', 'line ' + i + '\\r\\n'); await sleep(50) } return Math.round(window.paints * 1e4 / (performance.now() - from)) / 10`)
  const near = await count(''), far = await count('translateX(-9000px)')
  ok('view.quiet.1 a tile is painted a few times a second while its agent prints, and never while nobody can see it', near >= 2 && near <= 6 && far === 0, `a second: ${JSON.stringify({ near, far })}`)
  await run(`document.getElementById('root').style.transform = ''; s.setLive(false); await sleep(300)`)
  const still = await count('')
  ok('view.quiet.2 a still tile is hardly ever painted', still <= 1, `a second: ${still}`)

  // By hand.
  await run(`s.setLive(true); s.go({ level: 'screen', roomId: 'r', panelId: 't1', outside: true }); await sleep(400)`)
  ok('view.full.3 opened from outside it is shown, and a Return you were typing does not press Take over', await run(`return $('.zv-term .xterm') !== null && document.activeElement.closest('.zv-full') === null`), await run('return document.activeElement.outerHTML.slice(0, 80)'))
  await run(`s.go({ level: 'room', roomId: 'r' }); await sleep(300); s.go({ level: 'screen', roomId: 'r', panelId: 't1' }); await sleep(400)`)
  ok('view.full.1 at full size it is the real terminal, and the keyboard is on Take over', await run(`return $('.zv-term .xterm') !== null && document.activeElement.textContent === 'Take over'`))
  await run(`$('.zv-term textarea').focus()`)
  press('x'); await sleep(150)
  ok('view.full.2 a key pressed while watching reaches nobody and says what it takes', (await hud()).includes('Take over to type') && await run('return s.wrote.length === 0'), await hud())
  await click('Take over')
  press('l'); press('s'); await run(`s.registry.tell('t1', 'hi'); await sleep(150)`)
  ok('view.hands.1 taken over, the keys go in, everybody can see it, and a message waits', await run(`return s.wrote.map((w) => w.data).join('') === 'ls' && $('.zv-screen').hasAttribute('data-yours')`) && (await hud()) === 'You have the controls 1 message waits for you to hand it back', await hud())
  press('Escape', ['meta']); await sleep(200)
  ok('view.hands.2 handing back over unsent words asks', (await hud()).includes('You typed something you have not sent') && await run(`return s.registry.get('t1').held !== null && s.wrote.length === 2`), await hud())
  ok('view.hands.7 with the keyboard on keeping them, so a second Return does not send it', await run(`return document.activeElement.textContent === 'Keep the controls'`))
  await run(`s.setLab(false); await sleep(400)`)
  ok('view.off.1 the window turned off over half-typed words: nothing is sent, and it is still theirs', await run(`return s.wrote.map((w) => w.data).join('') === 'ls' && s.registry.get('t1').held !== null`))
  await run(`s.setLab(true); await sleep(400)`)
  await click('Keep the controls'); press('Return'); await sleep(100)
  await run(`s.go({ level: 'room', roomId: 'r' }); await sleep(300)`)
  ok('view.hands.3 stepping out keeps them, and the tile says so', await run(`return all('.zv-screen')[0].textContent.includes('You have the controls') && s.registry.get('t1').held !== null`))
  await run(`s.go({ level: 'screen', roomId: 'r', panelId: 't1' }); await sleep(300); $('.zv-term textarea').focus()`)
  press('Escape', ['meta']); await sleep(400)
  ok('view.hands.4 handed back with the keyboard, and what waited went in', await run(`return s.registry.get('t1').held === null && s.wrote.map((w) => w.data).join('') === 'ls\\rhi\\r'`), JSON.stringify(await run('return s.wrote')))
  ok('view.hands.8 and the keyboard is on Take over again', await run(`return document.activeElement.textContent === 'Take over'`))
  await click('Take over'); press('q'); await run(`s.registry.tell('t1', 'second'); s.setLab(false); await sleep(400)`)
  await run(`$('.zv-term textarea').focus()`); press('Return'); await sleep(900)
  ok('view.off.2 off over half-typed words, and then they are sent: the message comes after them', await run(`return s.wrote.map((w) => w.data).join('').endsWith('q\\rsecond\\r') && s.registry.get('t1').held === null`), JSON.stringify(await run('return s.wrote')))
  await run(`s.setLab(true); await sleep(300)`)
  await click('Take over'); await run(`s.registry.tell('t1', 'late'); s.exit('t1'); await sleep(200)`)
  ok('view.hands.5 its program ended while you had it: it says so, and what did not go in', await run(`return $('.zv-ask[role=alert]')?.textContent.includes('1 message was not sent') && s.registry.get('t1').held === null && $('.zv-hud').textContent.includes('Start it again') && !$('.zv-hud').textContent.includes('Take over')`), await hud())
  await click('Dismiss')
  ok('view.hands.6 and it stays until somebody has seen it', await run(`return $('.zv-ask') === null && s.registry.undelivered('t1').length === 0`))
  await click('Next')
  ok('view.next.1 Next goes to the next agent in the room', await run(`return $('.zv-feed') !== null`) && (await hud()).startsWith('Otto'))
  await run(`s.ask([{ id: 'c1', requestId: 'q', toolName: 'Bash', argument: 'rm x', action: 'rm x -r', actionIsCode: true }]); await sleep(150)`)
  await click('Allow')
  ok('view.ask.1 what it asks is on its screen whole, and is answered there', await run(`return $('.zv-ask').textContent.includes('rm x -r') && JSON.stringify(s.answered) === '[["c1","q",true]]'`))
  await run(`s.ask([]); s.go({ level: 'screen', roomId: 'r', panelId: 't2' }); await sleep(200)`)
  await click('Wake it'); await sleep(300)
  ok('view.wake.1 one asleep is woken from its screen, and is then there', await run(`return s.registry.get('t2').spawned && $('.zv-term .xterm') !== null`))
  ok('view.resize.1 no process heard of a resize in all of that', await run('return s.resized.length === 0'))

  // A chat with nothing in it yet, watched from the start.
  await run(`s.add('c2', true, 'Noor'); s.say('c2', []); s.refresh(); s.go({ level: 'screen', roomId: 'r', panelId: 'c2' }); await sleep(200)
    s.say('c2', Array.from({ length: 90 }, (_, i) => ({ id: 'm' + i, role: 'assistant', at: 1, blocks: [{ type: 'text', text: 'Step ' + i + '.' }] }))); await sleep(700)`)
  const feed = () => run(`const f = $('.zv-feed'); return { low: f.scrollHeight - f.scrollTop - f.clientHeight, tall: f.scrollHeight > f.clientHeight + 200 }`)
  const followed = await feed()
  ok('view.feed.1 opened empty, it follows the work as it comes', followed.tall && followed.low < 2, JSON.stringify(followed))
  const kept = await run(`const f = $('.zv-feed'); f.scrollTop = 0; await sleep(100); const at = () => [...f.querySelectorAll('.zv-said')].find((e) => e.textContent.trim() === 'Step 30.').getBoundingClientRect().top
    const before = at(); [...f.querySelectorAll('button')].find((b) => b.textContent === 'Show earlier').click(); await sleep(200); return [before, at()]`)
  ok('view.feed.2 Show earlier leaves what is being read where it is', Math.abs(kept[0] - kept[1]) < 60, JSON.stringify(kept))
  await run(`s.go({ level: 'room', roomId: 'r' }); await sleep(300)`)
  ok('view.font.1 the letters are Geist Mono, not a fallback', await run(`await document.fonts.ready; return [...document.fonts].some((f) => f.family.includes('Geist Mono') && f.status === 'loaded')`))

  // M1122. Taking over a chat agent whose work somebody else is reading.
  await run(`const X = { base: 'aaaa', content: '1'.repeat(32) }; s.identity = X
    s.rooms[0].plan.push({ itemId: 'w1' }, { itemId: 'w2' }); s.rooms[0].handovers.push({ itemId: 'w2', events: [{ kind: 'assigned', at: 1, agent: 't:m-c1', by: 'lead' }, { kind: 'built', at: 2, agent: 't:m-c1', change: X }] }, { itemId: 'w1', events: [{ kind: 'assigned', at: 1, agent: 't:m-c1', by: 'lead' }, { kind: 'built', at: 2, agent: 't:m-c1', change: X }] })
    s.go({ level: 'screen', roomId: 'r', panelId: 'c1' }); await sleep(300)`)
  await click('Take over')
  ok('view.chat.1 a chat agent is stopping, and says what it finishes first', (await hud()).startsWith('Otto is stopping for you It finishes this first: npm test'), await hud())
  await run(`s.go({ level: 'room', roomId: 'r' }); await sleep(300)`)
  ok('view.chat.1b in the room its tile says that it is stopping', await run(`return all('.zv-screen')[1].textContent.includes('Stopping for you')`))
  await run(`s.go({ level: 'screen', roomId: 'r', panelId: 'c1' }); await sleep(400)`)
  await click('Stop it now')
  ok('view.chat.2 or at once, if you say so', await run(`return JSON.stringify(s.took) === '[["c1",false],["c1",true]]'`))
  await run(`s.event({ id: 'c1', type: 'with-you', withYou: { since: 1, state: 'stopping', cut: true } }); await sleep(150)`)
  ok('view.chat.2b said once: the button is gone, and the keyboard is on the one that is left', await run(`return ![...document.querySelectorAll('.zv-hud button')].some((b) => b.textContent === 'Stop it now') && document.activeElement.textContent === 'Never mind'`), await hud())
  await run(`s.event({ id: 'c1', type: 'with-you', withYou: { since: 1, state: 'yours' } }); await sleep(600)`)
  ok('view.chat.3 yours, a terminal of your own is beside its work, in its folder, and has the keyboard', await run(`const own = s.registry.get('hands-c1'); return $('.zv-own .xterm') !== null && $('.zv-feed') !== null && own.spec.cwd === '/work/recipes' && $('.zv-own').contains(document.activeElement)`))
  const before = await run('return s.wrote.length')
  press('l'); press('s'); await sleep(150)
  ok('view.chat.4 and what you type goes there', await run(`return s.wrote.slice(${before}).map((w) => w.panelId + w.data).join() === 'hands-c1l,hands-c1s'`), JSON.stringify(await run(`return s.wrote.slice(${before})`)))
  await run(`s.go({ level: 'room', roomId: 'r' }); await sleep(300)`)
  ok('view.chat.5 stepping out keeps it, and its tile says so', await run(`return all('.zv-screen')[1].textContent.includes('You have the controls') && s.gave.length === 0`))
  await run(`s.go({ level: 'screen', roomId: 'r', panelId: 'c1' }); await sleep(500); s.identity = { base: 'aaaa', content: '2'.repeat(32) }; s.back = { changed: [{ path: 'a', what: 'changed' }, { path: 'b', what: 'added' }], told: true, waited: 0 }`)
  await run(`s.refuses = true`); press('Escape', ['meta']); await sleep(400)
  ok('view.chat.6b one that fails says so, and it is still yours', (await hud()).includes('could not be handed back'), await hud())
  await run(`s.refuses = false; s.kept = s.back; s.back = null`); press('Escape', ['meta']); await sleep(400)
  ok('view.chat.6a an answer that never came tells the room nothing', await run(`return s.rooms[0].handovers.every((h) => h.events.length === 2)`))
  await run(`s.back = s.kept; s.itsOwn = { base: 'aaaa', content: '9'.repeat(32) }; s.event({ id: 'c1', type: 'with-you', withYou: { since: 1, state: 'yours' } }); await sleep(500)`)
  press('Escape', ['meta']); press('Escape', ['meta'])
  await soon(`s.rooms[0].handovers.every((h) => h.events.at(-1).by === 'you')`); await sleep(400)
  ok('view.chat.6 handed back with the keyboard from your terminal, it knows what you changed', (await hud()).startsWith('Otto has it again, and knows which 2 files changed'), await hud())
  const told = await run(`return s.rooms[0].handovers.find((h) => h.itemId === 'w1').events.at(-1)`)
  ok('view.chat.7 and the room knows that you changed the work it was checking', told.kind === 'changed' && told.by === 'you' && told.change.content === '2'.repeat(32), JSON.stringify(told))
  ok('view.chat.7b all of the work it was checking, each told once however often it is pressed', await run(`return s.rooms[0].handovers.every((h) => h.events.length === 3 && h.events[2].by === 'you')`), JSON.stringify(await run(`return s.rooms[0].handovers`)))
  ok('view.chat.8 your terminal is still there for next time, and nobody is typing in it', await run(`const own = s.registry.get('hands-c1'); return own.status.kind === 'running' && own.held === null && $('.zv-own') === null`))
  await run(`s.event({ id: 'c1', type: 'with-you', withYou: { since: 1, state: 'yours' } }); await sleep(500); s.back = { changed: [], told: false, waited: 0 }`)
  await run(`s.itsOwn = null`); await click('Hand back'); await sleep(300)
  ok('view.chat.9 nothing changed: it says that, and the room hears nothing', (await hud()).includes('No file changed, outside folders git ignores') && await run(`return s.rooms[0].handovers[0].events.length === 3`), await hud())
  await run(`s.exit('hands-c1'); s.event({ id: 'c1', type: 'with-you', withYou: { since: 1, state: 'yours' } }); await sleep(500)`)
  ok('view.chat.10 a terminal of yours that ended says so', await run(`return $('.zv-own').textContent.includes('Your terminal ended')`))
  await click('Open it again'); await sleep(400)
  ok('view.chat.11 and opens again', await run(`return $('.zv-own .xterm') !== null && s.registry.get('hands-c1').status.kind === 'running'`))
  await run(`s.setLab(false); await sleep(500)`)
  ok('view.off.3 the window turned off: the agent has it again, and no terminal is left that nobody can see', await run(`return s.registry.get('hands-c1') === undefined && s.gave.length === 5`), JSON.stringify(await run('return s.gave')))
  await run(`s.setLab(true); await sleep(300); s.go({ level: 'room', roomId: 'r' }); await sleep(300)`)

  // Come to rest after the full screen was left. Then a terminal agent, and a conversation that is closed.
  const last = (item) => run(`return s.rooms[0].handovers.find((h) => h.itemId === '${item}')?.events.at(-1)`)
  const given = (item, who, c) => run(`const X = { base: 'aaaa', content: '${c}'.repeat(32) }; s.identity = X; s.rooms[0].plan.push({ itemId: '${item}' }); s.rooms[0].handovers.push({ itemId: '${item}', events: [{ kind: 'assigned', at: 1, agent: '${who === 't3' ? 'p:t3' : `t:m-${who}`}', by: 'lead' }, { kind: 'built', at: 2, agent: '${who === 't3' ? 'p:t3' : `t:m-${who}`}', change: X }] })
    s.go({ level: 'screen', roomId: 'r', panelId: '${who}' }); await sleep(400)`)
  await given('w3', 'c1', '3'); await click('Take over')
  await run(`s.go({ level: 'room', roomId: 'r' }); await sleep(200); s.event({ id: 'c1', type: 'with-you', withYou: { since: 1, state: 'yours' } }); await sleep(200)
    s.identity = { base: 'aaaa', content: '4'.repeat(32) }; s.go({ level: 'screen', roomId: 'r', panelId: 'c1' }); await sleep(500)`)
  // Waited for: git is asked twice before the room is told, and a busy Mac took longer than any fixed wait.
  await click('Hand back'); await soon(`s.rooms[0].handovers.find((h) => h.itemId === 'w3')?.events.at(-1).by === 'you'`)
  ok('view.chat.12 yours after you left its screen: what you changed from then on is told to the room', (await last('w3')).by === 'you', JSON.stringify(await last('w3')))
  await run(`s.event({ id: 'c1', type: 'with-you', withYou: { since: 1, state: 'yours' } }); await sleep(400); return s.registry.get('hands-c1') !== undefined`)
  const there = await run(`return s.registry.get('hands-c1') !== undefined`)
  await run(`s.closeChat('c1'); await sleep(200)`)
  ok('view.chat.13 your terminal ends with the conversation', there && await run(`return s.registry.get('hands-c1') === undefined`))
  await run(`s.add('t3', false, 'Kit'); s.refresh(); await sleep(300)`)
  for (const typed of [false, true]) {
    await given(typed ? 'w5' : 'w4', 't3', typed ? '5' : '6'); await click('Take over')
    // Each step is waited for: on a slow runner a key can take longer than any fixed wait, and then the next one
    // finds the terminal still held, or already given back.
    await soon(`document.activeElement?.closest('.zv-term') != null`)
    if (typed) { const n = await run('return s.wrote.length'); press('x'); press('Return'); await soon(`s.wrote.slice(${n}).map((w) => w.data).join('') === 'x\\r'`) }
    await run(`s.identity = { base: 'aaaa', content: '7'.repeat(32) }`); press('Escape', ['meta'])
    await soon(`s.registry.get('t3').held === null`)
    // Told: waited for. Not told: nothing to wait for, so a moment.
    if (typed) await soon(`s.rooms[0].handovers.find((h) => h.itemId === 'w5').events.length > 2`); else await sleep(400)
    const l = await last(typed ? 'w5' : 'w4')
    ok(typed ? 'view.chat.15 typed into, it is told as yours' : 'view.chat.14 a terminal agent only watched: what changed there was not you', typed ? l.by === 'you' : l.kind === 'built', JSON.stringify([l, await run('return s.wrote.slice(-2)')]))
  }
  // Handed back and taken again before git has said what changed the first time. Three pieces of work are looked at, one by one.
  await run(`s.gitTakes = 200`); await given('w6', 't3', '6')
  for (const [k, now] of [['y', '6'], ['z', '8']]) {
    await click('Take over'); await soon(`document.activeElement?.closest('.zv-term') != null`)
    press(k); press('Return'); await soon(`s.wrote.slice(-2).map((w) => w.data).join('') === '${k}\\r'`)
    if (now === '8') await sleep(1200)
    await run(`s.identity = { base: 'aaaa', content: '${now}'.repeat(32) }`); press('Escape', ['meta']); await soon(`s.registry.get('t3').held === null`)
  }
  await sleep(1500)
  ok('view.chat.17 taken again before git answered the first time: what you changed then is told', (await last('w6')).by === 'you', JSON.stringify(await last('w6')))
  await run(`s.gitTakes = 30`)
  // Taken while the camera still moves there: the terminal is not on the screen yet.
  await run(`document.activeElement?.blur(); s.setShown(false); await sleep(100)`); await click('Take over'); await run('s.setShown(true)')
  await sleep(300)
  ok('view.chat.18 taken while the camera is still moving: the keyboard is in the terminal when it arrives', await run(`return document.activeElement?.closest('.zv-term') != null`), await run('return document.activeElement?.className'))
  await run(`document.activeElement?.blur(); s.setShown(false); await sleep(100); s.setShown(true); await sleep(200)`)
  ok('view.chat.19 back at one you still have, the keyboard is on Hand back', await run(`return document.activeElement?.textContent.startsWith('Hand back') === true`))
  // Return opened it somewhere else and is still down.
  const again = () => { for (const type of ['keyDown', 'char']) win.webContents.sendInputEvent({ type, keyCode: 'Return', modifiers: ['isAutoRepeat'] }) }
  const sent = await run('return s.wrote.length')
  for (let i = 0; i < 4; i++) { again(); await sleep(80) }
  const stay = await run(`return s.registry.get('t3').held !== null && s.wrote.length === ${sent}`)
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' }); press('Escape', ['meta']); await soon(`s.registry.get('t3').held === null`); await sleep(200)
  // And Return on Take over, held: the terminal has the keyboard from then on, and none of it goes in.
  for (const type of ['keyDown', 'char']) win.webContents.sendInputEvent({ type, keyCode: 'Return' })
  await soon(`document.activeElement?.closest('.zv-term') != null`); for (let i = 0; i < 4; i++) { again(); await sleep(80) }
  const unheard = await run(`return s.registry.get('t3').held !== null && s.wrote.length === ${sent}`)
  press('a'); await soon(`s.wrote.length === ${sent} + 1`)
  ok('view.chat.20 a Return held down goes on to no other button and not to the program, and the next key does', stay && unheard && await run(`return s.wrote.at(-1).data === 'a'`), JSON.stringify([stay, unheard, await run('return s.wrote.slice(-3)')]))
  press('Return')
  press('Escape', ['meta']); await soon(`s.registry.get('t3').held === null`)

  await run(`s.go({ level: 'screen', roomId: 'r', panelId: 't3' }); await sleep(400); s.registry.pasteByHand('t3', 'mine'); await sleep(100)`)
  ok('view.hands.9 a paste into a terminal that is only watched is answered too', (await hud()).includes('Take over to type here'), await hud())

  // Thirty at once, all working. `none` is the same output with no screen drawn, which is what the screens are measured against.
  await run(`s.go({ level: 'room', roomId: 'r' }); for (let i = 0; i < 26; i++) s.add('n' + i, i % 3 === 0, s.names[i % 6]); s.refresh(); await sleep(800)`)
  const frames = (setup) => run(`${setup}; await sleep(300); window.paints = 0; let changes = 0
    const watch = new MutationObserver((l) => { changes += l.length }); watch.observe(document.getElementById('root'), { subtree: true, childList: true, characterData: true, attributes: true })
    let n = 0; const feed = setInterval(() => { n++
      for (let i = 0; i < 26; i++) if (i % 3 !== 0) s.data('n' + i, '\\x1b[3' + (n % 7 + 1) + 'm' + n + '\\x1b[0m compiling src/part-' + i + '.ts, 12 warnings, 0 errors\\r\\n'); else s.say('n' + i, [{ id: 'a', role: 'assistant', at: 1, blocks: [{ type: 'text', text: 'Working on part ' + i + '. ' + 'word '.repeat(n % 60) }] }])
    }, 50)
    const d = []; let last = performance.now(); const end = last + 3000
    await new Promise((r) => { const f = (t) => { const now = performance.now(); d.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else r() }; requestAnimationFrame(f) })
    clearInterval(feed); watch.disconnect(); d.sort((a, b) => a - b); const at = (q) => Math.round(d[Math.floor(d.length * q)] * 10) / 10
    return { frames: d.length, p50: at(.5), p95: at(.95), worst: at(.999), paints: window.paints, changes }`)
  const none = await frames('s.setOn(false)'), thirty = await frames('s.setOn(true)'), away = await frames(`document.getElementById('root').style.transform = 'translateX(-9000px)'`)
  console.log(`thirty screens, ms a frame: ${JSON.stringify({ none, thirty, away })}`)
  ok('view.thirty.1 thirty working screens keep the frame rate the same output has with none of them', thirty.p50 <= none.p50 + 4 && thirty.p95 <= none.p95 + 17, JSON.stringify({ none, thirty }))
  ok('view.thirty.2 thirty nobody can see draw nothing at all, pictures or words', thirty.paints > 100 && thirty.changes > 100 && away.paints === 0 && away.changes === 0, JSON.stringify({ thirty, away }))
  ok('view.errors.1 nothing went wrong in the page', errors.length === 0, errors.slice(0, 3).join(' | '))

  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  app.exit(failed.length === 0 ? 0 : 1)
}).catch((e) => { console.log('FAIL view.crash', e); app.exit(1) })
