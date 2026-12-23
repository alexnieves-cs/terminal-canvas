/* M1133 in the running app, with REAL agents: one sentence is typed in the
   prompt bar, and from then on this watches, presses the plan's own button
   when a piece waits for a person, and says no to what an agent may not do unasked. The lead plans it and staffs
   the room; the runner (M1110) has it built, broken, fixed and read.
   Run with: npm run build && node scripts/one-lead-live.cjs
   Headless: xvfb-run -a node scripts/one-lead-live.cjs

   Not a verify: suite, for the reasons `one-room-live.cjs` gives. TC_LIVE_GOAL
   is the sentence, TC_LIVE_RULE the choice pressed (`Go ahead`), TC_LIVE_MINUTES
   the longest it waits, TC_LIVE_SHOTS a folder for pictures. The agents' model
   is the CLI's own default unless ANTHROPIC_MODEL says otherwise. */
'use strict'
const { mkdirSync, writeFileSync, readFileSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { dirname, join } = require('node:path')
const R = require('./lib/real-app.cjs')

const MINUTES = Number(process.env.TC_LIVE_MINUTES || 25)
const GOAL = process.env.TC_LIVE_GOAL || 'Let a shopper use a discount code, and show the discount on the receipt'
const RULE = process.env.TC_LIVE_RULE || 'Go ahead'
const SOCKET = `tc-live-${process.pid}`
const userData = R.scratchUserData('one-lead')
const repo = join(userData, 'code', 'shop')
const file = (name, text) => { mkdirSync(dirname(join(repo, name)), { recursive: true }); writeFileSync(join(repo, name), text) }
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' })
file('README.md', '# shop\n\n`src/cart.mjs` adds up a cart, `src/receipt.mjs` writes it out. Prices are whole cents. `npm test` runs the tests.\n')
file('package.json', JSON.stringify({ name: 'shop', version: '1.0.0', type: 'module', scripts: { test: 'node --test' } }, null, 2) + '\n')
file('src/cart.mjs', '/** What a cart costs, in cents. */\nexport const total = (items) => items.reduce((sum, i) => sum + i.price * i.count, 0)\n')
file('src/receipt.mjs', "import { total } from './cart.mjs'\n\nconst money = (cents) => `$${(cents / 100).toFixed(2)}`\nexport const receipt = (items) => [...items.map((i) => `${i.count} x ${i.name}  ${money(i.price * i.count)}`), `Total  ${money(total(items))}`].join('\\n')\n")
file('test/shop.test.mjs', "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { total } from '../src/cart.mjs'\nimport { receipt } from '../src/receipt.mjs'\n\nconst items = [{ name: 'Tea', price: 450, count: 2 }]\ntest('a total', () => assert.equal(total(items), 900))\ntest('a receipt', () => assert.equal(receipt(items), '2 x Tea  $9.00\\nTotal  $9.00'))\n")
git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Live run'); git('config', 'user.email', 'live@example.invalid')
git('add', '.'); git('commit', '-qm', 'first')

const T0 = Date.now()
const say = (...a) => console.log(`${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s`, ...a)
/* The room as it is on disk, with its workspace's tasks beside it. */
const stored = () => { try { return JSON.parse(readFileSync(join(userData, 'layout.json'), 'utf8')).workspaces.flatMap((w) => (w.rooms ?? []).map((r) => ({ ...r, items: w.workItems ?? [] })))[0] } catch { return undefined } }
const eventsOf = (room, itemId) => room?.handovers.find((h) => h.itemId === itemId)?.events ?? []
const allAccepted = (room) => (room?.plan ?? []).length > 0 && room.plan.every((w) => eventsOf(room, w.itemId).some((e) => e.kind === 'accepted'))

let app = null, shots = 0
const shot = async (name) => {
  const dir = process.env.TC_LIVE_SHOTS
  if (!dir) return
  const { data } = await app.page.send('Page.captureScreenshot', { format: 'png' })
  mkdirSync(dir, { recursive: true })
  shots += 1
  writeFileSync(join(dir, `${String(shots).padStart(2, '0')}-${name}.png`), Buffer.from(data, 'base64'))
}
const text = (sel) => app.js(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.innerText.split('\\n').filter(Boolean).join(' | ')).join('\\n')`).catch(() => '')
const hasBar = () => app.js(`document.querySelector('.z8-prompt textarea') !== null`).catch(() => false)

async function main() {
  app = R.launchApp({ userData, socket: SOCKET, env: { TC_FULL: '' } })
  await app.ready()
  await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
  if (!await R.waitUntil(hasBar, 20000, 300)) throw new Error('the prompt bar never came')
  // The lead's first look keeps its own state, and would write over what is put there below.
  await R.sleep(3000)
  // The one thing a person does outside the bar: say which repository. The system's folder window cannot be pressed from here.
  await app.js(`window.canvas.workspace.list().then((l) => { localStorage.setItem('tc-lead:' + l.find((x) => x.active).id, ${JSON.stringify(JSON.stringify({ folder: repo }))}); return true })`)
  // From outside: the window refuses to navigate itself, and says nothing.
  await app.page.send('Page.reload')
  await R.sleep(3000)
  if (!await R.waitUntil(hasBar, 20000, 300)) throw new Error('the prompt bar never came back')
  await R.sleep(1500)
  await app.js(`(() => { const t = document.querySelector('.z8-prompt textarea'); t.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ${JSON.stringify(GOAL)}); t.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await R.sleep(400)
  if (!/shop/.test(await text('.lead__where'))) throw new Error('the repository is not chosen: ' + await text('.lead__where'))
  const press = (word) => app.js(`(() => { const b = [...document.querySelectorAll('.lead button, .lead [role=radio], .lead label')].find((x) => x.textContent.trim() === ${JSON.stringify(word)}); if (b) b.click(); return b !== undefined })()`)
  if (!await press(RULE)) throw new Error(`no choice called ${RULE}`)
  await R.sleep(200)
  if (!await press('Start')) throw new Error('no Start')
  say(`typed: ${GOAL} (${RULE}). From here on only what waits for a person is pressed`)

  let moves = 0, asked = '', line = '', moved = Date.now()
  const seen = new Map(), until = Date.now() + MINUTES * 60000
  while (Date.now() < until) {
    await R.sleep(2000)
    const room = stored()
    for (const m of (room?.moves ?? []).slice(moves)) { say(`lead: ${m.kind}: ${m.why}`); moved = Date.now() }
    moves = room?.moves.length ?? moves
    for (const h of room?.handovers ?? []) {
      const title = room.items.find((i) => i.id === h.itemId)?.title ?? h.itemId
      for (const e of h.events.slice(seen.get(h.itemId) ?? 0)) {
        const { at: _at, kind, ...rest } = e
        say(`${title}: ${kind}`, JSON.stringify(rest).slice(0, 400))
        moved = Date.now()
        if (kind === 'found' || kind === 'read' || kind === 'accepted') await shot(kind)
      }
      seen.set(h.itemId, h.events.length)
    }
    const now = `${await text('.lead-plan')}\n${await text('.lead__now')}`
    if (now !== line) { line = now; say('ON SCREEN', now) }
    const sent = await app.js(`(() => { const b = document.querySelector('.lead-plan__steps .z8-btn'); return b ? b.getAttribute('aria-label') : '' })()`).catch(() => '')
    if (sent) { await R.sleep(3000); await shot('waits'); await app.js(`document.querySelector('.lead-plan__steps .z8-btn')?.click()`); say('PRESSED', sent); moved = Date.now() }
    const wait = await app.js(`window.canvas.agentSession.list().then((l) => l.flatMap((s) => (s.pending ?? []).map((p) => p.toolName + ' ' + JSON.stringify(p.input).slice(0, 200))).join('\\n'))`).catch(() => '')
    if (wait !== '' && wait !== asked) say('asking:', wait)
    // Still there at the second look, so the room's rule leaves it to a person. This one says no: nobody here reads what a stranger's command would do.
    else if (wait !== '') {
      await shot('asks')
      await app.js(`window.canvas.agentSession.list().then((l) => Promise.all(l.flatMap((s) => (s.pending ?? []).map((p) => window.canvas.agentSession.answer({ id: s.id, requestId: p.requestId, answer: { allow: false, message: p.toolName === 'AskUserQuestion' ? 'Decide that yourself: the simplest thing that does what the task asks.' : 'No. Leave that as it is and go on without it.' } }))))).then(() => true)`)
      say('ANSWERED no'); moved = Date.now()
    }
    asked = wait
    if (allAccepted(room)) { say('everything is accepted'); break }
    if (Date.now() - moved > 6 * 60000) { say('nothing has moved for six minutes'); break }
  }
  await R.sleep(2000)
  await shot('end')
  const room = stored()
  say('team:', await app.js(`window.canvas.teammate.list().then((l) => l.map((t) => t.name).join(', '))`))
  for (const w of room?.plan ?? []) console.log('     ', room.items.find((i) => i.id === w.itemId)?.title, ':', eventsOf(room, w.itemId).map((e) => e.kind).join(' '))
  for (const l of git('log', '--all', '--format=%h %D %an %s').split('\n').filter(Boolean)) console.log('     ', l)
  console.log('      profile and repository:', userData)
  await app.quit()
  R.killTmux(SOCKET)
  process.exit(allAccepted(room) ? 0 : 1)
}

main().catch(async (e) => {
  console.error(e)
  if (app) { console.error(app.out().slice(-1500)); await app.kill() }
  R.killTmux(SOCKET)
  process.exit(1)
})
