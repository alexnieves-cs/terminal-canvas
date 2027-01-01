/* M1291 in the running app, with REAL agents: a profile that has never been opened, the first card, and a clock.
   It presses the card's button, the plan's Start, the way to the proof and Accept, at once: a person reads as well.
   An agent's question is answered over the bridge, by a short list of what may run (fine). It ends when a change is accepted, and says where the time went.
   Run with: npm run build && node scripts/one-first-live.cjs     Headless: xvfb-run -a node …     Both with TC_LIVE_HERE=1 (see fine)

   Not a verify: suite: it costs money, and how long an agent takes is not a pass or a fail. TC_LIVE_MINUTES is the
   longest it waits, TC_LIVE_SHOTS a folder for pictures,
   TC_LIVE_READ how many seconds a person takes to read before each press (0). The model is the CLI's own default unless ANTHROPIC_MODEL says otherwise. */
'use strict'
const { mkdirSync, writeFileSync, readFileSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join, resolve } = require('node:path')
const R = require('./lib/real-app.cjs')

const MINUTES = Number(process.env.TC_LIVE_MINUTES || 20)
const SOCKET = `tc-first-${process.pid}`
const userData = R.scratchUserData('one-first')
let T0 = Date.now()
const secs = () => Math.round((Date.now() - T0) / 1000)
const say = (...a) => console.log(`${String(secs()).padStart(4)}s`, ...a)
const stored = () => { try { return JSON.parse(readFileSync(join(userData, 'layout.json'), 'utf8')).workspaces.flatMap((w) => (w.rooms ?? []).map((r) => ({ ...r, items: w.workItems ?? [] })))[0] } catch { return undefined } }

/** A person reads before they press. TC_LIVE_READ is how many seconds, before every press and every answer. */
const reading = () => R.sleep(Number(process.env.TC_LIVE_READ ?? 0) * 1000)
let app = null, shots = 0
const shot = async (name) => {
  const dir = process.env.TC_LIVE_SHOTS
  if (!dir) return
  const { data } = await app.page.send('Page.captureScreenshot', { format: 'png' })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${String(++shots).padStart(2, '0')}-${name}.png`), Buffer.from(data, 'base64'))
}
const text = (sel) => app.js(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.innerText.split('\\n').filter(Boolean).join(' | ')).join('\\n')`).catch(() => '')
/** Presses the first button in the window whose words match, if it can be pressed. Answers its words. */
const press = (re) => app.js(`(() => { const b = [...document.querySelectorAll('.one button')].find((x) => ${re}.test(x.textContent.trim()) && x.ariaDisabled !== 'true' && !x.disabled && x.checkVisibility()); if (b) b.click(); return b ? b.textContent.trim() : '' })()`).catch(() => '')
/* A real agent asks, and a yes runs on this computer. So: only the programs this project needs, only on files in its
   own folder, and nothing that hides a second command. Anything else is a no. What the project's own
   scripts and tests do is not looked at: an agent may write those, and make test runs them as it would for a person. Only the place it runs in
   contains that, so it does not start unless TC_LIVE_HERE=1 says this place is meant for it (a container, a spare account). */
