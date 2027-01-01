// suite: electron
/* M1261. Answers and decisions in the menu bar panel. First in the built app:
   a question gets the lead's answer and starts nothing, finished work is read in
   the panel, sent back with a sentence, and accepted, over a real repository and
   through main's own door. Then the panel's page by itself, with what the app
   cannot be made to do here: an agent's request, a refusal, a slow answer.
   Run with: npm run build, then this file under Electron. */
'use strict'
const { app: self, BrowserWindow } = require('electron')
const { execFileSync } = require('node:child_process')
const { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openVoiceApp, press, typed } = require('./lib/voice-app.cjs')
const { openPanels, sleep, waitUntil, ROOT } = require('./lib/real-app.cjs')
const say = (x) => JSON.stringify(x), SHOTS = process.env.TC_ONE_SHOTS
const watchdog = setTimeout(() => { console.log('FAIL  one-voice.answers.watchdog did not finish in 200s'); process.exit(1) }, 200000)
self.dock?.hide()
self.on('window-all-closed', () => {})
let done = false
process.on('exit', () => { if (!done) { console.log('FAIL  one-voice.answers.ended it ended before its checks did'); process.exitCode = 1 } })
const until = (fn, ms = 10000) => waitUntil(async () => (await fn().catch(() => false)) || false, ms, 80)
const keep = (name, data) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, `${name}.png`), data) }

