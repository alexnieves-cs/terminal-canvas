/* Run with: npm run build && npm run verify:a11y:first-run
   FR8 (M831). THE FIRST RUN, WITH ONLY A KEYBOARD.

   verify:a11y fr8.* reads what a screen reader is handed on each step of the
   setup card (static markup). Static markup cannot say where focus goes, so
   this walks the real built app (the FR1 walk's clean machine and fake CLI,
   scripts/lib/first-run-walk.cjs) with key events alone, through the browser's
   own input path (DevTools Input.dispatchKeyEvent, what a keyboard sends):
   Tab and Shift+Tab to move, Enter to press, typed text for the task. No
   click, no element.focus(), no script pressing a button.

   The walk: where focus starts when the card opens, how many Tabs reach the
   card, whether focus stays in it, the card done by keyboard, the new-task
   sheet (Choose…, the sentence, Start task) and, once the agent replies, Mark
   reviewed. Every count prints as a MEASURE line. The one act outside the
   window is the system folder dialog, answered by main as in FR1.

   HELD. What the walk found wrong is pinned as it is today and reports HELD
   (docs/build-log/m831-first-run-a11y.md); app fixes wait for the launch
   freeze. A held check that starts passing is RED: take it off HELD in the
   change that fixed it.

   Plain node driving a child Electron; ELECTRON_RUN_AS_NODE in its
   package.json command only files it in the serial Electron tier (nightly). */
'use strict'
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { verifySocket } = require('./verify-socket.cjs')
const R = require('./lib/real-app.cjs')
const { REPLY, cleanMachine, walkEnv, answerFolderDialog, showsLine } = require('./lib/first-run-walk.cjs')

// The most Tabs a walk presses looking for one control before it gives up.
const MAX_TABS = 120
const SOCKET = verifySocket('tc-verify-a11y-first-run')
const measure = (row) => console.log(`MEASURE ${JSON.stringify(row)}`)

