// suite: electron
/* M1222. Depths in an agent's own screen: what a person wrote is whole, nothing that must be seen is folded away
   unsaid, and a feed that follows its newest line lets go of it when something above is opened. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { buildStage } = require('./lib/one-screen-stage.cjs')
const say = (x) => JSON.stringify(x)
app.on('window-all-closed', () => {})
setTimeout(() => { console.log('FAIL  chat.watchdog did not finish in 60s'); app.exit(1) }, 60_000).unref()

const use = (id, name, input) => ({ type: 'tool_use', id, name, input })
const got = (toolUseId, content, isError = false) => ({ type: 'tool_result', toolUseId, content, isError })
const LONG = `Please add an export button.\n\n${'I need it for the printer, and it has to keep the names whole. '.repeat(20)}\n\nThank you.`
const PRINTED = [...Array.from({ length: 40 }, (_, i) => ` ✓ case ${i} handles an error`), 'AssertionError: expected 2 to be 1', ' Tests  1 failed | 40 passed (41)'].join('\n')
const order = (id, extra) => ({ id, role: 'user', at: 1, blocks: [{ type: 'text', text: 'Build this.\n\nAn export button.\n\nHandover r1/1.' }], ...extra })
const TURNS = [
  order('o1'), order('o2', { delivery: 'not-delivered', deliveryNote: 'It had stopped' }),
  { id: 'u', role: 'user', at: 1, blocks: [{ type: 'text', text: LONG }] },
  { id: 'a', role: 'assistant', at: 1, blocks: [{ type: 'text', text: 'I read it.\n\nThe names are cut at the first comma. I will quote them.\n\n' + 'More about it. '.repeat(60) },
    use('two', 'MultiEdit', { file_path: '/w/app/src/csv.ts', edits: [{ old_string: 'a\nb', new_string: 'a\nB' }, { old_string: 'x\ny', new_string: 'x\nY' }] }),
    use('bad', 'Edit', { file_path: '/w/app/src/no.ts', old_string: 'q', new_string: 'r' }), use('wide', 'Bash', { command: 'cat one.json' }), use('far', 'Edit', { file_path: '/w/app/src/far.ts', old_string: 'z'.repeat(5000) + 'OLD'.repeat(4000), new_string: 'z'.repeat(5000) + 'NEW' }), use('many', 'Bash', { command: 'cat rows' }), use('cut', 'Edit', { file_path: '/w/app/src/cut.ts', old_string: 'q', new_string: 'r' }), use('run', 'Bash', { command: 'npm test' }), use('item_1', 'Bash', { command: 'ls' }), use('item_1', 'Bash', { command: 'pwd' })] },
  { id: 'r', role: 'user', at: 1, blocks: [got('two', 'ok'), got('wide', `{"all":"${'x'.repeat(3000)}THE END"}`), got('far', 'ok'), got('many', Array.from({ length: 40 }, (_, i) => `${i} ${'word '.repeat(180)}`).join('\n')), got('bad', 'The text to replace was not found', true), got('run', PRINTED, true)] },
  { id: 'b', role: 'assistant', at: 1, blocks: [{ type: 'text', text: `${'It took a while to find. '.repeat(30)}\n\n${'Then I tried it. '.repeat(30)}\n\n{"verdict":"broken","findings":["Two clicks write two files"]}` }] }
]

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1440, height: 900, webPreferences: { backgroundThrottling: false } })
  const errors = []
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message) })
  await win.loadFile(buildStage())
  win.showInactive()
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const s = window.stage, $ = (q) => document.querySelector(q), all = (q) => [...document.querySelectorAll(q)], sleep = (ms) => new Promise((r) => setTimeout(r, ms)); /* Until it has come to rest: it moves by drawn frames, and a busy machine draws few. */ const rest = async () => { await sleep(120); for (let i = 0; i < 90 && $('.zd[data-moving]') !== null; i += 1) await sleep(50); await sleep(60) }; const mark = async (id, d) => { $('[data-depth-of="c1 ' + id + '"] [data-mark="' + d + '"]').click(); await rest() }; ${code} })()`)
  await run(`s.add('c1', true, 'Otto'); s.say('c1', ${JSON.stringify(TURNS)}); s.refresh(); await sleep(300)`)
  ok('chat.tile.1 a small screen has no marks and nothing to open', await run(`return $('.zv-work') !== null && $('.zv-work [data-depth]') === null`))
  await run(`s.go({ level: 'screen', roomId: 'r', panelId: 'c1' }); await sleep(500)`)

  const you = await run(`const y = $('.zv-feed .zv-you'); return { whole: y.textContent.includes('Thank you.') && y.textContent.length > 1000, in: y.closest('[data-depth]') !== null || y.querySelector('[data-depth]') !== null }`)
  ok('chat.you.1 what a person wrote is there whole, with nothing that folds it', you.whole && !you.in, say(you))
  const start = await run(`return Object.fromEntries(all('.zv-feed [data-depth]').map((c) => [c.dataset.depthOf.replace(/^c1 /, ''), c.dataset.depth]))`)
  ok('chat.start.1 an answer starts whole, what it did starts short', Object.keys(start).length === 13 && Object.values(start).filter((d) => d === 'line').length === 4 && start.two === 'short' && start.run === 'short' && Object.values(start).filter((d) => d === 'full').length === 2 && start.item_1 === 'line', say(start))
  const orders = await run(`return all('.zv-order').map((c) => ({ text: c.innerText, wide: Math.round(c.querySelector('.zd__line > div').getBoundingClientRect().width), tall: Math.round(c.getBoundingClientRect().height) }))`)
  ok('chat.order.1 an order from the room can be read in its one line, and so can that it did not arrive', orders.length === 2 && orders.every((o) => o.text.includes('The room gave it this to build') && o.wide > 150 && o.tall < 90) && orders[1].text.includes('It had stopped'), say(orders))
  ok('chat.twice.1 two steps an agent gave one number are two things', 'item_1' in start && 'item_1~1' in start, say(start))
  const two = await run(`return $('[data-depth-of="c1 two"]').innerText`)
  ok('chat.change.1 two edits of one call are told apart, and each shows what it replaced', ['csv.ts', '+2', '−2', 'Further on'].every((w) => two.includes(w)) && /-\s*b/.test(two) && /\+\s*Y/.test(two), say(two))
  await run(`await mark('bad', 'line')`)
  const bad = await run(`const c = $('[data-depth-of="c1 bad"]'); return { text: c.innerText, state: c.dataset.state }`)
  ok('chat.change.2 a change that was not made says why, in its one line', bad.text.includes('was not found') && !bad.text.includes('+1') && bad.state === 'error', say(bad))
  const wide = await run(`const r = $('[data-depth-of="c1 wide"]'), rows = r.querySelector('.zd-rows'), c = r.querySelector('.zd-rows code'); const short = { rest: c.textContent.slice(-20), goesOn: c.getBoundingClientRect().height > 40, still: rows.scrollWidth <= rows.clientWidth }; await mark('wide', 'full'); const l = r.querySelector('.zd-lines'), o = l.querySelector('.zd-out'); l.scrollLeft = 1e6; await sleep(80); const t = document.createRange(); t.selectNodeContents(o); return { ...short, end: Math.round(t.getBoundingClientRect().right), edge: Math.round(l.getBoundingClientRect().right), whole: o.textContent.endsWith('THE END"}') }`)
  ok('chat.wide.1 a very long line goes on under itself, says how much more of it there is, and its end can be reached in the full form', wide.rest.endsWith('more letters') && wide.goesOn && wide.still && wide.whole && wide.end <= wide.edge + 1, say(wide))
  // A hand on a trackpad is never quite straight.
  await run(`$('[data-depth-of="c1 wide"] [data-mark="short"]').click(); await rest(); const r = $('[data-depth-of="c1 wide"]'), f = $('.zv-feed'); f.scrollTop += r.getBoundingClientRect().top - 300; await sleep(100)`)
  const over = await run(`const b = $('[data-depth-of="c1 wide"] .zd-rows').getBoundingClientRect(); return { x: Math.round(b.left + 100), y: Math.round(b.top + 20), was: $('.zv-feed').scrollTop }`)
  for (let i = 0; i < 5; i += 1) { win.webContents.sendInputEvent({ type: 'mouseWheel', x: over.x, y: over.y, deltaX: 3, deltaY: 30, canScroll: true }); await new Promise((r) => setTimeout(r, 40)) }
  const went = await run(`await sleep(200); return $('.zv-feed').scrollTop`)
  ok('chat.wide.2 a push that is not quite straight, over a long line, moves the list', Math.abs(went - over.was) > 60, say([over.was, went]))
  await run(`await mark('far', 'short')`)
  const far = await run(`return [...document.querySelectorAll('[data-depth-of="c1 far"] code')].map((c) => c.textContent).join('|')`)
  ok('chat.wide.3 a change far into a very long line is in what is shown of it', far.includes('OLD') && far.includes('NEW') && far.includes('more letters'), far.slice(-300))
  const tall = await run(`const h = () => $('[data-depth-of="c1 many"]').getBoundingClientRect().height; await mark('many', 'short'); const a = h(); await mark('many', 'full'); const b = h(); await mark('many', 'line'); return [a, b]`)
  ok('chat.wide.4 the short form of many long lines is shorter than all of it', tall[0] < tall[1], say(tall))
  const cut = await run(`return $('[data-depth-of="c1 cut"] .zd-change').innerText`)
  ok('chat.change.3 a change nobody heard back about does not read as made', cut.includes('No result'), say(cut))
  await run(`await mark('run', 'line')`)
  const ran = await run(`return $('[data-depth-of="c1 run"]').innerText`)
  ok('chat.run.1 a command that failed says what failed in its one line, not a test that passed', ran.includes('npm test') && ran.includes('Failed') && ran.includes('1 failed | 40 passed') && !ran.includes('✓'), say(ran))
  const verdict = await run(`const c = all('.zv-feed .zv-said[data-depth]').pop(); c.querySelector('[data-mark="line"]').click(); await rest(); return { depth: c.dataset.depth, text: c.innerText }`)
  ok('chat.said.1 a report\'s verdict is said at one line too', verdict.depth === 'line' && verdict.text.includes('It says it broke it') && !verdict.text.includes('{'), say(verdict))

  // The feed follows the newest line; opening something above it must not be taken for being at the end.
  await run(`all('.zv-feed .zv-said[data-depth]').pop().querySelector('[data-mark="full"]').click(); await rest(); const f = $('.zv-feed'); f.scrollTop = 1e9; await sleep(150)`)
  const place = await run(`const f = $('.zv-feed'), c = $('[data-depth-of="c1 run"]'); f.scrollTop += c.getBoundingClientRect().top - 260; await sleep(150); const top = c.getBoundingClientRect().top; await mark('run', 'full'); const opened = c.getBoundingClientRect().top; s.say('c1', [...${JSON.stringify(TURNS)}, { id: 'z', role: 'assistant', at: 2, blocks: [{ type: 'text', text: 'One more line.' }] }]); s.refresh(); await sleep(400); return { top, opened, after: $('[data-depth-of="c1 run"]')?.getBoundingClientRect().top ?? null }`)
  ok('chat.place.1 opened in the feed it stays where it is, and stays there when the next line comes', Math.abs(place.top - place.opened) < 1.5 && place.after !== null && Math.abs(place.after - place.top) < 1.5, say(place))
  ok('chat.quiet.1 the page said nothing in its console', errors.length === 0, errors.slice(0, 3).join(' | '))
  // Asked for, and nobody has said yes. One program says which call it means, the other only what it would do.
  const ASKS = [{ id: 'q', role: 'assistant', at: 1, blocks: [use('g1', 'Bash', { command: 'git log' }), use('g2', 'Edit', { file_path: '/w/app/src/csv.ts', old_string: 'a', new_string: 'b' }), use('g3', 'Bash', { command: 'git log' }), use('g4', 'Read', { file_path: '/w/app/a.md' })] }]
  const asking = (pending) => run(`s.say('c1', ${JSON.stringify(ASKS)}, 'streaming', ${JSON.stringify(pending)}); s.refresh(); await sleep(500); return Object.fromEntries(['g1', 'g2', 'g3'].map((i) => [i, $('[data-depth-of="c1 ' + i + '"]').innerText.replace(/\\s+/g, ' ')]))`)
  const named = await asking([{ requestId: 'r1', toolName: 'Edit', input: {}, toolUseId: 'g2' }])
  ok('chat.asks.1 a change that waits for a yes says so, and the others do not', named.g2.includes('Waits for you') && !named.g1.includes('Waits') && named.g1.includes('No result'), say(named))
  const like = await asking([{ requestId: 'r2', toolName: 'Bash', input: { command: 'git log' } }])
  ok('chat.asks.2 one that is only described is the last open call like it, and has not run', like.g3.includes('Waits for you') && like.g3.includes('It has not run') && !like.g1.includes('Waits') && !like.g2.includes('Waits'), say(like))
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  app.exit(failed === 0 ? 0 : 1)
}).catch((e) => { console.log('FAIL  chat.crash ' + (e?.stack ?? e)); app.exit(1) })