async function inTheApp(v) {
  const shown = async (which) => (await v.windows())[which]?.visible === true
  const words = (p) => p.js(`document.querySelector('.quick').innerText`)
  const has = (p, text, ms) => until(async () => (await words(p)).includes(text), ms)
  const shot = async (p, name) => { if (SHOTS) keep(name, Buffer.from((await p.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')) }
  const git = (at, ...a) => execFileSync('git', ['-C', at, '-c', 'user.name=Voice', '-c', 'user.email=voice@example.invalid', ...a], { encoding: 'utf8' }).trim()

  await v.tray()
  const p = await v.panel()
  await has(p, 'The app will ask which repository')
  // ── A question, with no repository known yet: it needs none ──
  await p.js(typed('What is waiting for me?')); await sleep(150)
  ok('one-voice.told.1 a question says so on the button', await p.js(`[...document.querySelectorAll('.quick button')].some((b) => b.textContent === 'Ask')`), await words(p))
  await p.js(press('Ask'))
  ok('one-voice.told.2 it is answered in the panel, starts nothing and leaves the app where it was', await until(() => p.js(`document.querySelector('.quick__answer')?.innerText.length > 10`), 15000) && await shown('panel') && v.stored().length === 0 && await p.js(`document.querySelector('.quick textarea').value === ''`), await words(p))

  const asWork = await p.js(`window.quick.ask({ kind: 'say', text: 'Let members export their recipes', question: true })`)
  ok('one-voice.told.6 work that was sent with Ask starts nothing, and says what to press', asWork.ok === false && asWork.work === true && /Press Continue/.test(asWork.reason) && v.stored().length === 0 && await shown('panel'), say(asWork))
  // ── The app's page loads again with an answer on its way, which then never comes ──
  await v.inApp(`(w) => { let left = 2; const c = w.webContents, send = c.send.bind(c); c.send = (ch, ...a) => { if (ch === 'quick:ask' && JSON.stringify(a).includes('"say"')) { left -= 1; if (left === 0) c.send = send; return } send(ch, ...a) } }`)
  const began = Date.now(), lost = p.js(`Promise.all([window.quick.ask({ kind: 'say', text: 'What is going on?', question: true }), window.quick.ask({ kind: 'say', text: 'What is going on?' })])`)
  await sleep(300); await v.app.page.send('Page.reload')
  const gone = await Promise.race([lost, sleep(20000)])
  ok('one-voice.gone.1 an app that loads again is not waited for, and what may have gone through is looked at before it is tried again', gone?.[0].ok === false && /Try again/.test(gone[0].reason) && /may have gone through/.test(gone[1].reason) && Date.now() - began < 15000, say([gone, Date.now() - began]))
  await sleep(1500)

  await v.folder()
  await v.tray(); if (!await shown('panel')) { await sleep(500); await v.tray() }
  await has(p, 'Works in recipes')
  await p.js(typed('Let members export their recipes')); await sleep(150); await p.js(press('Start'))
  if (!await has(p, 'The plan is ready to read', 15000)) throw new Error(await words(p))
  await p.js(press('Read it')); await sleep(300); await p.js(press('Start it'))
  await until(async () => v.stored()[0].plan.length === 2, 15000)

  // ── The first task gets done, as its agents would have: in its own copy, recorded in the room, with a check that ran on it ──
  const lane = (await until(async () => (await v.js(`window.canvas.worktree.list()`))[0], 15000))?.path
  await v.app.control({ verb: 'open' })
  const card = await until(async () => { const items = v.stored()[0]?.items ?? []; return items.find((x) => x.worktreeId !== undefined) })
  const terminal = await until(async () => JSON.parse(readFileSync(join(v.userData, 'layout.json'), 'utf8')).workspaces[0].panels.find((x) => x.kind === 'terminal')?.id)
  const base = git(v.repo, 'rev-parse', 'HEAD')
  /* Everybody had it: built, tried to break, read. `ran`: the check is on record for exactly this. */
  async function finished(text, ran) {
    writeFileSync(join(lane, 'export.js'), text)
    const change = await v.js(`window.canvas.review.identity({ root: ${say(lane)}, base: ${say(base)} })`), at = Date.now() - 60000
    const run = { panelId: terminal, command: 'npm test', cwd: lane, startedAt: at + 3, endedAt: at + 4, exitCode: 0, tested: change }
    if (ran) appendFileSync(join(v.userData, 'runs.jsonl'), `${say(run)}\n`)
    const saved = await v.js(`(async () => {
      const w = (await window.canvas.workspace.list()).find((x) => x.active).id, [room] = await window.canvas.room.list(w), [a, b, c] = room.team.map((t) => t.agentId), change = ${say(change)}, at = ${at}
      const tried = { key: 'k', panelId: ${say(terminal)}, command: 'npm test', exitCode: 0, startedAt: at + 3, at: at + 4, tested: change, change }
      const events = [{ kind: 'assigned', at, by: 'lead', agent: a }, { kind: 'built', at: at + 1, change, said: 'One row for each recipe, with quotes where a comma needs them', agent: a }, { kind: 'assigned', at: at + 2, by: 'lead', agent: b },
        { kind: 'held', at: at + 5, change, checks: [tried], required: ['npm test'], said: 'A comma, a quote and an empty recipe all came back the same', agent: b },
        { kind: 'assigned', at: at + 6, by: 'lead', agent: c }, { kind: 'read', at: at + 7, change, clean: true, said: 'It reads well', agent: c }]
      return window.canvas.room.save(w, { rooms: [{ ...room, handovers: [{ itemId: ${say(card.id)}, events }] }] })
    })()`)
    if (saved.kind !== 'saved') throw new Error(say(saved))
    await v.app.page.send('Page.reload'); await sleep(2500)
    if (!await shown('panel')) await v.tray()
    return change
  }
  const proof = () => p.js(`document.querySelector('.quick__look')?.innerText ?? ''`)
  const buttons = () => p.js(`[...document.querySelectorAll('.quick__look button')].map((b) => b.textContent)`)
  const readIt = async () => { if (!await until(() => p.js(`[...document.querySelectorAll('.quick button')].some((b) => b.textContent === 'Read it')`), 15000)) throw new Error(`nothing to read: ${await words(p)}`); await p.js(press('Read it')); return until(async () => (await proof()) !== '', 25000) }

  // ── The app has no record of that run: it can be sent back from here, and not accepted ──
  await finished('module.exports = () => "title"\n', false)
  await readIt()
  const bare = await proof()
  ok('one-voice.look.1 finished work is read in the panel: what was asked, what changed, who did what, in their words', /What changed/i.test(bare) && bare.includes('export.js') && bare.includes('It reads well') && await shown('panel') && !(await v.windows()).app.focused, bare)
  ok('one-voice.look.2 with something not proven there is no Accept, and it says why', !(await buttons()).includes('Accept') && /only be accepted in the app/.test(bare), say(await buttons()))
  await shot(p, 'panel-look-unproven')
  await p.js(press('Send back')); await sleep(200)
  ok('one-voice.back.1 Send back asks for a sentence, with the keyboard in it, and sends nothing without one', await p.js(`document.activeElement?.id === 'quick-back' && [...document.querySelectorAll('.quick__look button')].find((b) => b.textContent === 'Send it back').disabled`))
  await p.send('Input.insertText', { text: 'Put the date first' }); await sleep(150)
  await p.js(press('Send it back'))
  // The agent it goes back to has left by then, and the room writes that down after it.
  const back = () => v.stored()[0].handovers[0].events.find((e) => e.kind === 'sent-back')
  ok('one-voice.back.2 the sentence is in the room’s record, as yours', await until(async () => back() !== undefined, 15000) && back().by === 'you' && back().words === 'Put the date first' && await has(p, 'Sent back'), say([back(), await words(p)]))

  // ── All of it proven, with the app's window closed, which hides it while work goes on ──
  await finished('module.exports = () => "date,title"\n', true)
  await v.inApp('(w) => { setTimeout(() => w.close(), 0) }'); await sleep(1200)
  if (!await shown('panel')) await v.tray()
  await readIt()
  const whole = await proof()
  const low = await until(() => p.js(`(() => { const b = [...document.querySelectorAll('.quick__look button')].find((x) => x.textContent === 'Accept')?.getBoundingClientRect(); return b !== undefined && b.bottom <= innerHeight })()`), 3000)
  ok('one-voice.accept.1 with everything proven it says what Accept does, naming where it goes', (await buttons()).includes('Accept') && /main/.test(whole) && whole.includes('npm test'), whole)
  ok('one-voice.look.3 the answer is on the screen without scrolling', low === true, say((await v.windows()).panel.box))
  await shot(p, 'panel-look-proven')
  // Somebody saves the file between the look and the press.
  writeFileSync(join(lane, 'export.js'), 'module.exports = () => "something else"\n')
  await p.js(press('Accept'))
  ok('one-voice.accept.2 what moved since it was read is not accepted', await has(p, 'It moved', 30000) && git(v.repo, 'rev-parse', 'HEAD') === base && (await proof()) === '', await words(p))
  writeFileSync(join(lane, 'export.js'), 'module.exports = () => "date,title"\n')
  await readIt()
  await p.js(`(() => { const b = [...document.querySelectorAll('.quick__look button')].find((x) => x.textContent === 'Accept'); b.click(); b.click() })()`)
  ok('one-voice.accept.3 Accept merges it, once, and the app’s window was never there', await until(async () => existsSync(join(v.repo, 'export.js')), 40000) && git(v.repo, 'show', 'HEAD:export.js').includes('date,title') && (await v.windows()).app?.visible === false, say([await v.windows(), git(v.repo, 'log', '--oneline', '-5'), await words(p)]))
  ok('one-voice.accept.4 and the panel says what became of it', await until(async () => !(await words(p)).includes('yours to decide') && /merged/i.test(await words(p)), 15000) && git(v.repo, 'rev-list', '--count', '--first-parent', 'HEAD') === '2', await words(p))
  await shot(p, 'panel-accepted')
}

/* The page by itself, over a bridge of this file's: what it is told and what it asks are both here. */
async function byItself() {
  const preload = join(ROOT, 'out/verify/voice-page-preload.cjs')
  mkdirSync(join(ROOT, 'out/verify'), { recursive: true })
  writeFileSync(preload, `const t = window.t = { asks: [], on: {}, closed: 0, answers: {}, held: [] }
    window.quick = { hello: () => new Promise(() => {}), close: () => { t.closed += 1 }, size: () => {}, onState: (f) => { t.on.state = f; return () => {} }, onShown: (f) => { t.on.shown = f; return () => {} }, onGone: () => () => {}, onHeard: () => () => {}, voice: () => {}, drop: () => {},
      ask: (a) => { t.asks.push(a); return new Promise((r) => { const go = (x) => r(structuredClone(x)); if (t.hold) t.held.push(go); else go(t.answers[a.kind] ?? { ok: true, said: '' }) }) } }`)
  const w = new BrowserWindow({ show: false, width: 560, height: 680, webPreferences: { preload, contextIsolation: false, sandbox: false, offscreen: true } })
  await w.loadFile(join(ROOT, 'out/renderer/one/voice/panel/panel.html'))
  const js = (x) => w.webContents.executeJavaScript(x), words = () => js(`document.querySelector('.quick').innerText`)
  const push = (word) => js(press(word)), at = () => js(`[...document.querySelectorAll('.quick__look button')].map((b) => b.textContent)`), asks = () => js('t.asks')
  const key = async (k) => { w.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }); await sleep(120) }
  const shot = async (name) => { if (SHOTS) { await sleep(400); keep(name, (await w.webContents.capturePage()).toPNG()) } }
  const wait = (o) => ({ id: 'a', room: 'Exports', line: 'Ann asks for permission', place: { level: 'room', roomId: 'r' }, decide: 'ask/p/1', ...o })
  const state = (o = {}) => ({ app: 'here', stayed: false, voice: { model: { state: 'none' }, aloud: false }, view: { theme: 'light', contrast: false, folder: { path: '/w/recipes', name: 'recipes' }, rooms: [{ id: 'r', name: 'Exports', line: 'Ann built it', working: true, waits: true }], waits: [wait(), wait({ id: 'b', line: 'Bo asks for permission', decide: 'ask/q/1' })], ...o } })
  const tell = async (s) => { await js(`t.on.state(${say(s)})`); await sleep(120) }
  const item = { id: 'ask/p/1', kind: 'request', title: 'Ann asks to use Bash', why: 'git push' }
  const request = { short: { item, story: [], checks: [], open: [], request: { tool: 'Bash', action: 'git push --force origin main', rest: '{\n  "timeout": 5\n}', risk: 'high' }, can: ['allow', 'deny'] }, key: 'k1' }
  const answers = (o) => js(`Object.assign(t.answers, ${say(o)})`)
  await until(() => js('t.on.state !== undefined'))
  await tell(state())

  await answers({ look: { ok: true, said: '', look: request }, decide: { ok: true, said: 'Denied.' } })
  await push('Read it'); await until(async () => (await at()).length > 0)
  const read = await words()
  ok('one-voice.request.1 what an agent asks to do is shown whole with its risk, and only what may be answered here is a button', read.includes('git push --force origin main') && read.includes('"timeout": 5') && read.includes('High risk') && say(await at()) === say(['Allow once', 'Deny', 'See all of it in the app']), read)
  ok('one-voice.request.2 one thing is read at a time', !read.includes('Bo asks') && !read.includes('What is going on'), read)
  ok('one-voice.request.3 no answer has the keyboard, so Enter alone allows nothing', await js(`document.activeElement.closest('.quick__look button') === null`))
  await shot('panel-request')
  await js('t.hold = true'); await push('Deny'); await push('Allow once'); await sleep(150)
  const sent = (await asks()).filter((a) => a.kind === 'decide')
  ok('one-voice.request.4 one answer at a time: Deny is on its way, so Allow sends nothing', say(sent) === say([{ kind: 'decide', key: 'k1', act: 'deny' }]) && (await at()).includes('Denying'), say([sent, await at()]))
  await js(`t.on.shown()`); await sleep(100)
  ok('one-voice.request.5 opened again while that goes on, it still says so', (await at()).includes('Denying'), say(await at()))
  await js(`t.hold = false; t.held.splice(0).forEach((g) => g({ ok: true, said: 'Denied.' }))`)
  ok('one-voice.request.6 and then says what became of it', await until(async () => (await words()).includes('Denied.') && (await at()).length === 0), await words())

  const work = { short: { item: { ...item, id: 'work/t', kind: 'work', title: 'Write it' }, standing: 'Proven on this exact change. Yours to accept.', asked: 'One row each', changed: { files: 9, added: 120, removed: 4, list: Array.from({ length: 9 }, (_, i) => ({ path: `src/a/very/long/folder/for/a/file/that/has/a/name/export-${i}.ts`, added: i + 1, removed: 0 })) }, story: Array.from({ length: 6 }, (_, i) => ({ did: `Step ${i}`, said: [`words ${i}`], saw: [] })), checks: [{ command: 'npm test', outcome: 'failed', onThisChange: false }], open: [], landing: 'Merge it into main?', costUsd: 0.4, can: ['accept', 'send-back'] }, key: 'k2' }
  await answers({ look: { ok: true, said: '', look: work }, decide: { ok: false, reason: 'It moved while you were looking.' } })
  await push('Read it'); await until(async () => (await at()).includes('Accept'))
  const all = await words()
  ok('one-voice.look.4 a long one is cut and says how much there is', all.includes('5 more') && all.includes('The last 4 of 6 steps') && !all.includes('Step 1\n') && /failed, on an earlier version/.test(all) && all.includes('$0.40'), all)
  await shot('panel-work')
  await push('Send back'); await sleep(150); w.webContents.insertText('Put the date first'); await sleep(150)
  await push('Send it back'); await until(async () => (await at()).length === 0)
  ok('one-voice.no.1 a refusal is said, and what was read is closed: it is not how things are any more', (await words()).includes('It moved while you were looking.') && say((await asks()).at(-1)) === say({ kind: 'decide', key: 'k2', act: 'send-back', words: 'Put the date first' }), say((await asks()).at(-1)))
  await push('Read it'); await until(() => js(`document.querySelector('#quick-back') !== null`))
  ok('one-voice.no.2 what you typed is still there when you open it again', await js(`document.querySelector('#quick-back')?.value`) === 'Put the date first')
  await js(`document.querySelector('#quick-back')?.focus()`)
  await key('Escape'); const one = [await js(`document.querySelector('#quick-back') === null`), (await at()).length > 0]
  await js(`document.querySelector('.quick__look button').focus()`); await key('Escape'); const two = [(await at()).length === 0, await js('t.closed')]
  await key('Escape')
  ok('one-voice.keys.1 Escape leaves the words, then what is read, then the panel', one.every(Boolean) && two[0] && two[1] === 0 && await js('t.closed') === 1, say([one, two, await js('t.closed')]))

  // ── Closed before it has been read ──
  await js('t.hold = true'); await push('Read it'); await sleep(100); await push('Close'); await js(`t.hold = false; t.held.splice(0).forEach((g) => g(${say({ ok: true, said: '', look: work })}))`); await sleep(200)
  ok('one-voice.look.5 what comes after you closed it stays closed', (await at()).length === 0, await words())
  await push('Read it'); await until(async () => (await at()).length > 0)
  await js('t.on.shown()'); await sleep(150)
  ok('one-voice.look.6 opened again, nothing is shown that was read before', (await at()).length === 0 && !(await words()).includes('Reading how it is'), await words())

  // ── Two things, one after the other, with the first still on its way ──
  const open = async (i) => { await js(`[...document.querySelectorAll('.quick__waits .quick__row button')][${i}].click()`); await sleep(120) }
  const field = () => js(`(() => { const e = document.activeElement; return [e.id || e.tagName, e.value ?? null] })()`)
  const settle = (i, x) => js(`t.held.splice(${i}, 1)[0](${say(x)})`)
  const lookOf = (x, k) => ({ ok: true, said: '', look: { ...x, key: k } })
  const fresh = (id, line, o = {}) => wait({ id, line, decide: `work/${id}`, ...o })
  const pair = state({ waits: [fresh('c', 'Cy is done'), fresh('d', 'Di is done')] })
  await tell(pair); await js('t.held = []; t.hold = false'); await answers({ look: lookOf(work, 'kc') })
  await open(0); await until(async () => (await at()).includes('Accept'))
  await js('t.hold = true'); await push('Accept'); await sleep(80); await push('Close'); await sleep(80)
  await js('t.hold = false'); await answers({ look: lookOf(work, 'kd') }); await open(1); await until(async () => (await at()).includes('Send back'))
  await push('Send back'); await sleep(150); await w.webContents.insertText('Delete the old'); await sleep(100)
  await settle(0, { ok: true, said: 'Merged.' }); await sleep(150); await w.webContents.insertText(' one too'); await sleep(100)
  ok('one-voice.two.1 an answer that arrives leaves the next one open, and the keyboard in its sentence', say(await field()) === say(['quick-back', 'Delete the old one too']) && await js(`document.querySelector('.quick textarea').value === ''`) && (await words()).includes('Merged.'), say([await field(), await words()]))
  await push('Not now'); await sleep(100); const on = await js(`document.activeElement.className`); await push('Send back'); await sleep(150)
  ok('one-voice.keys.2 out of the sentence the keyboard is on what is read, so the next key is heard', on === 'quick__proof', say(on))
  ok('one-voice.back.3 Not now puts the sentence away and keeps it', say(await field()) === say(['quick-back', 'Delete the old one too']), say(await field()))
  await js('t.hold = true'); await push('Send it back'); await sleep(80); await js(`document.querySelector('#quick-back').focus()`); await key('Escape'); await push('Not now'); await sleep(80)
  ok('one-voice.back.4 while it is being sent neither Escape nor Not now takes it away', (await at()).includes('Sending it back') && await js(`document.querySelector('#quick-back').value`) === 'Delete the old one too', say(await at()))
  await settle(0, { ok: true, said: 'Sent back.' }); await until(async () => (await at()).length === 0)

  // ── A look that comes late ──
  await js('t.held = []; t.hold = true'); await open(0); await push('Close'); await sleep(80); await open(0)
  await settle(0, { ok: false, reason: 'Old' }); await sleep(120)
  const waits2 = (await words()).includes('Reading how it is now')
  await settle(0, lookOf(work, 'new')); await until(async () => (await at()).includes('Accept')); await push('Accept'); await sleep(80)
  ok('one-voice.look.7 opened again before the first look came, the first changes nothing and the second is the one answered', waits2 && (await asks()).at(-1).key === 'new', say([waits2, (await asks()).at(-1)]))
  await settle(0, { ok: true, said: '' }); await sleep(100); await js('t.hold = false')

  // ── It stops waiting while it is open ──
  await open(0); await until(async () => (await at()).includes('Accept')); await tell(state({ waits: [fresh('d', 'Di is done')] }))
  ok('one-voice.stale.1 what stopped waiting closes by itself', (await at()).length === 0 && (await words()).includes('Di is done'), await words())
  await tell(pair); await sleep(100)
  ok('one-voice.stale.2 and is not open again when it comes back', (await at()).length === 0, say(await at()))
  await open(0); await until(async () => (await at()).includes('Send back')); await push('Send back'); await sleep(150); await w.webContents.insertText('Half a sen'); await sleep(80)
  await tell(state({ waits: [] })); await w.webContents.insertText('tence'); await sleep(100)
  ok('one-voice.stale.3 with a sentence begun it stays, says it changed and cannot be sent', say(await field()) === say(['quick-back', 'Half a sentence']) && (await words()).includes('It has changed since you read it') && await js(`[...document.querySelectorAll('.quick__look button')].find((b) => b.textContent === 'Send it back').disabled`), await words())
  await tell(pair)
  ok('one-voice.stale.4 also when it waits again: that is another version', await js(`[...document.querySelectorAll('.quick__look button')].find((b) => b.textContent === 'Send it back').disabled`), say(await at()))
  await push('Close'); await sleep(100)

  // ── A command longer than the box it is in ──
  const long = { short: { ...request.short, request: { tool: 'Bash', action: Array.from({ length: 60 }, (_, i) => `echo ${i}`).join('\n') + '\nrm -rf build', risk: 'high' } } }
  await tell(state()); await answers({ look: lookOf(long, 'kl') }); await open(1); await until(async () => (await at()).includes('Allow once'))
  const allow = () => js(`[...document.querySelectorAll('.quick__look button')].find((b) => b.textContent === 'Allow once').disabled`)
  const before = [await allow(), (await words()).includes('Scroll to the end')]
  await shot('panel-request-long')
  await js(`(() => { const e = document.querySelector('.quick__proof'); e.scrollTop = e.scrollHeight })()`); await sleep(200)
  const scrolled = await allow()
  ok('one-voice.request.7 a long command is allowed only once its end was on the screen', say(before) === '[true,true]' && scrolled === false && !(await words()).includes('Scroll to the end'), say([before, await allow()]))
  await push('Close'); await sleep(100)
  // Short enough for its box, with the box pushed under the edge of the window.
  await answers({ look: lookOf(request, 'ks') }); await js(`document.querySelector('.quick__where').style.marginBottom = '640px'`)
  await open(1); await until(async () => (await at()).includes('Allow once')); await sleep(200); const under = await allow()
  // The end of it under the row of answers, which stays at the bottom of a low window.
  const edge = async (gap) => { await js(`(() => { const e = document.querySelector('.quick__where'), q = document.querySelector('.quick'); e.style.marginBottom = '0px'; q.scrollTop = 0; const at = document.querySelector('.quick__end').getBoundingClientRect().bottom; e.style.marginBottom = (innerHeight - at - ${gap}) + 'px' })()`); await sleep(200) }
  await edge(30); const covered = await allow()
  ok('one-voice.request.9 nor with its end under the row of answers', covered === true, say(covered))
  await js(`document.querySelector('.quick__where').style.marginBottom = ''`)
  ok('one-voice.request.8 and so is a short one that is below the edge of the window', under === true && await until(async () => await allow() === false), say(under))
  await push('Close'); await sleep(100)

  // ── Work that was taken for a question ──
  const all2 = () => js(`[...document.querySelectorAll('.quick button')].map((b) => b.textContent)`)
  await answers({ say: { ok: false, work: true, reason: 'I read that as work' } })
  await js(typed('What is Ann doing?')); await sleep(100); const was = (await all2()).includes('Ask')
  await push('Ask'); await sleep(200)
  ok('one-voice.told.7 work that was asked comes back with its words, and the button says Start', was && (await asks()).at(-1).question === true && (await all2()).includes('Start') && await js(`document.querySelector('.quick textarea').value`) === 'What is Ann doing?', say([was, await all2()]))
  await push('Start'); await sleep(100)
  ok('one-voice.told.8 and then it goes as work', (await asks()).at(-1).kind === 'say' && (await asks()).at(-1).question === undefined, say((await asks()).at(-1)))

  // ── An answer ──
  await answers({ look: lookOf(work, 'kw') }); await open(1); await until(async () => (await at()).length > 0)
  await tell(state({ theme: 'dark' }))
  await answers({ say: { ok: true, said: '', told: { asked: 'What failed today?', said: 'npm test failed twice on “Write it”. Ann has it again.', cards: [{ id: 'c', title: 'Write it', line: 'npm test failed 4 minutes ago', mark: 'fail', place: { level: 'proof', roomId: 'r', itemId: 't' } }] } } })
  await js(typed('What failed today?')); await sleep(100); await push('Ask'); await until(async () => (await words()).includes('failed twice'))
  ok('one-voice.told.9 an answer is not left under what was being read', (await at()).length === 0, say(await at()))
  await shot('panel-told-dark')
  await open(1); await until(async () => (await at()).length > 0)
  ok('one-voice.told.11 what is read next is not under the last answer, which waits', !(await words()).includes('failed twice') && (await words()).includes('answer is here when you close this'), await words())
  await push('Close'); await sleep(100)
  ok('one-voice.told.12 and is back when you close that', (await words()).includes('failed twice'))
  // ── An answer that takes its time, while a sentence is written about something else ──
  await js('t.held = []; t.hold = true'); await js(typed('Is Ann stuck?')); await sleep(100); await push('Ask'); await sleep(80); await js('t.hold = false')
  await open(1); await until(async () => (await at()).includes('Send back')); await push('Send back'); await sleep(150); await w.webContents.insertText('Put the date '); await sleep(80)
  await settle(0, { ok: true, said: '', told: { asked: 'Is Ann stuck?', said: 'No.', cards: [] } }); await sleep(150); await w.webContents.insertText('first'); await sleep(100)
  ok('one-voice.two.2 an answer that took its time does not close the sentence you began meanwhile', say(await field()) === say(['quick-back', 'Put the date first']) && await js(`document.querySelector('.quick textarea').value === ''`), say([await field(), await words()]))
  await js('t.on.shown()'); await sleep(100); await push('Close'); await sleep(150)
  ok('one-voice.told.13 an answer that waited under a sentence is still there after the panel was away', (await words()).includes('Is Ann stuck?'), await words())
  await js('t.hold = true'); await open(1); await js(`document.querySelector('.quick textarea').focus()`); await js('t.hold = false'); await settle(0, lookOf(work, 'kx')); await until(async () => (await at()).includes('Send it back')); await sleep(100)
  ok('one-voice.two.3 a look with words you left in it does not take the keyboard from the top field', (await field())[0] === 'TEXTAREA', say(await field()))
  await push('Not now'); await push('Close'); await answers({ say: { ok: true, said: '', told: { asked: 'What failed today?', said: 'npm test failed twice on “Write it”.', cards: [{ id: 'c', title: 'Write it', line: 'x', mark: 'fail', place: { level: 'proof', roomId: 'r', itemId: 't' } }] } } })
  await js(typed('What failed today?')); await sleep(100); await push('Ask'); await until(async () => (await words()).includes('failed twice'))
  await js(`document.querySelector('.quick__told .quick__rooms button').click()`); await sleep(100)
  ok('one-voice.told.3 each card of an answer opens the thing it is about', say((await asks()).at(-1)) === say({ kind: 'go', place: { level: 'proof', roomId: 'r', itemId: 't' } }), say((await asks()).at(-1)))
  await js('t.on.shown()'); await sleep(100); const old = (await words()).includes('failed twice')
  await js(typed('What failed today?')); await sleep(100); await push('Ask'); await until(async () => (await words()).includes('failed twice')); await push('Done'); await sleep(100)
  ok('one-voice.told.10 an old answer is gone when the panel is opened again', !old)
  ok('one-voice.told.4 and Done puts the answer away', !(await words()).includes('failed twice'))
  await answers({ look: { ok: true, said: '', look: work } }); await push('Read it'); await until(async () => (await at()).length > 0); await shot('panel-work-dark')
  w.destroy()
}

self.whenReady().then(async () => {
  let v
  // `TC_VOICE_PART=app` or `=page`: one half by itself, while working on it. Without it both run.
  const part = process.env.TC_VOICE_PART
  if (part !== 'page') try { v = await openVoiceApp(); await inTheApp(v) } catch (e) { ok('one-voice.answers.0 the app was driven to the end', false, String(e?.stack ?? e)) }
  try { if (v) await v.end() } catch (e) { console.log('end:', e?.message) }
  if (part !== 'app') try { await byItself() } catch (e) { ok('one-voice.answers.00 the page was driven to the end', false, String(e?.stack ?? e)) }
  clearTimeout(watchdog)
  const bad = results.filter((r) => !r.pass)
  done = true
  console.log(`\n${results.length - bad.length}/${results.length} passed`)
  process.exit(bad.length === 0 ? 0 : 1)
})
