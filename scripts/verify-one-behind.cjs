// suite: electron
/* M1408. THE ROOMS GO ON WHILE THE CANVAS IS IN FRONT, in the built app: a
   room's work is begun in the window, the person goes to the canvas, and there
   it is built, broken, read and brought to them. Every agent is a stand-in that
   answers by what it was asked (`AGENT`); all else is the app.
   Run with: npm run build && xvfb-run -a node scripts/verify-one-behind.cjs */
'use strict'
const { readFileSync, writeFileSync, chmodSync, rmSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openVoiceApp, press, typed } = require('./lib/voice-app.cjs')
const { sleep, waitUntil } = require('./lib/real-app.cjs')
const say = (x) => JSON.stringify(x)
const watchdog = setTimeout(() => { console.log('FAIL  one-behind.watchdog did not finish in 260s'); process.exit(1) }, 260000)

/* Builds only once the file named in TC_GO is there, so that the person is on the canvas by then. */
const AGENT = (go) => `'use strict'
const { existsSync, writeFileSync } = require('node:fs')
const argv = process.argv.slice(2), at = (k) => { const i = argv.indexOf(k); return i === -1 ? undefined : argv[i + 1] }
const id = at('--session-id') ?? at('--resume') ?? 's'
const out = (o) => process.stdout.write(JSON.stringify({ session_id: id, ...o }) + '\\n')
const done = (text) => { out({ type: 'assistant', message: { model: 'stand-in', id: 'm' + Date.now(), type: 'message', role: 'assistant', content: [{ type: 'text', text }], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } }); out({ type: 'result', subtype: 'success', is_error: false, duration_ms: 1, duration_api_ms: 1, num_turns: 1, result: text, total_cost_usd: 0.01, usage: { input_tokens: 1, output_tokens: 1 } }) }
let buf = '', begun = false
process.stdin.setEncoding('utf8')
process.stdin.on('data', (c) => { buf += c; for (let n; (n = buf.indexOf('\\n')) >= 0;) { const line = buf.slice(0, n); buf = buf.slice(n + 1); let m; try { m = JSON.parse(line) } catch { continue } if (m.type === 'user') turn(typeof m.message.content === 'string' ? m.message.content : m.message.content.map((b) => b.text ?? '').join('\\n')) } })
process.stdin.on('end', () => process.exit(0))
function turn(text) {
  if (!begun) { begun = true; out({ type: 'system', subtype: 'init', cwd: process.cwd(), tools: ['Bash'], mcp_servers: [], model: 'stand-in', permissionMode: 'default', slash_commands: [], apiKeySource: 'none' }) }
  if (/Another agent built this\\./.test(text)) return setTimeout(() => done('I tried a comma and a quote.\\n' + JSON.stringify({ verdict: 'held', findings: [] })), 300)
  if (/Read this change cold\\./.test(text)) return setTimeout(() => done('It does what was asked.\\n' + JSON.stringify({ verdict: 'clean', findings: [] })), 300)
  const build = () => { if (!existsSync(${say(go)})) return setTimeout(build, 200); writeFileSync('made-' + id.slice(0, 8) + '.js', 'module.exports = 1\\n'); done('I built it.') }
  build()
}
`

