/* M702 — verify:app-kits:electron. THE REAL APP, WITH A KIT PANEL IN IT.

   Launches the built app (scripts/lib/real-app.cjs: out/main/index.js, a
   scratch --user-data-dir, a scratch tmux socket, TC_ALLOW_MULTI) and drives
   it from outside: the control socket for `tc kit`, DevTools for the DOM.

   Needs `npm run build` first. It runs scripts/build-studio.cjs itself (the
   kit files come from out/web/studio/kits), because verify:all's build wave
   is `npm run build` alone. Declared like verify:reliability, so the
   runner puts it in the serial Electron tier after the build. On Linux,
   where that Mac binary path does not exist, run it with node under a
   display:
     unset ELECTRON_RUN_AS_NODE; xvfb-run -a -s "-screen 0 1700x1100x24" node scripts/verify-app-kits-electron.cjs

   A fourth distortion beside real-app.cjs's three: where node-pty's native
   module does not load (no Linux prebuild here), scripts/lib/pty-stub.cjs
   stands in, so a terminal has no shell. No check here opens a terminal.

   The scratch userData starts with chart and shader turned on in
   kit-switches.json: the test's own setup, standing in for the person's
   Turn on, which this suite can't press for them through the socket (that
   refusal is appkit.e2e.2).

   With TC_APPKITS_SHOTS=<dir>, two screenshots are written there:
   app-kits-review-sheet.png and app-kits-canvas.png. */
'use strict'
const { existsSync, writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')
const R = require('./lib/real-app.cjs')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { summary } = require('./lib/studio-load.cjs')

const ROOT = R.ROOT
const SHOTS = process.env.TC_APPKITS_SHOTS
const STUB = join(__dirname, 'lib', 'pty-stub.cjs')

function seed(userData, enabled) {
  mkdirSync(userData, { recursive: true })
  writeFileSync(join(userData, 'kit-switches.json'), JSON.stringify({ enabled, granted: Object.fromEntries(enabled.map((n) => [n, n === 'shader' ? ['gpu-heavy'] : []])) }))
}

async function shot(app, name) {
  if (!SHOTS) return null
  mkdirSync(SHOTS, { recursive: true })
  const r = await app.page.send('Page.captureScreenshot', { format: 'png' })
  const file = join(SHOTS, name)
  writeFileSync(file, Buffer.from(r.data, 'base64'))
  return file
}

const kitState = (app, id) => app.js(`(document.querySelector('[data-kit-node][data-kit-panel="${id}"]') || document.querySelector('[data-kit-node]'))?.getAttribute('data-kit-state') ?? null`)

async function launch(userData, socket) {
  const app = R.launchApp({ userData, socket, env: { NODE_OPTIONS: `--require ${STUB}` } })
  await app.ready()
  await app.page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false }).catch(() => {})
  // A scratch userData is a first launch: leave the setup card the way a
  // person can, by its own Skip setup button.
  await R.waitUntil(() => app.js(`!!document.querySelector('[data-onboard-skip]')`), 4000, 100)
  await app.js(`document.querySelector('[data-onboard-skip]')?.click(), true`)
  // And the first-launch splash: it holds the first key to skip itself, so
  // a test's Escape would only skip it. A person's key press skips it.
  if (!(await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 4000, 100))) {
    await app.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 })
    await app.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 })
    await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 4000, 100)
  }
  // The first-canvas tour card, by its own Skip tour button.
  await app.js(`document.querySelector('[data-guide-skip]')?.click(), true`)
  return app
}

