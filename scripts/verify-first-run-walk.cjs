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
   agent's first reply, the review, Mark reviewed. Then (WF2, M858) on to a
   pull request against a bare origin in HOME: Open pull request… on a
   machine where git has no name and gh is signed out, each refusal's
   command run as the person would, until the request opens.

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
const { execFileSync } = require('node:child_process')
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
  waitMs: { measured: 2186, budget: 30000 },
  // M858 (WF2): reviewed to an open request on a fresh machine. Three
  // rounds of Open pull request… + Push and open, with git config and
  // gh auth login run in a terminal between them. A machine that already
  // has both takes two.
  prSteps: { measured: 8, budget: 8 }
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
  const machine = cleanMachine('first-run', { remote: true })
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

    // M923. The page a person is only reading. It once stored a new copy of the same checks on
    // every render, so it redrew itself for ever: nothing looked wrong, and everything else in
    // the window waited for it. Measured as the share of time the page's one thread is busy.
    await R.sleep(4000)
    await page.send('Performance.enable')
    const busyNow = async () => { const { metrics } = await page.send('Performance.getMetrics'); const at = (n) => metrics.find((m) => m.name === n).value; return { task: at('TaskDuration'), clock: at('Timestamp') } }
    const from = await busyNow()
    await R.sleep(3000)
    const to = await busyNow()
    await page.send('Performance.disable')
    const share = (to.task - from.task) / (to.clock - from.clock)
    measure({ id: 'fr-walk.quiet', busyShare: Number(share.toFixed(3)) })
    ok('fr-walk.quiet.1 a reviewed task page nobody touches leaves the window idle: its thread is busy for less than half of the time', share < 0.5, `busy ${Math.round(share * 100)}% of ${Math.round((to.clock - from.clock) * 1000)} ms`)
  }

  // ---- the count to a reviewed result ---------------------------------
  // Taken HERE, before the pull request: the reviewed result keeps its own
  // budget, and the request's acts are counted apart below.
  const reviewedSteps = w.steps.slice()
  const waitMs = bootMs + w.waited()
  measure({ id: 'fr-walk.steps', steps: reviewedSteps.length, acts: reviewedSteps })
  measure({ id: 'fr-walk.wait', ms: waitMs, bootMs, afterBootMs: w.waited() })
  ok(`fr-walk.steps.1 launch to a reviewed result takes at most ${BUDGETS.steps.budget} steps (a longer path is red)`,
    reviewedSteps.length <= BUDGETS.steps.budget, `${reviewedSteps.length} steps`)
  ok(`fr-walk.wait.1 the person waits at most ${(BUDGETS.waitMs.budget * SCALE) / 1000} s on the app in the whole walk`,
    waitMs <= BUDGETS.waitMs.budget * SCALE, `${waitMs} ms`)

  // ---- the pull request (WF2, M858) --------------------------------------
  // The loop ends at a request, not at a reviewed diff. The clean machine is
  // a fresh one in two more ways that matter here: git has no name to commit
  // under, and gh (the fake, scripts/fixtures/first-run/bin/gh) is installed
  // but signed out. Each refusal must name the command that clears it; the
  // walk runs that command the way a person would, in a terminal, and counts
  // it as a step.
  if (diff === true) {
    const prStart = w.steps.length
    const waitedBefore = w.waited()
    const sh = (cmd, ...args) => execFileSync(cmd, args, { cwd: machine.home, encoding: 'utf8', env: { ...process.env, HOME: machine.home, PATH: `${FAKE_BIN}:${process.env.PATH}` } })
    const pressAt = async (sel, label) => {
      await w.wait(`the ${label} button`, () => page.js(`!!document.querySelector(${JSON.stringify(sel)}) && !document.querySelector(${JSON.stringify(sel)}).disabled`), 20000)
      await page.js(`document.querySelector(${JSON.stringify(sel)}).click()`)
      w.step(`press ${label}`)
    }
    const outcomeNow = () => page.js(`(() => { const o = document.querySelector('[data-focus-publish-outcome]'); return o === null ? false : { kind: o.getAttribute('data-focus-publish-outcome'), text: o.innerText } })()`)
    const plans = []
    const publishOnce = async () => {
      await pressAt('[data-focus-publish]', 'Open pull request…')
      plans.push(await w.wait('the pull request plan', () => page.js(`document.querySelector('[data-focus-publish-armed]')?.innerText ?? false`), 20000))
      await pressAt('[data-focus-publish-confirm]', 'Push and open')
      return w.wait('the pull request outcome', outcomeNow, 60000)
    }
    const branches = () => sh('git', '--git-dir', machine.remote, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').filter((l) => l !== '')
    const base = sh('git', '-C', machine.repo, 'rev-parse', '--abbrev-ref', 'HEAD').trim()

    try {
      // 1. No git identity: refused before anything is written, naming the fix.
      const first = await publishOnce()
      ok('fr-walk.pr.1 the first Open pull request on a fresh machine is refused because git has no name, in words that name git config --global, and nothing reaches the remote',
        first.kind === 'not-opened' && /git config --global user\.name/.test(first.text) && branches().length === 1,
        JSON.stringify({ first, plan: plans[0], branches: branches() }))
      sh('git', 'config', '--global', 'user.name', 'Walk Person')
      sh('git', 'config', '--global', 'user.email', 'walk@example.invalid')
      w.step('run git config --global user.name and user.email in a terminal')

      // 2. gh signed out: the push lands, and the answer names gh auth login.
      const second = await publishOnce()
      const pushedBranch = branches().find((b) => b !== base)
      const landed = pushedBranch === undefined ? '' : sh('git', '--git-dir', machine.remote, 'show', `${pushedBranch}:README.md`)
      const subject = pushedBranch === undefined ? '' : sh('git', '--git-dir', machine.remote, 'log', '-1', '--format=%s', pushedBranch).trim()
      ok('fr-walk.pr.2 with gh signed out the reviewed change is committed under the task\'s title and pushed to the remote, and the answer names gh auth login with no request opened',
        second.kind === 'not-opened' && /gh auth login/.test(second.text) && /no pull request was opened/.test(second.text) &&
          landed.includes(EDIT_LINE) && subject === TASK,
        JSON.stringify({ second, plan: plans[1], pushedBranch, subject }))
      sh('gh', 'auth', 'login')
      w.step('run gh auth login in a terminal')

      // 3. Signed in: the request opens, its body written from the evidence.
      const third = await publishOnce()
      const recordPath = join(machine.home, 'gh-pr-create.json')
      const record = existsSync(recordPath) ? JSON.parse(readFileSync(recordPath, 'utf8')) : null
      ok('fr-walk.pr.3 with gh signed in Open pull request opens the request from the pushed branch into the repository\'s branch, and the person sees its address',
        third.kind === 'opened' && third.text.includes('https://github.com/walk/app/pull/1') && record !== null &&
          record.head === pushedBranch && record.base === base && record.title === TASK,
        JSON.stringify({ third, plan: plans[2], record }))
      ok('fr-walk.pr.4 the request\'s body is the task\'s evidence: where it came from, the files reviewed on the canvas, and that no check was witnessed',
        record !== null && /Opened from a Terminal Canvas task\./.test(record.body) && /Reviewed 1 file on the canvas\./.test(record.body) &&
          /No check was witnessed by the canvas/.test(record.body) && !/Dispatched from the Terminal Canvas board/.test(record.body),
        JSON.stringify(record && record.body))
    } catch (e) {
      ok('fr-walk.pr.1 the walk reached a pull request', false, `${String(e && e.message)}; ${JSON.stringify({ plans, outcome: await outcomeNow().catch(() => null) })}`)
    }
    const prSteps = w.steps.slice(prStart)
    measure({ id: 'fr-walk.pr-steps', steps: prSteps.length, acts: prSteps, waitMs: w.waited() - waitedBefore })
    ok(`fr-walk.pr-steps.1 a reviewed result to an open request on a fresh machine takes at most ${BUDGETS.prSteps.budget} steps (two of them in a terminal)`,
      prSteps.length <= BUDGETS.prSteps.budget, `${prSteps.length} steps`)
  }

  clearTimeout(watchdog)
  await finish()
})().catch((error) => {
  ok('fr-walk.run the walk ran to its end', false, error.stack)
  if (app !== null) console.log(app.out().split('\n').slice(-40).join('\n'))
  clearTimeout(watchdog)
  void finish(1)
})
