/* Run with: npm run build && npm run verify:first-run:walk
   FR1 (M830). THE FIRST RUN, WALKED AND COUNTED.

   verify:first-run proves what the first-run surfaces SAY, from the pure
   model and static markup. Nothing there proves a new person can get from
   opening the app to a reviewed result, or how long that takes. This does,
   on the real built app (scripts/lib/real-app.cjs says why it must be the
   real composition root):

     a clean profile      a throwaway userData and an empty HOME, so no
                          setting, recent folder or session of anyone's
     a fake CLI           scripts/fixtures/first-run/bin/claude: answers
                          --version and the headless stream-json door with a
                          recorded turn, and makes a one-line edit so the
                          review has a change to show. No network, no account.
     a plain login shell  scripts/fixtures/first-run/shell/login, so the
                          runner's own /etc/profile cannot put a real claude
                          ahead of the fake one
     a fresh repository   one commit, in HOME/code/app

   and walks it as a person would: the setup card until it hands off, the
   new-task sheet (Choose… for the folder, a sentence, Start task), the
   agent's first reply, the review, Mark reviewed.

   WHAT IS COUNTED. A STEP is one act of the person: a press, a typed field,
   a pick in the folder dialog. The walk does not know how many Continues the
   card has; it presses the primary button until the card hands off, so a
   card that grows a step makes the count grow, and the count is pinned. A
   SECOND is time the person spends waiting on the app between acts: the walk
   acts the moment the next control is there, so its wall clock IS that wait.
   Both are printed as MEASURE lines on every run, pass or fail.

   THE ONE ACT DONE FROM OUTSIDE THE WINDOW. Choose… opens the system folder
   dialog, which no page script can press. The walk launches main with its
   Node inspector on (`--inspect=0`) and answers the dialog there with the
   repository, which is exactly what a person's pick returns. It is counted
   as a step, because a person makes it. Nothing else in main is touched.

   Plain node driving a child Electron; it carries ELECTRON_RUN_AS_NODE in its
   package.json command only so verify-all.cjs files it in the serial Electron
   tier (nightly, verify-full.yml), after the build it reads. */