let app = null
let userData = null
let finished = false
async function finish(code) {
  if (finished) return
  finished = true
  if (app !== null) { try { await app.kill() } catch { /* gone */ } }
  if (userData !== null) R.cleanup(userData, SOCKET)
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${'='.repeat(60)}`)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  process.exit(code ?? (failed.length === 0 ? 0 : 1))
}
const watchdog = setTimeout(() => { ok('fr8.kbd.watchdog the keyboard walk finished inside its five minutes', false, 'timed out'); if (app !== null) console.log(`--- app output (last 60 lines) ---\n${app.out().split('\n').slice(-60).join('\n')}`); void finish(1) }, 5 * 60 * 1000)

const KEYS = { Tab: [9, 'Tab'], Enter: [13, 'Enter'] }
const SHIFT = 8

/* What the focused element is, as a person would describe it: its name, and
   whether it is inside the setup card, the topmost dialog, and visible. */
const FOCUSED = `(() => {
  const e = document.activeElement
  if (!e || e === document.body) return { tag: 'BODY', name: '', inCard: false, inDialog: false, visible: false }
  const name = (e.getAttribute('aria-label') || (e.labels && e.labels[0] ? e.labels[0].innerText : '') || e.innerText || e.getAttribute('placeholder') || e.getAttribute('title') || '').trim().replace(/\\s+/g, ' ').slice(0, 60)
  const r = e.getBoundingClientRect()
  const d = [...document.querySelectorAll('[role=dialog]')]
  const top = d.length > 0 ? d[d.length - 1] : null
  return { tag: e.tagName, name, placeholder: e.getAttribute('placeholder') || '', inCard: !!e.closest('[data-rd-onboarding]'), inDialog: top !== null && top.contains(e), visible: r.width > 0 && r.height > 0 }
})()`

const held = (id, bug, stands, detail) => ok(`${id} HELD: ${bug}`, stands, stands ? detail : 'it passes now: take it off HELD in the change that fixed it')

;(async () => {
  const machine = cleanMachine('a11y-first-run')
  userData = machine.userData
  app = R.launchApp({ userData, socket: SOCKET, args: ['--inspect=0'], env: walkEnv(machine) })
  await app.ready()
  const page = app.page
  await answerFolderDialog(app, machine.repo)

  let keys = 0
  const key = async (k, modifiers = 0) => {
    const [code, name] = KEYS[k]
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code: name, windowsVirtualKeyCode: code, modifiers })
    if (k === 'Enter') await page.send('Input.dispatchKeyEvent', { type: 'char', text: '\r', key: 'Enter', modifiers })
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: name, windowsVirtualKeyCode: code, modifiers })
    keys += 1
    await R.sleep(60)
  }
  const focused = () => page.js(FOCUSED)
  /* Tab until `want(focused)` holds; returns how many Tabs, or null. */
  const tabTo = async (want, max = MAX_TABS) => {
    for (let i = 0; i <= max; i++) {
      const f = await focused()
      if (want(f)) return i
      if (i < max) await key('Tab')
    }
    return null
  }

  // ---- the card opens ---------------------------------------------------
  const card = await R.waitUntil(() => page.js(`!!document.querySelector('[data-rd-onboarding] .rd-onboard__continue')`), 30000, 50)
  ok('fr8.kbd.card.1 a clean profile opens on the setup card', card === true)
  if (card !== true) { await finish(1); return }
  await R.sleep(800) // let mount-time focus (if any) land before reading it
  const start = await focused()
  measure({ id: 'fr8.kbd.start', focused: start })
  held('fr8.kbd.focus.1', 'when the setup card opens, focus is behind it (on the launcher), not in the card', start.inCard !== true, JSON.stringify(start))

  const toCard = await tabTo((f) => f.inCard)
  measure({ id: 'fr8.kbd.tabs-to-card', tabs: toCard })
  ok('fr8.kbd.reach.1 Tab reaches the setup card', toCard !== null, `${toCard} Tabs`)
  held('fr8.kbd.reach.2', 'it takes more than 3 Tabs to reach the card from where focus starts', toCard === null || toCard > 3, `${toCard} Tabs`)

  // ---- focus stays in the card -----------------------------------------
  const seen = []
  let escaped = null
  for (let i = 0; i < 12; i++) { await key('Tab'); const f = await focused(); seen.push(f.name); if (!f.inCard) { escaped = f; break } }
  for (let i = 0; i < 4 && escaped === null; i++) { await key('Tab', SHIFT); const f = await focused(); if (!f.inCard) escaped = f }
  ok('fr8.kbd.trap.1 once in the card, Tab and Shift+Tab stay in it', escaped === null, escaped ? JSON.stringify(escaped) : seen.join(' → '))

  // ---- the card, by keyboard -------------------------------------------
  const invisible = []
  let cardKeys = 0
  let reachedTask = false
  for (let guard = 0; guard < 8; guard++) {
    const stepId = await page.js(`document.querySelector('[data-rd-onboarding]')?.getAttribute('data-step') ?? null`)
    if (stepId === null) break
    const label = stepId === 'task' ? 'Start a task' : 'Continue'
    const before = keys
    const n = await tabTo((f) => { if (f.inCard && !f.visible) invisible.push(f.name); return f.inCard && f.name === label })
    if (n === null) break
    await key('Enter')
    cardKeys += keys - before
    if (stepId === 'task') { reachedTask = true; break }
    await R.waitUntil(() => page.js(`document.querySelector('[data-rd-onboarding]')?.getAttribute('data-step') !== ${JSON.stringify(stepId)}`), 5000, 50)
  }
  measure({ id: 'fr8.kbd.card-keys', keys: cardKeys })
  ok('fr8.kbd.card.2 the setup card is done with Tab and Enter alone, as far as Start a task', reachedTask, `${cardKeys} keys`)
  ok('fr8.kbd.visible.1 everything Tab lands on in the card is on screen', invisible.length === 0, invisible.join(', '))

  // ---- the new-task sheet ----------------------------------------------
  const sheet = await R.waitUntil(() => page.js(`[...document.querySelectorAll('[role=dialog] button')].some((b) => b.innerText.trim().startsWith('Choose'))`), 15000, 50)
  ok('fr8.kbd.sheet.1 Start a task opens the new-task sheet', sheet === true)
  if (sheet !== true) { clearTimeout(watchdog); await finish(1); return }
  const sheetStart = await focused()
  measure({ id: 'fr8.kbd.sheet-start', focused: sheetStart })
  const sheetBefore = keys
  const toChoose = await tabTo((f) => f.inDialog && f.name.startsWith('Choose'))
  if (toChoose !== null) await key('Enter')
  const picked = toChoose !== null && await R.waitUntil(() => page.js(`[...document.querySelectorAll('[role=dialog]')].pop()?.innerText.includes('code/app') ?? false`), 10000, 50)
  ok('fr8.kbd.sheet.2 Tab reaches Choose… and Enter opens the folder dialog (its pick lands in the sheet)', picked === true, `${toChoose} Tabs`)
  const sheetCycle = []
  const toField = await tabTo((f) => { sheetCycle.push(f.name); return f.inDialog && f.tag === 'INPUT' && /what do you want done/i.test(f.placeholder) })
  if (toField !== null) { await page.send('Input.insertText', { text: 'Add a line to the README' }); keys += 1 }
  // Tab, then Shift+Tab, looking for Start task. Where neither reaches it,
  // Enter in the task field is the sheet's own way to start (StartWorkSheet).
  const toStart = await tabTo((f) => { sheetCycle.push(f.name); return f.inDialog && f.name.startsWith('Start task') }, 40)
  let backToStart = null
  if (toStart === null) {
    for (let i = 1; i <= 40 && backToStart === null; i++) { await key('Tab', SHIFT); const f = await focused(); if (f.inDialog && f.name.startsWith('Start task')) backToStart = i }
  }
  measure({ id: 'fr8.kbd.sheet-tab-order', cycle: [...new Set(sheetCycle)] })
  // Forward Tab wraps back to Choose… after the repository field; only
  // Shift+Tab (wrapping backwards from the top) lands on Start task.
  held('fr8.kbd.sheet.4', 'Tab in the new-task sheet never reaches Start task, Cancel or Run tonight (forward Tab wraps after the repository field; only Shift+Tab gets there)',
    toStart === null, JSON.stringify({ cycle: [...new Set(sheetCycle)], shiftTabs: backToStart }))
  if (toStart !== null || backToStart !== null) await key('Enter')
  else if (toField !== null) {
    await tabTo((f) => f.inDialog && f.tag === 'INPUT' && /what do you want done/i.test(f.placeholder), 40)
    await key('Enter')
  }
  measure({ id: 'fr8.kbd.sheet-keys', keys: keys - sheetBefore, toChoose, toField, toStart, backToStart })
  const started = await R.waitUntil(() => page.js(`![...document.querySelectorAll('[role=dialog] button')].some((b) => b.innerText.trim() === 'Start task')`), 10000, 50)
  ok('fr8.kbd.sheet.3 the task is typed and started with the keyboard alone (Start task, or Enter in the field)', toField !== null && started === true, JSON.stringify({ toField, toStart, backToStart }))

  // ---- the reply and the review ----------------------------------------
  const replied = await R.waitUntil(() => page.js(showsLine(REPLY)), 60000, 100)
  ok('fr8.kbd.reply.1 the agent\'s first reply arrives', replied === true)
  const reviewable = replied === true && await R.waitUntil(() => page.js(`[...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Mark reviewed' && !b.disabled)`), 30000, 100)
  let toReview = null
  if (reviewable === true) {
    toReview = await tabTo((f) => f.name === 'Mark reviewed', 200)
    if (toReview !== null) await key('Enter')
  }
  measure({ id: 'fr8.kbd.tabs-to-review', tabs: toReview })
  const reviewed = toReview !== null && await R.waitUntil(() => page.js(`!document.body.innerText.includes('Not reviewed yet')`), 15000, 100)
  ok('fr8.kbd.review.1 Tab reaches Mark reviewed and Enter marks the task reviewed', reviewed === true, `${toReview} Tabs`)
  measure({ id: 'fr8.kbd.keys', keys })

  clearTimeout(watchdog)
  await finish()
})().catch((error) => {
  ok('fr8.kbd.run the keyboard walk ran to its end', false, error.stack)
  if (app !== null) console.log(app.out().split('\n').slice(-40).join('\n'))
  clearTimeout(watchdog)
  void finish(1)
})