async function main() {
  if (!existsSync(join(ROOT, 'out', 'main', 'index.js'))) throw new Error('no out/main/index.js: run npm run build first')
  // verify:all's build wave runs `npm run build` only, so this suite builds the
  // Studio's kits itself, every time, the way kit:try does: never a stale kit.
  const b = require('node:child_process').spawnSync(process.execPath, [join(ROOT, 'scripts', 'build-studio.cjs')], { cwd: ROOT, encoding: 'utf8' })
  if (b.status !== 0) throw new Error(`the Studio build failed: ${(b.stderr || b.stdout || '').trim().split('\n').slice(-5).join(' | ')}`)
  if (!existsSync(join(ROOT, 'out', 'web', 'studio', 'kits', 'chart', 'panel.html'))) throw new Error('the Studio build wrote no kits')
  const userData = R.scratchUserData('app-kits')
  const socket = join(userData, 'tmux.sock')
  seed(userData, ['chart', 'shader', 'crash-test'])
  let app = await launch(userData, socket)
  try {
    // appkit.e2e.1 — the socket lists every kit, on and off, with its commands.
    const list = await app.control({ verb: 'kit', op: 'list' })
    const chart = (list.kits ?? []).find((k) => k.name === 'chart')
    const scene = (list.kits ?? []).find((k) => k.name === 'scene')
    ok('appkit.e2e.1 tc kit list over the socket names every built kit with its switch and commands (chart on, scene off)',
      list.ok === true && chart?.on === true && scene?.on === false && (chart?.verbs ?? []).includes('tc chart label'),
      JSON.stringify(list).slice(0, 400))

    // appkit.e2e.2 — on and off are refused by name; on opens the review sheet focused on that kit.
    const on = await app.control({ verb: 'kit', op: 'on', name: 'scene' })
    const off = await app.control({ verb: 'kit', op: 'off', name: 'chart' })
    const sheetOpen = await R.waitUntil(() => app.js(`!!document.querySelector('[data-kits-sheet] [data-kits-detail="scene"]')`), 5000, 100)
    const after = await app.control({ verb: 'kit', op: 'list' })
    ok('appkit.e2e.2 the socket refuses tc kit on and tc kit off, changes no switch, and on opens that kit\'s review sheet',
      on.ok === false && /yours/.test(on.error ?? '') && off.ok === false && sheetOpen &&
        (after.kits ?? []).find((k) => k.name === 'scene')?.on === false && (after.kits ?? []).find((k) => k.name === 'chart')?.on === true,
      JSON.stringify({ on, off, sheetOpen }))
    // Let the sheet's fade-in finish before the picture.
    await R.waitUntil(() => app.js(`(document.querySelector('[data-kits-sheet]')?.getAnimations() ?? []).every((a) => a.playState !== 'running')`), 2000, 50)
    await R.sleep(300)
    const reviewShot = await shot(app, 'app-kits-review-sheet.png')
    // A real key through DevTools: the app stops a page-made (untrusted) key
    // event before any of its own handlers sees it.
    await app.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await app.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    const escClosed = await R.waitUntil(() => app.js(`!document.querySelector('[data-kits-sheet]')`), 3000, 100)
    ok('appkit.e2e.2b Escape closes the Kits sheet', escClosed === true, JSON.stringify({ escClosed, focus: await app.js(`document.activeElement?.className ?? null`) }))

    // appkit.e2e.3 — tc kit add chart: a panel, its frame sandboxed, running inside the ready deadline.
    const addOff = await app.control({ verb: 'kit', op: 'add', name: 'scene' })
    const add = await app.control({ verb: 'kit', op: 'add', name: 'chart' })
    const running = await R.waitUntil(async () => (await app.js(`document.querySelector('[data-kit-node][data-kit-name="chart"]')?.getAttribute('data-kit-state') ?? null`)) === 'running', 15000, 150)
    const frame = await app.js(`(() => { const f = document.querySelector('[data-kit-node][data-kit-name="chart"] iframe'); return f ? { sandbox: f.getAttribute('sandbox'), allow: f.getAttribute('allow'), src: f.getAttribute('src') } : null })()`)
    ok('appkit.e2e.3 tc kit add chart puts a Chart panel on the canvas whose frame is sandbox="allow-scripts" from the shared kit site tc-kit://shared.kits/chart/ and reaches ready; an off kit is refused',
      add.ok === true && add.id === 'chart' && running && frame?.sandbox === 'allow-scripts' && /^tc-kit:\/\/shared\.kits\/chart\/panel\.html\?i=chart$/.test(frame?.src ?? '') &&
        /camera 'none'/.test(frame?.allow ?? '') && addOff.ok === false,
      JSON.stringify({ add, addOff, running, frame }))

    // appkit.e2e.4 — a kit verb answers through the socket within 2 s.
    const t0 = Date.now()
    const verb = await app.control({ verb: 'kit', op: 'verb', space: 'chart', name: 'label', words: ['a', 'cpu'] })
    const bad = await app.control({ verb: 'kit', op: 'verb', space: 'chart', name: 'explode', words: [] })
    ok('appkit.e2e.4 tc chart label a cpu answers from the panel inside 2 s; a command the kit does not declare is refused by name',
      verb.ok === true && verb.panel === 'chart' && typeof verb.reply === 'string' && /cpu/.test(verb.reply) && Date.now() - t0 < 2500 &&
        bad.ok === false && /no command explode/.test(bad.error ?? ''),
      JSON.stringify({ verb, bad, ms: Date.now() - t0 }))

    // appkit.e2e.5 — a second Chart panel: its own id, its own frame, its
    // own answer. (Not the Shader kit: it needs WebGL, which a display with
    // no GPU, like xvfb here, does not give a renderer.)
    const add2 = await app.control({ verb: 'kit', op: 'add', name: 'chart' })
    const bothUp = await R.waitUntil(async () => (await app.js(`[...document.querySelectorAll('[data-kit-node][data-kit-name="chart"]')].filter((n) => n.getAttribute('data-kit-state') === 'running').length`)) === 2, 15000, 150)
    const second = await app.control({ verb: 'kit', op: 'verb', space: 'chart', name: 'label', words: ['b', 'mem'], panel: 'chart-2' })
    const twoFrames = await app.js(`document.querySelectorAll('[data-kit-node] iframe[sandbox="allow-scripts"]').length`)
    const states = await app.js(`[...document.querySelectorAll('[data-kit-node]')].map((n) => [n.getAttribute('data-kit-panel'), n.getAttribute('data-kit-state')])`)
    ok('appkit.e2e.5 two kit panels run side by side, each in its own sandboxed frame; tc chart label --panel chart-2 answers from the second',
      add2.ok === true && add2.id === 'chart-2' && bothUp && twoFrames === 2 && second.ok === true && second.panel === 'chart-2',
      JSON.stringify({ add2, bothUp, second, twoFrames, states }))

    // appkit.e2e.7 — a kit that throws is restarted after its backoff and
    // runs again; the canvas and the other panels go on.
    const addCrash = await app.control({ verb: 'kit', op: 'add', name: 'crash-test' })
    const crashUp = await R.waitUntil(async () => (await app.js(`document.querySelector('[data-kit-node][data-kit-name="crash-test"]')?.getAttribute('data-kit-state') ?? null`)) === 'running', 15000, 150)
    const threw = await app.control({ verb: 'kit', op: 'verb', space: 'crash', name: 'throw', words: [] })
    const seen = new Set()
    const restarted = await R.waitUntil(async () => {
      const s = await app.js(`document.querySelector('[data-kit-node][data-kit-name="crash-test"]')?.getAttribute('data-kit-state') ?? null`)
      seen.add(s)
      return seen.has('backoff') && s === 'running'
    }, 12000, 100)
    const chartsStill = await app.js(`[...document.querySelectorAll('[data-kit-node][data-kit-name="chart"]')].every((n) => n.getAttribute('data-kit-state') === 'running')`)
    ok('appkit.e2e.7 a kit that throws (tc crash throw) backs off, restarts and runs again; the two Chart panels keep running',
      addCrash.ok === true && crashUp && threw.ok === true && restarted && chartsStill === true,
      JSON.stringify({ addCrash, crashUp, threw, seen: [...seen], restarted, chartsStill }))
    await app.js(`document.querySelector('button[aria-label="Fit all"]')?.click(), true`)
    await R.sleep(1500)
    const canvasShot = await shot(app, 'app-kits-canvas.png')

    // appkit.e2e.8 — kits share one process: a kit that hangs there stalls
    // the others with it. Every kit the stall caught restarts on its own
    // site, and the stall counts against none of them.
    const panelsNow = `[...document.querySelectorAll('[data-kit-node]')].map((n) => ({ id: n.getAttribute('data-kit-panel'), kit: n.getAttribute('data-kit-name'), state: n.getAttribute('data-kit-state'), src: n.querySelector('iframe')?.getAttribute('src') ?? null }))`
    const beforeHang = await app.js(panelsNow)
    const allShared = beforeHang.length === 3 && beforeHang.every((p) => p.state === 'running' && /^tc-kit:\/\/shared\.kits\//.test(p.src ?? ''))
    const hang = await app.control({ verb: 'kit', op: 'verb', space: 'crash', name: 'hang', words: [] })
    const seenHang = {}
    const movedAll = await R.waitUntil(async () => {
      const ps = await app.js(panelsNow)
      for (const p of ps) (seenHang[p.id] ??= new Set()).add(p.state)
      return ps.length === 3 && ps.every((p) => p.state === 'running' && p.src === `tc-kit://${p.kit}/panel.html?i=${p.id}`)
    }, 25000, 100)
    const chartsNoCrash = Object.entries(seenHang).filter(([id]) => id.startsWith('chart')).every(([, set]) => !set.has('backoff') && !set.has('stopped'))
    const crashNoCrash = !(seenHang['crash-test'] ?? new Set()).has('backoff')
    ok('appkit.e2e.8 kits start on one shared site; tc crash hang stalls it, and every kit the stall caught (crash-test and both Charts) restarts on its own site with no crash counted and runs again',
      allShared && hang.ok === true && movedAll && chartsNoCrash && crashNoCrash,
      JSON.stringify({ allShared, beforeHang, hang, movedAll, seen: Object.fromEntries(Object.entries(seenHang).map(([k, v]) => [k, [...v]])), after: await app.js(panelsNow) }))

    // appkit.e2e.9 — on its own site, the same hang is crash-test's alone:
    // it crashes and restarts, and the Charts answer all the while.
    const hang2 = await app.control({ verb: 'kit', op: 'verb', space: 'crash', name: 'hang', words: [] })
    await R.sleep(1500)
    const tAns = Date.now()
    const midHang = await app.control({ verb: 'kit', op: 'verb', space: 'chart', name: 'label', words: ['a', 'hang'] })
    const answerMs = Date.now() - tAns
    const seen2 = {}
    const crashBack = await R.waitUntil(async () => {
      const ps = await app.js(panelsNow)
      for (const p of ps) (seen2[p.id] ??= new Set()).add(p.state)
      return (seen2['crash-test'] ?? new Set()).has('backoff') && ps.find((p) => p.kit === 'crash-test')?.state === 'running'
    }, 25000, 100)
    const chartsSteady = Object.entries(seen2).filter(([id]) => id.startsWith('chart')).every(([, set]) => set.size === 1 && set.has('running'))
    ok('appkit.e2e.9 on its own site the same hang is crash-test\'s alone: it crashes, backs off and runs again, while both Charts stay running and tc chart label answers inside 2 s mid-hang',
      hang2.ok === true && midHang.ok === true && answerMs < 2000 && crashBack && chartsSteady,
      JSON.stringify({ hang2, midHang, answerMs, crashBack, seen: Object.fromEntries(Object.entries(seen2).map(([k, v]) => [k, [...v]])) }))

    // appkit.e2e.6 — the panels survive a quit and come back; with the kit off, the panel stays and says so.
    await app.js(`window.dispatchEvent(new Event('beforeunload')), true`).catch(() => {})
    await R.sleep(1500)
    await app.quit()
    seed(userData, ['shader'])
    app = await launch(userData, socket)
    const back = await R.waitUntil(async () => (await app.js(`document.querySelector('[data-kit-node][data-kit-name="chart"]')?.getAttribute('data-kit-state') ?? null`)) === 'unavailable', 15000, 150)
    const words = await app.js(`document.querySelector('[data-kit-node][data-kit-name="chart"] [data-kit-words]')?.textContent ?? ''`)
    const frames = await app.js(`document.querySelectorAll('[data-kit-node][data-kit-name="chart"] iframe').length`)
    ok('appkit.e2e.6 after a relaunch with chart off, its panel is still on the canvas, has no frame and says "Kit not available"',
      back && /Kit not available/.test(words) && frames === 0, JSON.stringify({ back, words, frames }))
    if (reviewShot || canvasShot) console.log(`screenshots: ${[reviewShot, canvasShot].filter(Boolean).join(', ')}`)
  } finally {
    await app.quit().catch(() => {})
    R.cleanup?.(userData, socket)
  }
}

main().then(() => summary(results), (error) => {
  console.error(error)
  ok('appkit.e2e.0 the built app launched and answered', false, String(error).slice(0, 600))
  summary(results)
})
