/* M704 in the running app: a terminal that prints an OSC 9 notification
   shows under Needs you on the Command page, and the page's keys work there.
   Run with: npm run build && npm run app-command:live

   Not a verify: suite, as soak is not: it needs a built app and a display,
   and the gate (verify-all) runs every verify: script.

   Launches the BUILT app the way verify:soak does (scripts/lib/real-app.cjs:
   a throwaway userData, TC_ALLOW_MULTI, DevTools on a free port) and drives
   it from outside. The tmux socket's name is longer than a Unix socket path
   may be, so tmux's server cannot start and the app falls back to the direct
   backend, as it does on a machine without tmux: tmux does not pass OSC 9, 99, 777 or 9;4
   through to the pane's reader, so on tmux this feature reads nothing (see
   the M704 notes). Keys go in through DevTools' Input domain, the way a
   keyboard's do.

   Linux, headless: unset ELECTRON_RUN_AS_NODE; xvfb-run -a -s "-screen 0
   1700x1100x24" npm run app-command:live. Set TC_APPCMD_SHOTS to a
   folder to keep the two screenshots (Needs you with two asks; after one
   is answered). */
'use strict'
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const RA = require('./lib/real-app.cjs')
const { ok, results } = require('./lib/checks.cjs').createChecks()

/* Over the ~104-byte sun_path cap on every platform: start-server fails. */
const NO_TMUX = 'appcmd-' + 'x'.repeat(120)
const META = 4
const SHIFT = 8

async function key(app, k, code, modifiers = 0, vk = 0) {
  const base = { modifiers, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }
  await app.page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await app.page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}
const commandKey = (app) => key(app, 'K', 'KeyK', META | SHIFT, 75)
const cmdEnter = (app) => key(app, 'Enter', 'Enter', META, 13)
const cmdBracket = (app) => key(app, ']', 'BracketRight', META, 221)
const space = (app) => key(app, ' ', 'Space', 0, 32)

async function shot(app, name) {
  const dir = process.env.TC_APPCMD_SHOTS
  if (!dir) return null
  mkdirSync(dir, { recursive: true })
  const { data } = await app.page.send('Page.captureScreenshot', { format: 'png' })
  const file = join(dir, name)
  writeFileSync(file, Buffer.from(data, 'base64'))
  return file
}

const write = (app, id, data) => app.js(`window.canvas.pty.write({ panelId: ${JSON.stringify(id)}, data: ${JSON.stringify(data)} }).then(() => true)`)
const wantsYou = (app, id) => app.js(`!!document.querySelector('.panel[data-panel-id=${JSON.stringify(id)}].panel--agent-wants-you')`)
const onPage = (app) => app.js(`!!document.querySelector('[data-command-host]')`)
const laneOf = (app, id) => app.js(`(() => { const c = document.querySelector('[data-command-card=${JSON.stringify(id)}]'); return c ? c.closest('[data-command-lane]')?.getAttribute('data-command-lane') ?? null : null })()`)
const focusedCard = (app) => app.js(`document.querySelector('[data-command-card][data-focus="true"]')?.getAttribute('data-command-card') ?? null`)