const PROGRAMS = /^(?:cat|head|tail|grep|sed -n [\d,]+p [\w.]+$|wc|diff|ls|echo|printf|cd [\w./]+|test|\[|true|pwd|xmllint|sh skyline\.sh|sh test\.sh|\.\/skyline\.sh|\.\/test\.sh|make test(?=\s*(?:\d?>|$))|git (?:--no-pager )?(?:status|diff|log|show|add|commit|ls-files|rev-parse|merge-base))(?:\s|$)/
const inside = (path, cwd) => { const p = resolve(cwd, path); return p === cwd || p.startsWith(cwd + '/') }
function fine(tool, input, cwd) {
  if (/^(?:Read|Edit|Write|MultiEdit|Glob|Grep)$/.test(tool)) return [input.file_path, input.path].every((p) => p === undefined || (typeof p === 'string' && !p.startsWith('~') && inside(p, cwd)))
  if (tool !== 'Bash' || typeof input.command !== 'string') return false
  const command = input.command
  if (/[`~\\{}#]|\$(?!\?)|[<>]\(|(?<![\w.])\.\.|\.\.+(?![\w.])|(?:^|[\s\/<>])\.[*?[]|--output|--no-index|\s-\w+[\/.]/.test(command)) return false
  for (const m of command.matchAll(/(?:^|[\s"'=<>:(])(\/[^\s"'<>;|&)]*)/g)) if (m[1] !== '/dev/null' && !inside(m[1], cwd)) return false
  // Quoted text is nothing to look into, but only as a whole word: joined to letters ("--out"put=x) it makes another one.
  const plain = command.replace(/(sed -n) '([\d,]+p)'/g, '$1 $2').replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, '\u0001').replace(/\d?>&\d/g, '')
  return !/['"]|[^\s=(]\u0001|\u0001[^\s;|&)]/.test(plain) && plain.split(/&&|\|\||[;|&\n]/).map((x) => x.trim()).filter(Boolean).every((x) => PROGRAMS.test(x))
}

async function main() {
  if (process.env.TC_LIVE_HERE !== '1') throw new Error('this lets a real agent run code here: set TC_LIVE_HERE=1 in a container or a spare account')
  app = R.launchApp({ userData, socket: SOCKET, env: { TC_FULL: '' } })
  await app.ready()
  await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
  if (!await R.waitUntil(() => app.js(`document.querySelector('.one-first') !== null`).catch(() => false), 20000, 200)) throw new Error('the first card never came')
  T0 = Date.now()
  await shot('card-looking')
  if (!await R.waitUntil(async () => /is here|did not say/.test(await text(".one-first__note")), 20000, 200)) throw new Error('the card is not ready: ' + await text('.one-first'))
  say('CARD', await text('.one-first__note')); await shot('card')
  await reading()
  if (!await press('/^Ask for it$/')) throw new Error('no button')
  const marks = { asked: secs() }
  const mark = (name) => { if (marks[name] === undefined) { marks[name] = secs(); say(`== ${name}`) } }

  let line = '', moved = Date.now(), over = false
  const seen = new Map(), until = Date.now() + MINUTES * 60000
  while (Date.now() < until && !over) {
    await R.sleep(1000)
    const room = stored()
    if (room !== undefined) mark('room')
    for (const h of room?.handovers ?? []) {
      const title = room.items.find((i) => i.id === h.itemId)?.title ?? h.itemId
      for (const e of h.events.slice(seen.get(h.itemId) ?? 0)) {
        const { at: _at, kind, ...rest } = e
        mark(kind); moved = Date.now()
        say(`${title}: ${kind}`, JSON.stringify(rest).slice(0, 500))
        await shot(kind)
        if (kind === 'accepted') over = true
      }
      seen.set(h.itemId, h.events.length)
    }
    if (over) break
    const now = [await text('.lead-plan'), await text('.lead__now'), await text('.one-first__trouble'), await text('.one-hint')].join('\n')
    if (now !== line) { line = now; say('ON SCREEN', now) }
    if (marks.started === undefined && /Start with/.test(await text('.lead-plan__acts'))) { await R.sleep(400); await shot('plan'); await reading() }
    const began = marks.started === undefined ? await press('/^Start with/') : ''
    if (began) { mark('started'); say('PRESSED', began); moved = Date.now() }
    const asks = await app.js(`window.canvas.agentSession.list().then((l) => l.flatMap((s) => (s.pending ?? []).map((p) => ({ id: s.id, requestId: p.requestId, cwd: s.cwd, toolName: p.toolName, input: p.input }))))`).catch(() => [])
    for (const p of asks) {
      mark('permission'); await R.sleep(400); await shot('asks'); await reading()
      const yes = fine(p.toolName, p.input ?? {}, p.cwd)
      // Answered by its own id: a press on the first "Allow once" could be the answer to another agent's question.
      await app.js(`window.canvas.agentSession.answer(${JSON.stringify({ id: p.id, requestId: p.requestId, answer: yes ? { allow: true } : { allow: false, message: p.toolName === 'AskUserQuestion' ? 'Decide that yourself: the simplest thing that does what the task asks.' : 'No. Go on without it.' } })})`)
      say(yes ? 'ALLOWED' : 'REFUSED', p.toolName, JSON.stringify(p.input).slice(0, 200)); moved = Date.now()
    }
    // What waits for a person is reached the way the window offers it, and then accepted there.
    if (marks.started !== undefined) {
      // The last press first: the yes that confirms it, then Accept on the proof, then the way to the proof.
      if (await app.js(`document.querySelector('.one [data-proof-confirm]:not(:disabled):not([aria-disabled]), .one [data-proof-accept]:not(:disabled):not([aria-disabled]), .one [data-proof-of] button') !== null`).catch(() => false)) await reading()
      const sure = await app.js(`(() => { const b = document.querySelector('.one [data-proof-confirm]'); if (!b || b.disabled || b.ariaDisabled === 'true') return ''; b.click(); return b.textContent.trim() })()`).catch(() => '')
      const done = sure || await press('/^Accept/') || await press('/^See the proof$/')
      if (done) { mark(sure ? 'pressed-yes' : done === 'See the proof' ? 'proof' : 'pressed-accept'); say('PRESSED', done); moved = Date.now(); await R.sleep(1500); await shot(sure ? 'after-yes' : 'proof') }
    }
    if (Date.now() - moved > 6 * 60000) { say('nothing has moved for six minutes'); break }
  }
  await R.sleep(2000); await shot('end')
  if (over && await press('/^See it working$/')) { await R.sleep(1500); await shot('see-it') }
  const room = stored()
  for (const w of room?.plan ?? []) console.log('     ', room.items.find((i) => i.id === w.itemId)?.title, ':', (room.handovers.find((h) => h.itemId === w.itemId)?.events ?? []).map((e) => e.kind).join(' '))
  const dir = await app.js(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('tc-lead:')))).folder`).catch(() => '')
  if (dir) {
    for (const l of execFileSync('git', ['log', '--all', '--format=%h %D %an %s'], { cwd: dir, encoding: 'utf8' }).split('\n').filter(Boolean)) console.log('     ', l)
    const drawn = await app.js(`window.canvas.practice.picture(${JSON.stringify(dir)}, 'Ada Byron')`)
    console.log('      the picture now:', drawn.kind === 'picture' ? (drawn.svg.match(/<text[\s\S]*?<\/text>/)?.[0] ?? 'no name on it') : drawn.reason)
    if (process.env.TC_LIVE_SHOTS && drawn.kind === 'picture') writeFileSync(join(process.env.TC_LIVE_SHOTS, 'skyline.svg'), drawn.svg)
  }
  console.log('RESULT', JSON.stringify({ accepted: over, seconds: marks.accepted, model: process.env.ANTHROPIC_MODEL ?? 'default', marks, profile: userData }))
  await app.quit(); R.killTmux(SOCKET)
  process.exit(over ? 0 : 1)
}
main().catch(async (e) => {
  console.error(e)
  if (app) { console.error(app.out().slice(-1500)); await app.kill() }
  R.killTmux(SOCKET); process.exit(1)
})