'use strict'
const { existsSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { verifySocket } = require('./verify-socket.cjs')
const R = require('./lib/real-app.cjs')
// The clean machine, the fake CLI, the dialog's answer and the walker are
// shared with verify:hostile (RL3), which walks the same path on bad machines.
const { FAKE_BIN, REPLY, SCOPE, EDIT_LINE, cleanMachine, walkEnv, answerFolderDialog, walker, walkSetup, walkSheet, showsLine } = require('./lib/first-run-walk.cjs')

/* ---- the budgets -------------------------------------------------------
   `steps` is the walk's own count when it was pinned, with NO headroom: a
   longer path is the regression this suite exists to see, and a shorter one
   is good news that re-pins the number down (docs/build-log/M830.md).
   `waitMs` is the person's total wait, launch to reviewed, about 3x the
   measured figure, as verify:reliability's budgets are. */
const BUDGETS = {
  // 11 since M832: the walk starts signed out, as a new person does, and
  // signs in from the card (Sign in, then Back to setup).
  steps: { measured: 11, budget: 11 },
  waitMs: { measured: 2186, budget: 30000 }
}
const SCALE = (() => { const n = Number(process.env.TC_PERF_BUDGET_SCALE); return Number.isFinite(n) && n > 0 ? n : 1 })()

const TASK = 'Add a line to the README'

const SOCKET = verifySocket('tc-verify-first-run')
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
const watchdog = setTimeout(() => { ok('fr-walk.watchdog the walk finished inside its four minutes', false, 'timed out; the last STEP line above says how far it got'); if (app !== null) console.log(`--- app output (last 60 lines) ---\n${app.out().split('\n').slice(-60).join('\n')}`); void finish(1) }, 4 * 60 * 1000)

;(async () => {
  // ---- the clean machine ----------------------------------------------
  const machine = cleanMachine('first-run')
  userData = machine.userData

  ok('fr-walk.fixture.1 the recorded turn the fake CLI replays carries the reply the walk waits for',
    readFileSync(join(R.ROOT, 'scripts/fixtures/agent-session/turn.jsonl'), 'utf8').includes(`"${REPLY}"`))

  const launchedAt = Date.now()
  app = R.launchApp({
    userData, socket: SOCKET, args: ['--inspect=0'],
    // A clean HOME, the plain login shell, the fake CLI first on PATH.
    env: walkEnv(machine)
  })
  await app.ready()
  const page = app.page
  const bootMs = Date.now() - launchedAt
  measure({ id: 'fr-walk.boot', ms: bootMs })

  // The one act outside the window (header): the folder dialog's answer.
  const main = await answerFolderDialog(app, machine.repo)

  const w = walker(page)
  w.waitedMsAtBoot = bootMs

  // ---- setup ----------------------------------------------------------
  const card = await w.wait('the setup card', () => page.js(`!!document.querySelector('[data-rd-onboarding]')`), 30000).catch(() => false)
  ok('fr-walk.setup.1 a clean profile opens on the setup card', card === true)
  if (card !== true) { await finish(1); return }

  // FR1's first fix: the row shows what the CLI printed for --version.
  // M832 (FR2): the clean HOME has no sign-in, so the row says so and its
  // Sign in opens the CLI's own sign-in in a panel; Back to setup checks again.
  let agentsText = ''
  let signedOut = false
  let signedIn = false
  const row = `document.querySelector('[data-rd-onboarding] [data-agent="claude"]')`
  const foundFake = await walkSetup(page, w, join(FAKE_BIN, 'claude'), async () => {
    await w.wait('the agents step to show the CLI\'s version', () => page.js(`(document.querySelector('[data-rd-onboarding]')?.innerText ?? '').includes('2.1.259 (Claude Code)')`), 10000).catch(() => false)
    agentsText = await page.js(`document.querySelector('[data-rd-onboarding]')?.innerText ?? ''`)
    signedOut = await w.wait('the row to say no sign-in was found', () => page.js(`${row}?.getAttribute('data-sign-in') === 'none'`), 10000).catch(() => false)
    if (signedOut !== true) return
    await w.press('Sign in')
    // The fake's sign-in writes its credentials file; that is the panel finishing.
    await w.wait('the sign-in panel to finish', async () => existsSync(join(machine.home, '.claude', '.credentials.json')), 20000).catch(() => false)
    await w.press('Back to setup')
    signedIn = await w.wait('the row to say signed in after Check again', () => page.js(`${row}?.getAttribute('data-sign-in') === 'found'`), 20000).catch(() => false)
  })
  ok('fr-walk.signin.1 a clean profile reads as installed with no sign-in found, and the row\'s Sign in plus Back to setup turns it signed in (FR2)', signedOut === true && signedIn === true, JSON.stringify({ signedOut, signedIn }))
  ok('fr-walk.setup.2 the agents step finds the CLI on the login shell\'s PATH (the fake one) and names its path', foundFake === true)
  ok('fr-walk.setup.3 the agents step shows the version the CLI printed, never "version unknown" for it', agentsText.includes('2.1.259 (Claude Code)') && !agentsText.includes('version unknown'), JSON.stringify(agentsText.slice(0, 400)))

  // ---- the new-task sheet ---------------------------------------------
  // Choose…, the dialog's pick, the sentence, Start task.
  await walkSheet(page, w, TASK, async () => {
    const picked = await w.wait('the chosen folder in the sheet', () => page.js(`${SCOPE}.innerText.includes('code/app')`), 10000).catch(() => false)
    ok('fr-walk.sheet.1 the folder picked in the dialog is the sheet\'s repository', picked === true)
  })
  const startedAt = Date.now()

  // ---- the first reply ------------------------------------------------
  const replied = await w.wait('the agent\'s first reply', () => page.js(showsLine(REPLY)), 60000).catch(() => false)
  const replyMs = Date.now() - startedAt
  measure({ id: 'fr-walk.reply', ms: replyMs })
  ok('fr-walk.reply.1 Start task reaches the agent and its first reply is on screen', replied === true, `${replyMs} ms after Start task`)
  if (replied !== true || process.env.TC_WALK_DUMP === '1') {
    // What the person was looking at, and what the app said, for the log.
    const seen = await Promise.race([page.js(`document.body.innerText.slice(-1500)`), R.sleep(5000).then(() => '(the page did not answer)')])
    console.log(`--- the page, no reply ---\n${seen}\n--- app output (last 60 lines) ---\n${app.out().split('\n').slice(-60).join('\n')}`)
    const mainSays = await Promise.race([main.js(`(() => { const { BrowserWindow, webContents } = require('electron'); return JSON.stringify({ windows: BrowserWindow.getAllWindows().map((w) => ({ url: w.webContents.getURL(), visible: w.isVisible(), crashed: w.webContents.isCrashed(), loading: w.webContents.isLoading(), pid: w.webContents.getOSProcessId() })), contents: webContents.getAllWebContents().map((c) => ({ type: c.getType(), url: c.getURL().slice(0, 120), pid: c.getOSProcessId() })) }) })()`), R.sleep(5000).then(() => '(main did not answer)')])
    console.log(`--- main ---\n${mainSays}`)
    try { console.log(`--- processes ---\n${require('node:child_process').execFileSync('ps', ['-axo', 'pid,ppid,pcpu,rss,state,command'], { encoding: 'utf8' }).split('\n').filter((l) => /Electron|claude|node |tmux|git/.test(l)).map((l) => l.slice(0, 220)).join('\n')}`) } catch (e) { console.log(String(e)) }
  }

  // ---- the review -----------------------------------------------------
  const diff = await w.wait('the review with the agent\'s change', () => page.js(`document.body.innerText.includes(${JSON.stringify(EDIT_LINE)}) && !!(${`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Mark reviewed' && !b.disabled)`})`), 30000).catch(() => false)
  ok('fr-walk.review.1 the review shows the agent\'s edit as a diff, with Mark reviewed', diff === true)
  if (diff === true) {
    await page.js(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Mark reviewed' && !b.disabled).click()`)
    w.step('press Mark reviewed')
    const reviewed = await w.wait('the reviewed state', () => page.js(`!document.body.innerText.includes('Not reviewed yet')`), 15000).catch(() => false)
    ok('fr-walk.review.2 Mark reviewed leaves the task reviewed', reviewed === true)
  }

  // ---- the count --------------------------------------------------------
  const waitMs = bootMs + w.waited()
  measure({ id: 'fr-walk.steps', steps: w.steps.length, acts: w.steps })
  measure({ id: 'fr-walk.wait', ms: waitMs, bootMs, afterBootMs: w.waited() })
  ok(`fr-walk.steps.1 launch to a reviewed result takes at most ${BUDGETS.steps.budget} steps (a longer path is red)`,
    w.steps.length <= BUDGETS.steps.budget, `${w.steps.length} steps`)
  ok(`fr-walk.wait.1 the person waits at most ${(BUDGETS.waitMs.budget * SCALE) / 1000} s on the app in the whole walk`,
    waitMs <= BUDGETS.waitMs.budget * SCALE, `${waitMs} ms`)

  clearTimeout(watchdog)
  await finish()
})().catch((error) => {
  ok('fr-walk.run the walk ran to its end', false, error.stack)
  if (app !== null) console.log(app.out().split('\n').slice(-40).join('\n'))
  clearTimeout(watchdog)
  void finish(1)
})
