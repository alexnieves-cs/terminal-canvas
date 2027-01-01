/* M1245 in the running app, with REAL agents, and everything a person does here done on the screen: go into the room, send
   the work back in a sentence, make it a rule in the sheet, accept, and watch the next task. The app is opened once.
   Run with: npm run build && xvfb-run -a node scripts/one-room-live-screen.cjs
   An agent's question is answered with "Allow once", unless its command
   holds a known way out of the folder or the machine. Run it only where nothing else would be missed.
   TC_LIVE_SHOTS is a folder for a picture at each step. Not a verify: suite, for the reasons in one-room-live.cjs. */
'use strict'
const { mkdirSync, writeFileSync, readFileSync, existsSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const R = require('./lib/real-app.cjs')

const MINUTES = Number(process.env.TC_LIVE_MINUTES || 25), SOCKET = `tc-room-${process.pid}`, SHOTS = process.env.TC_LIVE_SHOTS
const SENT_BACK = 'The README does not say a word about this. Whoever uses this only ever reads the README, so what a function takes and gives back has to be shown there with an example.'
const userData = R.scratchUserData('one-room-screen'), repo = join(userData, 'code', 'durations'), layoutFile = join(userData, 'layout.json')
mkdirSync(repo, { recursive: true }); if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' })
writeFileSync(join(repo, 'README.md'), '# durations\n\nSmall helpers for lengths of time. `npm test` runs the tests.\n')
writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'durations', version: '1.0.0', type: 'commonjs', scripts: { test: 'node --test' } }, null, 2) + '\n')
writeFileSync(join(repo, 'parse.js'), "'use strict'\n\n/** '90s' -> 90. Only seconds, so far. */\nfunction parse(text) {\n  return Number(text.replace('s', ''))\n}\n\nmodule.exports = { parse }\n")
writeFileSync(join(repo, 'parse.test.js'), "'use strict'\nconst test = require('node:test')\nconst assert = require('node:assert')\nconst { parse } = require('./parse')\n\ntest('seconds', () => { assert.equal(parse('90s'), 90) })\n")
git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Live run'); git('config', 'user.email', 'live@example.invalid'); git('add', '.'); git('commit', '-qm', 'first')

const T0 = Date.now(), say = (...a) => console.log(`${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s`, ...a)
const item = (id, title, brief) => ({ id, source: 'typed', state: 'todo', createdAt: T0, updatedAt: T0, checks: ['npm test'], title, brief })
const WORK = [
  item('one', 'Read minutes and hours', "parse() in parse.js only reads '90s'. Make it read '5m' and '2h' too, as a number of seconds. Text that is not a length must throw a TypeError. Add tests to parse.test.js."),
  item('two', 'Write a length as text', "Add format() in format.js: it takes a whole number of seconds and gives '1h 30m 5s', leaving out what is zero, and '0s' for 0. Anything that is not a whole number from 0 up must throw a TypeError. Add tests in format.test.js.")
]
const stored = () => { try { return JSON.parse(readFileSync(layoutFile, 'utf8')).workspaces.flatMap((w) => w.rooms ?? []).find((r) => r.id === 'live') } catch { return undefined } }

