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
const { mkdirSync, writeFileSync, readFileSync, realpathSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { verifySocket } = require('./verify-socket.cjs')
const R = require('./lib/real-app.cjs')

/* ---- the budgets -------------------------------------------------------
   `steps` is the walk's own count when it was pinned, with NO headroom: a
   longer path is the regression this suite exists to see, and a shorter one
   is good news that re-pins the number down (docs/build-log/M830.md).
   `waitMs` is the person's total wait, launch to reviewed, about 3x the
   measured figure, as verify:reliability's budgets are. */
const BUDGETS = {
  steps: { measured: 9, budget: 9 },
  waitMs: { measured: 2186, budget: 30000 }
}
const SCALE = (() => { const n = Number(process.env.TC_PERF_BUDGET_SCALE); return Number.isFinite(n) && n > 0 ? n : 1 })()

const FIXTURES = join(R.ROOT, 'scripts', 'fixtures', 'first-run')
const FAKE_BIN = join(FIXTURES, 'bin')
const LOGIN_SHELL = join(FIXTURES, 'shell', 'login')
// The words of the recorded turn the fake CLI replays: the agent's first reply.
const REPLY = 'pong'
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
const watchdog = setTimeout(() => { ok('fr-walk.watchdog the walk finished inside its four minutes', false, 'timed out; the last STEP line above says how far it got'); void finish(1) }, 4 * 60 * 1000)

/* The page's topmost dialog, or the body: the setup card and the new-task
   sheet are each a dialog, and the launcher behind them has its own Choose…. */
const SCOPE = `(() => { const d = [...document.querySelectorAll('[role=dialog]')]; return d.length > 0 ? d[d.length - 1] : document.body })()`
const findButton = (label) => `[...${SCOPE}.querySelectorAll('button')].find((b) => b.innerText.trim().startsWith(${JSON.stringify(label)}) && !b.disabled)`

/* A walk records every act and every wait. `act` waits for its control (the
   wait is the app's), then performs the act (the step is the person's). */
function walker(page) {
  const steps = []
  let waitedMs = 0
  const wait = async (what, fn, ms = 30000) => {
    const t = Date.now()
    const v = await R.waitUntil(fn, ms, 50)
    waitedMs += Date.now() - t
    if (!v) throw new Error(`waited ${ms} ms for ${what}`)
    return v
  }
  const step = (act) => { steps.push(act); console.log(`STEP ${steps.length} ${act}`) }
  return {
    steps,
    waited: () => waitedMs,
    wait,
    async press(label) {
      await wait(`a "${label}" button`, () => page.js(`!!(${findButton(label)})`))
      await page.js(`(${findButton(label)}).click()`)
      step(`press ${label}`)
    },
    async type(selector, text) {
      await wait(`the field ${selector}`, () => page.js(`!!${SCOPE}.querySelector(${JSON.stringify(selector)})`))
      // The native setter, then an input event: what React reads from a keystroke.
      await page.js(`(() => { const i = ${SCOPE}.querySelector(${JSON.stringify(selector)}); i.focus()
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(text)})
        i.dispatchEvent(new Event('input', { bubbles: true })) })()`)
      step(`type "${text}"`)
    },
    step
  }
}

;(async () => {
  // ---- the clean machine ----------------------------------------------
  userData = R.scratchUserData('first-run')
  const home = join(userData, 'home')
  const repo = join(home, 'code', 'app')
  mkdirSync(repo, { recursive: true })
  writeFileSync(join(repo, 'README.md'), '# app\n')
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'ignore', env: { ...process.env, HOME: home } })
  git('init', '-q'); git('add', '.'); git('-c', 'user.email=walk@example.invalid', '-c', 'user.name=walk', 'commit', '-qm', 'first')

  ok('fr-walk.fixture.1 the recorded turn the fake CLI replays carries the reply the walk waits for',
    readFileSync(join(R.ROOT, 'scripts/fixtures/agent-session/turn.jsonl'), 'utf8').includes(`"${REPLY}"`))

  const launchedAt = Date.now()
  app = R.launchApp({
    userData, socket: SOCKET, args: ['--inspect=0'],
    env: { HOME: home, SHELL: LOGIN_SHELL, PATH: `${FAKE_BIN}:${process.env.PATH}`, TC_FULL: '', TC_FIXTURE: '' }
  })
  await app.ready()
  const page = app.page
  const bootMs = Date.now() - launchedAt
  measure({ id: 'fr-walk.boot', ms: bootMs })

  // The one act outside the window (header): the folder dialog's answer.
  const main = await R.attachMain(app)
  await main.js(`(() => { require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(realpathSync(repo))}] }); return true })()`)

  const w = walker(page)
  w.waitedMsAtBoot = bootMs

  // ---- setup ----------------------------------------------------------
  const card = await w.wait('the setup card', () => page.js(`!!document.querySelector('[data-rd-onboarding]')`), 30000).catch(() => false)
  ok('fr-walk.setup.1 a clean profile opens on the setup card', card === true)
  if (card !== true) { await finish(1); return }

  let foundFake = false
  for (let guard = 0; guard < 8; guard++) {
    const stepId = await page.js(`document.querySelector('[data-rd-onboarding]')?.getAttribute('data-step') ?? null`)
    if (stepId === 'agents') {
      // The doctor runs at boot; the row says found once its report lands.
      foundFake = await w.wait('the agents step to find Claude Code', () => page.js(`(document.querySelector('[data-rd-onboarding]')?.innerText ?? '').includes(${JSON.stringify(join(FAKE_BIN, 'claude'))})`), 20000).catch(() => false)
    }
    if (stepId === 'task') { await w.press('Start a task'); break }
    await w.press('Continue')
  }
  ok('fr-walk.setup.2 the agents step finds the CLI on the login shell\'s PATH (the fake one) and names its path', foundFake === true)

  // ---- the new-task sheet ---------------------------------------------
  await w.press('Choose…')
  w.step('pick the repository in the folder dialog')
  const picked = await w.wait('the chosen folder in the sheet', () => page.js(`${SCOPE}.innerText.includes('code/app')`), 10000).catch(() => false)
  ok('fr-walk.sheet.1 the folder picked in the dialog is the sheet\'s repository', picked === true)
  await w.type('input[placeholder="what do you want done?"]', TASK)
  await w.press('Start task')
  const startedAt = Date.now()

  // ---- the first reply ------------------------------------------------
  const replied = await w.wait('the agent\'s first reply', () => page.js(`document.body.innerText.split('\\n').some((line) => line.trim() === ${JSON.stringify(REPLY)})`), 60000).catch(() => false)
  const replyMs = Date.now() - startedAt
  measure({ id: 'fr-walk.reply', ms: replyMs })
  ok('fr-walk.reply.1 Start task reaches the agent and its first reply is on screen', replied === true, `${replyMs} ms after Start task`)

  // ---- the review -----------------------------------------------------
  const diff = await w.wait('the review with the agent\'s change', () => page.js(`document.body.innerText.includes('A line from the fake agent, turn 1.') && !!(${`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Mark reviewed' && !b.disabled)`})`), 30000).catch(() => false)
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
