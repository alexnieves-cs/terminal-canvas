/* FR1 (M830), shared with RL3 (M862). THE FIRST-RUN WALK'S PARTS.

   verify:first-run:walk walks a clean profile from launch to a reviewed
   result; verify:hostile walks the same path on a machine that is set up
   badly. Both need the same clean machine, the same fake CLI behind the same
   plain login shell, the same answer to the folder dialog and the same way of
   pressing what a person presses, so they live here once.

   A STEP is one act of the person; a WAIT is time spent on the app between
   acts. `walker` keeps both (verify-first-run-walk.cjs's header says why the
   wall clock between acts is the person's wait). */
'use strict'
const { mkdirSync, writeFileSync, realpathSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const R = require('./real-app.cjs')

const FIXTURES = join(R.ROOT, 'scripts', 'fixtures', 'first-run')
const FAKE_BIN = join(FIXTURES, 'bin')
const LOGIN_SHELL = join(FIXTURES, 'shell', 'login')
// The words of the recorded turn the fake CLI replays, and the line it adds.
const REPLY = 'pong'
const EDIT_LINE = 'A line from the fake agent, turn 1.'

/* The page's topmost dialog, or the body: the setup card and the new-task
   sheet are each a dialog, and the launcher behind them has its own Choose…. */
const SCOPE = `(() => { const d = [...document.querySelectorAll('[role=dialog]')]; return d.length > 0 ? d[d.length - 1] : document.body })()`
const findButton = (label) => `[...${SCOPE}.querySelectorAll('button')].find((b) => b.innerText.trim().startsWith(${JSON.stringify(label)}) && !b.disabled)`

/* A clean machine: a throwaway userData, an empty HOME inside it, and a
   repository with one commit. `repoName` is the repository's path under
   HOME; `files` adds that many small files to it before the commit. */
function cleanMachine(tag, opts = {}) {
  const userData = R.scratchUserData(tag)
  const home = join(userData, 'home')
  const repo = join(home, opts.repoName ?? join('code', 'app'))
  mkdirSync(repo, { recursive: true })
  writeFileSync(join(repo, 'README.md'), '# app\n')
  for (let i = 0; i < (opts.files ?? 0); i++) {
    const dir = join(repo, 'src', String(i % 1000))
    if (i < 1000) mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${i}.txt`), `${i}\n`)
  }
  const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'ignore', env: { ...process.env, HOME: home }, maxBuffer: 64 * 1024 * 1024 })
  git('init', '-q'); git('add', '.'); git('-c', 'user.email=walk@example.invalid', '-c', 'user.name=walk', 'commit', '-qm', 'first')
  return { userData, home, repo }
}

/* The env a walk launches with: the clean HOME, the plain login shell, the
   fake CLI first on PATH, and none of the harness switches a person's
   launch never has. `path` replaces the PATH after the fake. */
function walkEnv(machine, extra = {}, path = process.env.PATH) {
  return { HOME: machine.home, SHELL: LOGIN_SHELL, PATH: `${FAKE_BIN}:${path}`, TC_FULL: '', TC_FIXTURE: '', ...extra }
}

/* The one act done outside the window: Choose… opens the system folder
   dialog, which no page script can press. Main's inspector (launch with
   `args: ['--inspect=0']`) answers it with the folder, which is what a
   person's pick returns. */
async function answerFolderDialog(app, folder) {
  const main = await R.attachMain(app)
  await main.js(`(() => { require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(realpathSync(folder))}] }); return true })()`)
  return main
}

/* A walk records every act and every wait: `press` and `type` wait for their
   control (the wait is the app's), then act (the step is the person's). */
function walker(page) {
  const steps = []
  let waitedMs = 0
  const wait = async (what, fn, ms = 30000) => {
    const t = Date.now()
    // One probe that never answers (a renderer stuck in a long task) must
    // not hold the walk past its own limit: it reads as "not yet".
    const probe = () => Promise.race([fn(), R.sleep(5000).then(() => false)])
    const v = await R.waitUntil(probe, ms, 50)
    waitedMs += Date.now() - t
    if (!v) throw new Error(`waited ${ms} ms for ${what}`)
    return v
  }
  const step = (act) => { steps.push(act); console.log(`STEP ${steps.length} ${act}`) }
  return {
    steps,
    waited: () => waitedMs,
    wait,
    step,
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
    }
  }
}

/* The setup card, pressed until it hands off. Returns whether the agents step
   named `agentPath` (the CLI the doctor found), or null when the card never
   reached that step. The walk does not know how many steps the card has, so
   a card that grows one makes the count grow. */
async function walkSetup(page, w, agentPath) {
  let found = null
  for (let guard = 0; guard < 8; guard++) {
    const stepId = await page.js(`document.querySelector('[data-rd-onboarding]')?.getAttribute('data-step') ?? null`)
    if (stepId === 'agents' && agentPath !== undefined) {
      // The doctor runs at boot; the row names the path once its report lands.
      found = await w.wait('the agents step to find the CLI', () => page.js(`(document.querySelector('[data-rd-onboarding]')?.innerText ?? '').includes(${JSON.stringify(agentPath)})`), 20000).catch(() => false)
    }
    if (stepId === 'task') { await w.press('Start a task'); break }
    await w.press('Continue')
  }
  return found
}

/* The new-task sheet: Choose…, the dialog's pick, the sentence, Start task.
   `afterPick` runs between the pick and the sentence, for a check on it. */
async function walkSheet(page, w, task, afterPick = async () => {}) {
  await w.press('Choose…')
  w.step('pick the repository in the folder dialog')
  await afterPick()
  await w.type('input[placeholder="what do you want done?"]', task)
  await w.press('Start task')
}

/* Whether the page shows `text` as a line of its own (the agent's reply). */
const showsLine = (text) => `document.body.innerText.split('\\n').some((line) => line.trim() === ${JSON.stringify(text)})`


/* Where a page's main thread is, when it stops answering: pause it through
   the debugger (V8 interrupts running script for this) and read the stack.
   For the log only. The debugger must be ENABLED before the page sticks
   (armDebugger), since a busy page answers no new domain; this only pauses,
   reads and resumes. */
async function armDebugger(page) {
  await page.send('Debugger.enable')
}
async function stuckStack(page, ms = 8000) {
  let off = () => {}
  const paused = new Promise((resolve) => { off = page.onEvent((m) => { if (m.method === 'Debugger.paused') resolve(m.params) }) })
  try {
    void page.send('Debugger.pause').catch(() => {})
    const p = await Promise.race([paused, R.sleep(ms).then(() => null)])
    if (p === null) return '(the debugger could not pause the page either)'
    return p.callFrames.slice(0, 25).map((f) => `  at ${f.functionName || '(anonymous)'} ${f.url.split('/').slice(-2).join('/')}:${f.location.lineNumber + 1}:${f.location.columnNumber + 1}`).join('\n')
  } finally {
    off()
    void page.send('Debugger.resume').catch(() => {})
  }
}

module.exports = { stuckStack, armDebugger, FIXTURES, FAKE_BIN, LOGIN_SHELL, REPLY, EDIT_LINE, SCOPE, findButton, cleanMachine, walkEnv, answerFolderDialog, walker, walkSetup, walkSheet, showsLine }