async function run(v) {
  const until = (fn, ms = 20000) => waitUntil(async () => (await fn()) || false, ms, 150)
  const go = join(v.home, 'go'), claude = join(v.home, 'bin', 'claude'), was = readFileSync(claude, 'utf8')
  writeFileSync(join(v.home, 'agent.cjs'), AGENT(go))
  writeFileSync(claude, was.replace('*) exit 1 ;;', `*stream-json*) ELECTRON_RUN_AS_NODE=1 exec ${say(process.execPath)} ${say(join(v.home, 'agent.cjs'))} "$@" ;;\n*) exit 1 ;;`)); chmodSync(claude, 0o755)
  const room = () => v.stored()[0], events = () => (room()?.handovers ?? []).flatMap((h) => h.events.map((e) => e.kind))
  const panels = () => JSON.parse(readFileSync(join(v.userData, 'layout.json'), 'utf8')).workspaces.flatMap((w) => w.panels)
  const chats = () => panels().filter((p) => p.kind === 'chat').map((p) => p.id)
  const said = () => v.js(`[...document.querySelectorAll('[data-sonner-toast]')].map((t) => t.innerText).join('\\n')`)
  const chosen = () => v.js(`JSON.stringify({ panels: [...document.querySelectorAll('.panel--selected')].map((p) => p.dataset.panelId ?? p.closest('[data-panel-id]')?.dataset.panelId), keys: document.activeElement?.className ?? '', view: document.querySelector('.panel--selected')?.getBoundingClientRect().x })`)

  // ── Work is begun in the rooms ──
  await v.folder()
  await v.tray()
  const p = await v.panel()
  await until(() => p.js(`document.querySelector('.quick').innerText.includes('Works in recipes')`))
  await p.js(typed('Let members export their recipes')); await sleep(200); await p.js(press('Start'))
  await until(() => p.js(`document.querySelector('.quick').innerText.includes('The plan is ready to read')`))
  const slow = join(v.repo, '.git', 'hooks', 'post-checkout')
  writeFileSync(slow, '#!/bin/sh\nsleep 5\n'); chmodSync(slow, 0o755)
  await p.js(press('Read it')); await sleep(300); await p.js(press('Start it'))
  // The moment it starts, to the canvas. Its folder takes five seconds to make (`slow`), as one with an install does.
  await until(() => events().includes('assigned'))
  await v.js(`document.querySelector('.one__leave').click()`)
  const left = await until(async () => (await v.js(`document.querySelector('.one') === null`)) && (await said()).includes('Work in your rooms goes on'))
  ok('one-behind.go.1 on the way out it says that they go on', left === true, await said())

  // ── To another workspace while the agent is being opened, and back ──
  const home = await v.js(`window.canvas.workspace.list().then((l) => l.find((w) => w.active).id)`)
  const early = chats().length
  await v.js(`window.__m7aWorkspace().createAndSwitch('Other')`); await sleep(8000)
  const there0 = { early, chats: chats(), dom: await v.js(`document.querySelectorAll('[data-panel-id]').length`), sessions: await v.js(`window.canvas.agentSession.list().then((l) => l.length)`) }
  ok('one-behind.other.1 an agent that was being opened does not turn up in the workspace you went to', say(there0) === say({ early: 0, chats: [], dom: 0, sessions: 0 }), say(there0))
  rmSync(slow)
  await v.js(`window.__m7aWorkspace().switchTo(${say(home)})`)
  const begun = await until(() => chats().length === 1)
  const lanes = await v.js(`window.canvas.worktree.list().then((l) => l.length)`)
  ok('one-behind.other.2 back there, the room starts it once, in the folder it had begun', begun === true && lanes === 1 && !events().includes('blocked'), say({ events: events(), chats: chats(), lanes, said: await said() }))

  // ── And goes on from the canvas ──
  const edit = JSON.parse(await v.js(`(() => { const b = window.__m408HistoryDepth(); window.__m13Open(${say(join(v.repo, 'package.json'))}); return JSON.stringify({ b }) })()`))
  const mine = await until(() => panels().find((x) => x.kind === 'file' && !chats().includes(x.id))?.id)
  await v.js(`new Promise((r) => setTimeout(r, 300))`)
  const before = { chosen: await chosen(), depth: await v.js('window.__m408HistoryDepth()'), chats: chats() }
  writeFileSync(go, '')
  const finished = await until(() => events().includes('read'), 90000)
  ok('one-behind.go.2 with the canvas in front the work is built, broken and read, each by an agent the room opens', finished === true && chats().length >= 3, say({ events: events(), chats: chats(), said: await said() }))
  ok('one-behind.go.3 and nothing of the window is drawn for it', await v.js(`document.querySelector('.one') === null && document.body.dataset.oneZoom === undefined`))
  ok('one-behind.hands.1 none of them takes what you have chosen, the keyboard or the view', mine !== false && say(JSON.parse(before.chosen).panels) === say([mine]) && (await chosen()) === before.chosen, say({ mine, before, now: await chosen() }))
  ok('one-behind.hands.2 and none is an edit of yours', (await v.js('window.__m408HistoryDepth()')) === before.depth && before.depth === edit.b + 1, say({ edit, before, now: await v.js('window.__m408HistoryDepth()') }))
  const there = chats()
  await v.js('window.__m407Undo()')
  const undone = await until(() => !panels().some((x) => x.id === mine), 8000)
  ok('one-behind.hands.3 so the next undo takes back your own last step, and every agent is still there', undone === true && there.every((id) => chats().includes(id)), say({ there, now: chats(), undone }))
  const told = await until(async () => (await said()).includes('yours to decide'), 30000)
  ok('one-behind.say.1 what is ready for you is said on the canvas, with the way to it', told === true && (await said()).includes('View, then Your Rooms'), say({ said: await said(), events: events() }))

  // ── Closing the window hides it, as from the rooms ──
  await v.inApp('(w) => { setTimeout(() => w.close(), 0) }')
  const hid = await until(async () => (await v.windows()).app?.visible === false, 8000)
  ok('one-behind.close.1 with a room at work, closing the window hides it', hid === true, say(await v.windows().catch(String)))
  // The panel says "I am up here", so its item has to be there and open it.
  await p.js('window.quick.close()'); await sleep(600); await v.tray()
  const up = await until(async () => (await v.windows()).panel?.visible === true && await p.js(`window.quick.hello().then((s) => s.app === 'here' && s.view.waits.length === 1)`), 15000)
  ok('one-behind.close.3 closed from the canvas, the menu bar item opens the panel on the same rooms', up === true, say({ w: await v.windows(), q: await p.js('window.quick.hello()') }))
  await p.js('window.quick.close()')
  await v.main.js(`require('electron').app.emit('activate')`)
  ok('one-behind.close.2 and the Dock brings it back, still on the canvas', await until(async () => (await v.windows()).app?.visible === true, 8000) === true && await v.js(`document.querySelector('.one') === null`))

  await sleep(600); await v.tray(); await sleep(800)
  ok('one-behind.close.4 and with its window open again the item is the canvas\'s own', (await v.windows()).panel?.visible !== true)

  // ── And back, by what the panel would press ──
  await v.inApp('(w) => { setTimeout(() => w.close(), 0) }'); await until(async () => (await v.windows()).app?.visible === false)
  const went = await p.js(`window.quick.ask({ kind: 'go', place: { level: 'room', roomId: ${say(room().id)} } })`)
  ok('one-behind.back.3 what is pressed in the panel opens the rooms at that place', went.ok === true && await until(() => v.js(`document.querySelector('.one')?.dataset.level === 'room'`)) === true && await until(async () => (await v.windows()).app?.visible === true) === true, say({ went, at: await v.js(`document.querySelector('.one')?.dataset.level`) }))
  await v.js(`window.canvas.settings.set('labs.oneZoom', false).then(() => true)`); await until(() => v.js(`document.querySelector('.one') === null`))
  await v.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
  ok('one-behind.back.1 back in the rooms, the work is where the canvas left it', await until(() => v.js(`document.querySelector('.one')?.innerText.includes('yours to decide') ?? false`)) === true, await v.js(`document.querySelector('.one')?.innerText.slice(0, 400)`))
  const at = execFileSync('git', ['log', '--format=%s', 'main'], { cwd: v.repo, encoding: 'utf8' }).trim()
  ok('one-behind.back.2 and nothing was merged that nobody accepted', at === 'first', at)

  {
  // ── M1409. What is left of a workflow is not run in a workspace it was not started in, unless it goes there itself ──
  await v.js(`window.canvas.settings.set('labs.oneZoom', false).then(() => true)`); await sleep(1500)
  const other = await v.js(`window.canvas.workspace.list().then((l) => l.find((w) => !w.active).id)`)
  const notes = () => JSON.parse(readFileSync(join(v.userData, 'layout.json'), 'utf8')).workspaces.map((w) => w.panels.filter((x) => x.kind === 'note').length)
  const step = (key, line) => ({ key, kind: 'action', line, cwd: v.repo, dx: 0, dy: 0 })
  const flow = (...nodes) => v.js(`Promise.resolve(window.__m1409Workflow(${say({ id: 't-x', name: 'x', nodes, edges: [] })})).then((r) => r.kind)`)
  const before = notes()
  let answer; const waits = require('node:http').createServer((_, res) => { answer = () => res.end('ok') }); await new Promise((go) => waits.listen(0, '127.0.0.1', go))
  const left2 = flow(step('no', 'workspace nowhere'), { key: 'w', kind: 'http', url: `http://127.0.0.1:${waits.address().port}/`, cwd: v.repo, dx: 0, dy: 0 }, step('n', 'note-add sticky'))
  await until(() => answer !== undefined); await v.js(`window.__m7aWorkspace().switchTo(${say(other)})`); await sleep(1000); answer(); await left2; waits.close(); await sleep(1500)
  ok('one-behind.flow.1 a workflow left for another workspace stops, and says so', say(notes()) === say(before) && (await said()).includes('the rest of the workflow was not run'), say({ before, now: notes(), said: await said() }))
  await v.js(`window.__m7aWorkspace().switchTo(${say(home)})`); await sleep(1500)
  const had = chats().length
  await flow({ key: 'c', kind: 'chat', cwd: v.repo, dx: 0, dy: 0 }, step('go', `workspace ${other}`), step('n', 'note-add sticky'))
  const went2 = await until(() => notes()[1] === before[1] + 1, 8000)
  ok('one-behind.flow.2 and one that goes there by a step of its own goes on there', went2 === true && notes()[0] === before[0] && chats().length === had + 1, say({ had, chats: chats(), before, now: notes(), said: await said() }))
  await v.js(`window.__m7aWorkspace().switchTo(${say(home)})`); await sleep(1500)
  // What main was asked, in order: how many notes each save held, and the switch.
  await v.main.js(`(() => { const h = require('electron').ipcMain._invokeHandlers; globalThis.__asked = []; for (const k of ['layout:save', 'workspace:activate']) { const was = h.get(k); h.set(k, (e, ...a) => { const s = k === 'layout:save' ? a[0] : null; globalThis.__asked.push(s === null ? 'switch' : s.panels.filter((p) => p.kind === 'note').length); return was(e, ...a) }) } })()`)
  await flow(step('n', 'note-add sticky'), step('go', `workspace ${other}`)); await sleep(1500)
  ok('one-behind.flow.3 what was added just before a switch is saved where it was added', notes()[0] === before[0] + 1, say({ before, now: notes() }))
  const asked = await v.main.js('globalThis.__asked'), at = asked.indexOf('switch')
  ok('one-behind.flow.4 and its own save goes to main before the switch does', at > 0 && asked[at - 1] === before[0] + 1, say(asked))
  await v.js(`window.__m7aWorkspace().switchTo(${say(home)})`); await sleep(1500)
  }

  // ── M1409. A new chat never takes a conversation that main still holds, or one a folder is kept for ──
  const repo = say(v.repo)
  await v.js(`window.canvas.settings.set('labs.oneZoom', false).then(() => true)`)
  const loadedThenNew = async () => {
    await v.app.page.send('Page.reload'); await sleep(1000)
    await until(() => v.js(`typeof window.__m73Chat === 'function'`)); await sleep(1500)
    return JSON.parse(await v.js(`window.__m73Chat(${repo}).then((r) => JSON.stringify(r))`)).id
  }
  const held = await v.js(`window.canvas.agentSession.create({ id: 'c40', cwd: ${repo}, sessionId: crypto.randomUUID() }).then((r) => r.kind)`)
  const afterHeld = await loadedThenNew()
  ok('one-behind.ids.1 a conversation that lost its panel keeps its name', held !== 'refused' && afterHeld === 'c41', say({ held, afterHeld }))
  const kept = await v.js(`window.canvas.teammate.list().then((all) => window.canvas.board.lane({ itemId: 'gone', chatPanelId: 'c60', teammateId: all[0].id, root: ${repo} })).then((r) => r.reason ?? r.kind)`)
  const afterKept = await loadedThenNew()
  ok('one-behind.ids.2 and so does a folder that outlived its task', kept === 'lane' && afterKept === 'c61', say({ kept, afterKept }))
}

void (async () => {
  let v
  try { v = await openVoiceApp(); await run(v) } catch (e) { ok('one-behind.run the check itself ran', false, e.stack) }
  clearTimeout(watchdog)
  if (v) await v.end().catch(() => undefined)
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length}/${results.length} checks passed`)
  process.exit(bad.length === 0 ? 0 : 1)
})()