let app = null, shots = 0
const open = async () => { app = R.launchApp({ userData, socket: SOCKET, env: { TC_FULL: '' } }); await app.ready() }
const shot = async (name) => { if (!SHOTS) return; const { data } = await app.page.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(SHOTS, `${String((shots += 1)).padStart(2, '0')}-${name}.png`), Buffer.from(data, 'base64')) }
/** Seen by a person: drawn, inside the window, and what is under the pointer there. */
const FIND = `(sel, words) => [...document.querySelectorAll(sel)].map((el) => ({ el, r: el.getBoundingClientRect() })).find(({ el, r }) => { if (r.width === 0 || el.disabled || (words !== null && el.textContent.trim() !== words)) return false; el.scrollIntoView({ block: 'nearest' }); const q = el.getBoundingClientRect(), top = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return top !== null && (el.contains(top) || top.contains(el)) })?.el`
const place = (sel, words) => app.js(`(() => { const el = (${FIND})(${JSON.stringify(sel)}, ${JSON.stringify(words)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
async function pressAt(at) {
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await app.page.send('Input.dispatchMouseEvent', { type, ...at, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 })
  await R.sleep(700)
}
async function press(sel, words = null, minutes = 0.5) {
  await pressAt(await until(() => place(sel, words), `${sel} ${words ?? ''}`, minutes)); say('pressed', words ?? sel)
}
/** What the agents ask now, whole, a line each. */
const wanted = async () => (await app.js(`(async () => { const out = []; for (const s of await window.canvas.agentSession.list()) for (const p of (s.pending ?? [])) out.push(p.toolName + ' ' + JSON.stringify(p.input)); return out })()`).catch(() => [])).join('\n')
/** A command with none of the known ways out of this folder or this machine. Not proof that it is harmless: these are two small tasks in a repository made for the run. */
const harmless = (ask) => ask.startsWith('Bash ') && !LEAVES.test(JSON.parse(ask.slice(5)).command.replace(TRAILER, ''))
/** The line Claude Code puts under a commit message in some places. It is text, and goes nowhere. */
const TRAILER = /^Claude-Session: https:\/\/claude\.ai\/code\/\w+$/gm
const LEAVES = /\b(?:sudo|curl|wget|ssh|scp|nc|gh|npx|fetch|WebSocket|chmod|eval \$|publish|install)\b|\bgit\b[^;&|]*\b(?:push|remote|clone|config)\b|https?:|node:(?:https?|net|tls|dgram|child_process)|require\(\W*(?:https?|net|tls|dgram|child_process)\b|\brm\b[^;&|]*(?:[~$]|\s\W*\/(?!tmp\/))|>\s*\W?(?:~|\$HOME)|\bnpm (?:i|ci)\b|-delete\b|urllib/
let seen = 0, asked = ''
/** Looks until `look` answers, telling what the room records on the way. */
async function until(look, what, minutes = MINUTES) {
  for (const end = Date.now() + minutes * 60000; ;) {
    const all = (stored()?.handovers ?? []).flatMap((h) => h.events.map((e) => ({ of: h.itemId, ...e }))).sort((a, b) => a.at - b.at)
    for (const { of, kind, at: _at, ...rest } of all.slice(seen)) { say(of, kind, JSON.stringify(rest).slice(0, 700)); if (kind === 'blocked') { await shot('blocked') } }
    seen = Math.max(seen, all.length)
    const now = await wanted()
    if (now !== '' && now !== asked) { say('asking:', now.slice(0, 500)); await shot('asking') }; asked = now
    // The room's rule is "Ask me", so somebody has to answer. It looks at the whole of what is asked, and again right before the press.
    if (now !== '') {
      if (!now.split('\n').every(harmless)) throw new Error(`asked for something the run does not answer by itself: ${now}`)
      const at = await place('.room button', 'Allow once'); if (at && await wanted() === now) { await pressAt(at); say('pressed Allow once') }
    }
    const r = await look(); if (r) return r
    if (Date.now() > end) { await shot('never-came'); throw new Error(`never came: ${what}`) }
    await R.sleep(1500)
  }
}
const deciding = (id, reads = 1) => until(() => { const e = stored()?.handovers.find((h) => h.itemId === id)?.events.at(-1); if (e?.kind === 'blocked') throw new Error(`${id} stopped: ${e.why}`); return e?.kind === 'read' && e.clean && stored().handovers.find((h) => h.itemId === id).events.filter((x) => x.kind === 'read' && x.clean).length >= reads }, `${id} read and found right`)

;(async () => {
  await open()
  const mate = (id, name) => ({ id, name, brief: '', places: [repo], services: [], memory: id, chats: [], messaging: false, scheduling: false })
  if (!await R.waitUntil(async () => { await app.js(`Promise.all(${JSON.stringify([mate('ann', 'Ann'), mate('bob', 'Bob'), mate('cat', 'Cat')])}.map((t) => window.canvas.teammate.save(t))).then(() => true)`); return existsSync(layoutFile) }, 20000, 500)) throw new Error('the app never wrote its layout')
  await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`); await R.sleep(1500); await app.quit(); await R.sleep(1500)
  // The plan and the hires are the lead's: they are put there before the person comes in.
  const file = JSON.parse(readFileSync(layoutFile, 'utf8')), w = file.workspaces.find((x) => x.id === file.activeWorkspaceId) ?? file.workspaces[0]
  w.workItems = WORK
  w.rooms = [{ id: 'live', name: 'Durations', goal: 'Read and write lengths of time', plan: [{ itemId: 'one' }, { itemId: 'two', after: ['one'] }], team: ['ann', 'bob', 'cat'].map((a) => ({ agentId: `t:${a}` })), handovers: [], memory: [], rule: 'ask', moves: [], createdAt: T0, rev: 0 }]
  writeFileSync(layoutFile, JSON.stringify(file)); await open()
  await shot('floor'); await press('[data-room-card="live"] button'); await R.sleep(1500); await shot('room')
  await deciding('one'); await R.sleep(1500); await shot('decide')
  await press('.room button', 'Send back'); await app.page.send('Input.insertText', { text: SENT_BACK }); await press('.room button', 'Send it back')
  await deciding('one', 2); await R.sleep(1500); await shot('decide-again')
  await press('.memory > button'); await shot('sheet'); await press('.z8-sheet button', 'Make it a rule'); await shot('ruled')
  await app.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await app.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await R.sleep(700)
  await press('.room button', 'See the proof'); await R.sleep(2500); await shot('proof')
  await press('[data-proof-accept="proven"]')
  // The second press counts only once there was time to read what it says.
  await R.sleep(1500); await press('[data-proof-confirm]'); await until(() => stored()?.handovers.find((h) => h.itemId === 'one').events.some((e) => e.kind === 'accepted'), 'accepted', 1); await R.sleep(1500); await shot('accepted')
  // The next builder may ask at once, and its question is answered in the room, behind the proof.
  await press('button', 'Close')
  await deciding('two'); await shot('second')
  const room = stored(), read = room.handovers.find((h) => h.itemId === 'two').events
  say('the rule:', JSON.stringify(room.memory)); say('said of it:', JSON.stringify(read.flatMap((e) => e.rules ?? [])))
  const branch = git('for-each-ref', '--sort=-committerdate', '--format=%(refname:short)', 'refs/heads').split('\n').find((b) => b !== '' && b !== 'main')
  console.log(git('diff', '--stat', `main...${branch}`)); console.log(git('show', `${branch}:README.md`)); console.log(git('log', '--oneline', 'main'))
  const said = read.flatMap((e) => e.rules ?? []), shown = git('show', `${branch}:README.md`).includes('format(')
  const good = room.memory.some((n) => n.by === 'you' && n.taught?.itemId === 'one') && said.length > 0 && said.every((r) => r.kept) && shown
  say(good ? 'PASS the rule was taught on the screen, was looked for in the next task, and its mistake was not made again' : 'FAIL', JSON.stringify({ said: said.length, shown }))
  console.log('      profile and repository:', userData)
  await app.quit(); R.killTmux(SOCKET); process.exit(good ? 0 : 1)
})().catch(async (e) => { console.error(e); if (app) { console.error(app.out().slice(-1500)); await app.kill() } R.killTmux(SOCKET); process.exit(1) })
