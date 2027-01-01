// suite: electron
/* M1278. What the floor says waits for you and what the lead's line above the prompt bar says are the same things.
   In a live run the bar said a task waited for an answer while the floor said "Nothing needs you." Both are right by
   themselves there, so only reading them together shows it. Both are the real hooks, mounted once and told of each
   change only by the stores: one that is made again for the question would always be right. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { buildFloorPage } = require('./lib/one-floor-page.cjs')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)
const watchdog = setTimeout(() => { console.log('FAIL  one.waits.watchdog did not finish in 60s'); app.exit(1) }, 60000)

const X = { base: 'b'.repeat(40), content: '1'.repeat(32) }
const run = { key: 'k', panelId: 'b', command: 'npm test', exitCode: 0, startedAt: 130, at: 140, tested: X, change: X, outputId: 'o' }
const give = (p, at) => ({ kind: 'assigned', agent: `p:${p}`, panelId: p, at, by: 'lead' })
const building = [give('a', 100)]
const built = [...building, { kind: 'built', agent: 'p:a', panelId: 'a', at: 110, change: X }]
const read = [...built, give('b', 120), { kind: 'held', agent: 'p:b', panelId: 'b', at: 150, change: X, checks: [run], required: ['npm test'] }, give('c', 160), { kind: 'read', agent: 'p:c', panelId: 'c', at: 170, change: X, clean: true, said: 'fine' }]
const stopped = [...built, { kind: 'blocked', at: 120, why: 'The merge clashed' }]
const made = (n) => ({ ...X, content: String(n).repeat(32) })
const broke = (at, n) => [give('b', at), { kind: 'found', agent: 'p:b', panelId: 'b', at: at + 5, change: made(n), findings: ['an empty cart crashes'], check: { ...run, tested: made(n), change: made(n), exitCode: 1, startedAt: at + 1, at: at + 2 } }]
const fixed = (at, n) => [give('a', at), { kind: 'fixed', agent: 'p:a', panelId: 'a', at: at + 1, change: made(n) }]
const ask = (requestId, toolName = 'Bash', input = { command: 'git push' }) => ({ requestId, toolName, input })
const question = (id) => ask(id, 'AskUserQuestion', { questions: [] })

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 900, height: 600, show: false, webPreferences: { backgroundThrottling: false } })
  const errors = []
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message) })
  // The lead's desk reads two settings when it is first asked for. Nothing else here reaches the bridge.
  const page = buildFloorPage('one-floor-waits-page')
  await win.loadFile(page)
  const js = (code) => win.webContents.executeJavaScript(`(async () => { ${code} })()`, true)
  await js(`window.canvas = { settings: { list: async () => [], onChanged: () => () => {} } }; 0`)
  const count = (r) => r.bar.reduce((n, w) => n + w.n, 0)
  /** One thing, or one agent, is said in its own words; more are a number, and it is the floor's. */
  const lineSays = (r, n) => (r.bar.length > 1 ? r.line === `${n} things wait for you.` : (r.line === undefined) === (n === 0))
  const words = (n) => (n === 0 ? 'Nothing needs you.' : `${n} ${n === 1 ? 'thing needs' : 'things need'} you.`)
  /** Started quiet, then changed, so what is read are two that heard of it. */
  const same = async (id, kind, n, { events = { w1: building }, over = {}, then = '', also = () => true }) => {
    await js(`page.noteRoom('w1', null); page.start(${say(events)}, ${say(over)}); 0`)
    await sleep(350)
    const before = await js('return page.read()')
    if (then !== '') { await js(`${then}; 0`); await sleep(350) }
    const now = await js('return page.read()')
    ok(`one.waits.${id} ${kind}: the floor counts what the lead's line says`, count(now) === n && now.floor === words(n) && lineSays(now, n) && (then === '' || say(before) !== say(now)) && also(now), say({ before, now }))
  }
  const chat = (id, pending, status = 'busy') => `page.chat('${id}', ${say({ status, pending })})`

  await same(1, 'nothing at all', 0, {})
  await same(2, 'work that was read, in a room that asks you', 1, { events: { w1: read }, over: { rule: 'ask' }, also: (r) => /waits for your answer/.test(r.bar[0].text) })
  await same(3, 'work that was read, which main leaves to you a moment after the room has it', 1, { events: { w1: read }, over: { rule: 'ask-risky' }, then: `page.noteRoom('w1', { reason: 'Something was not recorded', yours: true })`, also: (r) => /waits for your answer/.test(r.bar[0].text) })
  await same(4, 'work that cannot go on', 1, { events: { w1: stopped }, also: (r) => /cannot go on/.test(r.bar[0].text) })
  await same(5, 'a question', 1, { then: chat('a', [question('q1')]), also: (r) => /asking you a question/.test(r.bar[0].text) })
  await same(6, 'two requests of one agent and a question of another', 3, { over: { rule: 'ask' }, then: `${chat('a', [ask('r1'), ask('r2')])}; ${chat('b', [question('r1')])}` })
  await same(7, 'a question you have just answered, while another agent asks one with the same number', 1, { then: `${chat('a', [question('q1')])}; ${chat('b', [question('q1')])}; page.markAnswered('a', 'q1')`, also: (r) => /^B /.test(r.bar[0].text) })
  await same(8, 'work and a question together', 2, { events: { w1: stopped, w2: [give('b', 100)] }, then: chat('b', [question('q1')]) })
  await same(9, 'work that came back broken too often', 1, { events: { w1: [...built, ...broke(200, 1), ...fixed(210, 2), ...broke(220, 2), ...fixed(230, 3), ...broke(240, 3)] }, also: (r) => /came back broken/.test(r.bar[0].text) })
  await same(10, 'an agent in a terminal that needs you on its screen', 1, { then: `page.screen('t', 'wants-you')`, also: (r) => /needs you on its screen/.test(r.bar[0].text) })
  await js(`page.start(${say({ w1: stopped })}, { reviewed: false }); 0`)
  await sleep(350)
  const strange = await js('return page.read()')
  ok('one.waits.11 a room nobody has looked over waits to be looked over, and what its file says of its work is not counted', strange.floor === '1 room waits to be looked over.' && strange.bar.length === 0, say(strange))
  ok('one.waits.12 and the page said nothing was wrong', errors.length === 0, say(errors))

  clearTimeout(watchdog)
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  app.exit(failed === 0 ? 0 : 1)
}).catch((error) => { console.log(`FAIL  one.waits threw: ${error?.stack ?? error}`); app.exit(1) })