async function main() {
  const userData = RA.scratchUserData('appcmd')
  const app = RA.launchApp({ userData, socket: NO_TMUX })
  let shots = []
  try {
    await app.ready()
    await app.page.send('Page.enable')
    const backend = (/backend=(\w+)/.exec(app.out()) || [])[1] ?? null
    ok('appcmd.live.backend the app is on the direct backend (tmux would swallow the OSC)', backend === 'direct', String(backend))

    const [a, b, c] = await RA.openPanels(app, 3)
    // printf's own escapes, so the line the shell echoes holds no ESC byte:
    // only printf's output does.
    await write(app, a, `printf '\\033]9;Approve the deploy to staging?\\007'\n`)
    const aWants = await RA.waitUntil(() => wantsYou(app, a), 20000, 100)
    await write(app, b, `printf '\\033]777;notify;Aider;Run the migration now?\\033\\\\'\n`)
    const bWants = await RA.waitUntil(() => wantsYou(app, b), 20000, 100)
    await write(app, c, `printf '\\033]9;4;1;40\\007'; sleep 600\n`)
    await RA.sleep(400)
    ok('appcmd.live.osc a terminal printing OSC 9, and one printing OSC 777, each want you on the canvas', aWants && bWants, JSON.stringify({ aWants, bWants }))

    await commandKey(app)
    const opened = await RA.waitUntil(() => onPage(app), 10000, 50)
    const lanes = { a: await laneOf(app, a), b: await laneOf(app, b), c: await laneOf(app, c) }
    const order = await app.js(`[...document.querySelectorAll('[data-command-lane]')].map((e) => e.getAttribute('data-command-lane')).join()`)
    const needsText = await app.js(`document.querySelector('[data-command-lane="needs"]')?.innerText ?? ''`)
    ok('appcmd.live.needs ⌘⇧K opens Command; the OSC 9 and OSC 777 panels are under Needs you with their own words, the 9;4 one under Working, the lanes in command-lanes order',
      opened && lanes.a === 'needs' && lanes.b === 'needs' && lanes.c === 'working' && order === 'needs,review,working,queued' &&
        /Approve the deploy to staging\?/.test(needsText) && /Run the migration now\?/.test(needsText),
      JSON.stringify({ opened, lanes, order, needsText: needsText.slice(0, 300) }))
    const money = await app.js(`/\\$|\\btokens?\\b|\\bcost\\b/i.test(document.querySelector('[data-command-host]')?.innerText ?? '$')`)
    ok('appcmd.live.words the page shows no $, token or cost', money === false, String(money))

    // ⌘] walks the asks and wraps; Space peeks.
    const first = await focusedCard(app)
    await cmdBracket(app)
    const second = await RA.waitUntil(async () => { const f = await focusedCard(app); return f !== first ? f : false }, 3000, 50)
    await cmdBracket(app)
    const wrapped = await RA.waitUntil(async () => (await focusedCard(app)) === first, 3000, 50)
    await space(app)
    const peeked = await RA.waitUntil(() => app.js(`document.querySelector('[data-command-peek]')?.getAttribute('data-command-peek') ?? false`), 3000, 50)
    ok('appcmd.live.keys focus starts on the oldest ask (the OSC 9 panel), ⌘] moves to the next and wraps back, Space peeks at the card in focus',
      first === a && second === b && wrapped && peeked === a, JSON.stringify({ first, second, wrapped, peeked }))
    await space(app)
    shots.push(await shot(app, 'app-command-needs.png'))

    // ⌘↵ on a terminal's ask: Open, which goes to the panel and focuses it,
    // and looking at it is reading it (main's acknowledge).
    await cmdEnter(app)
    const left = await RA.waitUntil(async () => !(await onPage(app)), 5000, 50)
    const answered = await RA.waitUntil(async () => !(await wantsYou(app, a)), 8000, 100)
    const focusedPanel = await app.js(`document.activeElement?.closest('[data-panel-id]')?.getAttribute('data-panel-id') ?? null`)
    await commandKey(app)
    await RA.waitUntil(() => onPage(app), 10000, 50)
    await RA.sleep(300)
    const after = { a: await laneOf(app, a), b: await laneOf(app, b) }
    ok('appcmd.live.answer ⌘↵ on the terminal ask leaves for the canvas with that panel focused, it stops wanting you, and back on Command only the OSC 777 ask is under Needs you',
      left && answered && focusedPanel === a && after.a !== 'needs' && after.b === 'needs', JSON.stringify({ left, answered, focusedPanel, after }))
    shots.push(await shot(app, 'app-command-answered.png'))
  } catch (e) {
    ok('appcmd.live.run the live check ran to the end', false, String(e && e.stack || e))
  } finally {
    await app.quit()
    RA.cleanup(userData, NO_TMUX)
  }
  shots = shots.filter(Boolean)
  if (shots.length) console.log(`screenshots: ${shots.join(' ')}`)
  const failed = results.filter((r) => !r.pass)
  console.log('\n' + '='.repeat(60))
  console.log(`${results.length - failed.length}/${results.length} passed`)
  if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
  if (failed.length) console.log(app.out().split('\n').filter((l) => /error|Error|\[pty\]|\[startup\]/.test(l)).slice(-15).join('\n'))
  process.exit(failed.length ? 1 : 0)
}
main().catch((e) => { console.error(e); process.exit(1) })
