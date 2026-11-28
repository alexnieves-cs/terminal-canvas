#!/usr/bin/env node
/* Stage 1 prototype (M702): try one kit in a real window, the way the
   canvas will meet it.

     npm run kit:try -- <kit> [--no-build] [--shots DIR] [--json FILE]

   Run with plain node: it starts Electron itself (under xvfb-run on a Linux
   machine with no display). It builds the studio, serves it, turns the one
   kit on, adds a panel and then, in about 20 seconds:

   - build.try    the build takes the kit (kit.json, the CSP, panel.ts);
   - ready.try    the panel says ready inside the 5 s the host waits;
   - status.try   it puts words in its header with tc.status;
   - inputs.try   each input takes 20 values of its type, as a wire would
                  deliver them, and the kit keeps running;
   - verbs.try    each verb in kit.json answers `tc <space> <verb>` inside 2 s;
   - outputs.try  each output sends at least one value, and the host refuses
                  none of them (the wrong shape or an undeclared port);
   - steady.try   no crash: no throw, no missed pings, still running at the end;
   - csp.try      the kit page breaks none of its CSP (no fetch, no inline
                  script, no outside image or font);
   - draws.try    the panel shows more than a flat fill.

   The values it feeds are synthetic (a sine, a gradient frame, a small
   table), so a kit that needs real footage or a real microphone shows here
   only that it copes. Camera and microphone are not granted in the trial.
   docs/kits.md is the guide; this is the check a kit author runs. */
'use strict'
const { join } = require('node:path')
const fs = require('node:fs')
const ROOT = join(__dirname, '..')

// Started from plain node: relaunch under Electron.
if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process')
  const electron = require('electron')
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const rest = process.argv.slice(2)
  // Build here, in plain node, so a build error reads as the build wrote it.
  if (!rest.includes('--no-build')) {
    const b = spawnSync(process.execPath, [join(ROOT, 'scripts/build-studio.cjs')], { cwd: ROOT, encoding: 'utf8' })
    if (b.status !== 0) {
      const why = `${b.stderr || ''}${b.stdout || ''}`.trim()
      console.log(`FAIL  build.try the studio build takes the kit — ${why.slice(0, 1500)}`)
      const j = rest.indexOf('--json')
      if (j >= 0 && rest[j + 1]) fs.writeFileSync(rest[j + 1], JSON.stringify({ kit: rest.find((a) => !a.startsWith('--')), pass: false, checks: [{ id: 'build.try', pass: false }], buildError: why.slice(0, 4000) }, null, 2))
      process.exit(1)
    }
    process.stdout.write(b.stdout)
  }
  const args = [...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), __filename, ...rest.filter((a) => a !== '--no-build'), '--no-build']
  const headless = process.platform === 'linux' && !process.env.DISPLAY
  const r = headless
    ? spawnSync('xvfb-run', ['-a', '-s', '-screen 0 1700x1100x24', electron, ...args], { stdio: 'inherit', env })
    : spawnSync(electron, args, { stdio: 'inherit', env })
  if (r.error) { console.error(`Could not start Electron: ${r.error.message}${headless ? ' (a Linux machine with no display needs xvfb-run)' : ''}`); process.exit(2) }
  process.exit(r.status ?? 1)
}

const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const argv = process.argv.slice(process.argv.indexOf(__filename) + 1)
const flag = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null }
const KIT = argv.find((a, i) => !a.startsWith('--') && !['--shots', '--json'].includes(argv[i - 1]))
const SHOTS = flag('--shots')
const JSON_OUT = flag('--json')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-unsafe-swiftshader')
  app.commandLine.appendSwitch('ignore-gpu-blocklist')
}

const report = { kit: KIT, checks: [], readyMs: null, feeds: {}, verbs: {}, outputs: {}, csp: [], errors: [], refused: 0 }
function finish(note) {
  if (note) console.log(note)
  report.checks = results.map((r) => ({ id: String(r.n).split(' ')[0], pass: r.pass, detail: r.detail }))
  report.pass = results.every((r) => r.pass)
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify(report, null, 2))
  const failed = results.filter((r) => !r.pass)
  console.log('\n' + '='.repeat(60))
  console.log(`${KIT}: ${results.length - failed.length}/${results.length} passed`)
  if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
  app.exit(failed.length ? 1 : 0)
}

// Synthetic values, made inside the page so frames are real ImageBitmaps. i counts from 0.
const SAMPLE = {
  number: 'Math.round((50 + 40 * Math.sin(i / 3)) * 100) / 100',
  series: 'Array.from({ length: 60 }, (_, k) => Math.sin((i + k) / 5) * 10)',
  event: '({ name: "tick", n: i })',
  text: '"name,value\\nalpha," + i + "\\nbeta," + (i * 2) + "\\ngamma,7"',
  time: 'i * 0.5',
  frames: 'await (async () => { const w = 320, h = 180, d = new Uint8ClampedArray(w * h * 4); for (let p = 0; p < w * h; p++) { const x = p % w, y = (p / w) | 0; d[p * 4] = (x + i * 8) % 256; d[p * 4 + 1] = y; d[p * 4 + 2] = 128; d[p * 4 + 3] = 255 } return createImageBitmap(new ImageData(d, w, h)) })()',
  boxes: '[{ x: 0.1 + (i % 5) * 0.1, y: 0.2, w: 0.2, h: 0.15, label: "car" }, { x: 0.6, y: 0.55, w: 0.1, h: 0.1, label: "roof" }]',
  // x east, y up, z south, in metres: the axes log.track uses (docs/kits.md).
  track: 'Array.from({ length: 200 }, (_, k) => ({ t: k / 10, x: Math.cos(k / 20) * 40, y: 10 + k / 4, z: Math.sin(k / 20) * 40 }))',
  pcm: '(() => { const a = new Float32Array(4800); for (let k = 0; k < a.length; k++) a[k] = Math.sin((k + i * 4800) * 2 * Math.PI * 440 / 48000) * 0.5; return a })()',
  table: '[["name", "value"], ["alpha", i], ["beta", i * 2], ["gamma", 7]]'
}

app.whenReady().then(async () => {
  const guard = setTimeout(() => { ok('try.timeout the trial finished inside 2 minutes', false, 'gave up'); finish() }, 120_000)
  if (!KIT || !/^[a-z][a-z0-9-]{1,39}$/.test(KIT)) { ok('build.try a kit name to try', false, 'usage: npm run kit:try -- <kit>'); return finish() }
  const built = fs.existsSync(join(ROOT, 'out/web/studio/kits/index.json')) && JSON.parse(fs.readFileSync(join(ROOT, 'out/web/studio/kits/index.json'), 'utf8'))
  ok('build.try the studio build takes the kit', !!built && built.includes(KIT), built ? `built kits: ${built.join(', ')}` : 'out/web/studio is not built')
  if (!built || !built.includes(KIT)) return finish(`No folder src/web/studio/kits/${KIT}, or the build skipped it.`)

  const server = await require('./serve-studio.cjs').start({ port: 0 })
  const base = `http://127.0.0.1:${server.port}/`
  const win = new BrowserWindow({ width: 1600, height: 1000, show: true, backgroundColor: '#0B0B0C', webPreferences: { partition: `kit-try-${Date.now()}`, backgroundThrottling: false } })
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(code)
  const kitHost = `${KIT}.localhost`
  wc.on('console-message', (e, level, message, _line, sourceId) => {
    const text = String(e?.message ?? message ?? '')
    const src = String(e?.frame?.url ?? e?.sourceId ?? sourceId ?? '')
    if (!src.includes(kitHost)) return
    if (/Content Security Policy/i.test(text)) report.csp.push(text.slice(0, 240))
    else if ((e?.level ?? level) === 'error' || (e?.level ?? level) === 3) report.errors.push(text.slice(0, 240))
  })
  const until = async (code, ms = 15_000, every = 150) => {
    const end = Date.now() + ms
    let v
    while (Date.now() < end) { v = await js(code).catch(() => null); if (v) return v; await sleep(every) }
    return v
  }
  const run = async (line) => ((await js(`window.__studio.run(${JSON.stringify(line)})`)) ?? []).map((l) => l.text).join(' | ')

  try {
    await wc.loadURL(base)
    await until(`window.__studio && !!window.__studio.get().kits[${JSON.stringify(KIT)}]`)
    const kit = await js(`window.__studio.get().kits[${JSON.stringify(KIT)}] ?? null`)
    if (!kit) { ok('ready.try the page loads the kit\'s kit.json', false, 'the page did not load it'); return finish() }
    // Stand in for the person's Turn on (the review sheet writes this switch), then reload.
    const granted = kit.asks.filter((a) => a !== 'camera' && a !== 'microphone')
    await js(`localStorage.setItem('tc-studio-kits', ${JSON.stringify(JSON.stringify({ enabled: [KIT], granted: { [KIT]: granted } }))})`)
    await wc.loadURL(base)
    await until(`window.__studio && !!window.__studio.get().kits[${JSON.stringify(KIT)}]`)
    const t0 = Date.now()
    const added = await run(`tc panel new ${KIT}`)
    // The new panel, not one the demo canvas already has.
    const id = await js(`window.__studio.get().panels.filter((p) => p.kit === ${JSON.stringify(KIT)}).pop()?.id ?? null`)
    const state = () => js(`(() => { const r = window.__studio.get().runs[${JSON.stringify(id)}]; return r ? { state: r.state, crashes: r.crashes.length, refused: r.refused, reason: r.reason ?? null } : null })()`)
    // Watch the run the whole time: crashes, the most refusals in a row, the reasons.
    const seen = { crashes: 0, reasons: [], states: [] }
    const watch = setInterval(async () => {
      const r = await state().catch(() => null)
      if (!r) return
      seen.crashes = Math.max(seen.crashes, r.crashes)
      if (r.reason && !seen.reasons.includes(r.reason)) seen.reasons.push(r.reason)
      if (seen.states[seen.states.length - 1] !== r.state) seen.states.push(r.state)
    }, 100)

    const ready = await until(`window.__studio.get().runs[${JSON.stringify(id)}]?.state === 'running'`, 12_000, 50)
    report.readyMs = ready ? Date.now() - t0 : null
    ok('ready.try the panel says ready inside the 5 s the host waits, and runs', !!ready && !!id, JSON.stringify({ added, id, readyMs: report.readyMs, run: await state() }))
    if (!ready) { clearInterval(watch); report.errors.push(...seen.reasons); return finish(`The kit never ran: ${seen.reasons.join('; ') || 'no reason given'}`) }

    const status = await until(`window.__studio.get().status[${JSON.stringify(id)}]`, 3000)
    ok('status.try the panel puts words in its header with tc.status', !!status, JSON.stringify(status ?? null))

    // Inputs, all ports at once, 20 values each, 100 ms apart.
    const ins = Object.entries(kit.inputs)
    for (const [port] of ins) report.feeds[port] = {}
    for (let i = 0; i < 20 && ins.length; i++) {
      for (const [port, type] of ins) {
        const res = await js(`(async () => { const i = ${i}; return window.__studio.feed(${JSON.stringify(id)}, ${JSON.stringify(port)}, ${SAMPLE[type]}) })()`).catch((e) => `threw: ${String(e).slice(0, 80)}`)
        report.feeds[port][res] = (report.feeds[port][res] ?? 0) + 1
      }
      await sleep(100)
    }
    const fedAll = ins.every(([p]) => report.feeds[p].sent === 20)
    const after = await state()
    ok('inputs.try each input takes 20 values of its type, and the kit keeps running', ins.length === 0 || (fedAll && after?.state === 'running'), ins.length ? JSON.stringify({ feeds: report.feeds, run: after }) : 'no inputs')

    // Verbs, no arguments: a verb that needs some should say how to call it.
    const space = kit.verbs[0]?.split('.')[0]
    for (const v of kit.verbs) report.verbs[v] = await run(`tc ${v.replace('.', ' ')}`)
    const deaf = Object.entries(report.verbs).filter(([, text]) => /^(no answer in 2 s|no verb |error: |the kit stopped)|is not running|No open panel/.test(text))
    ok('verbs.try each verb answers `tc <space> <verb>` inside 2 s, without an error', deaf.length === 0, kit.verbs.length ? JSON.stringify(report.verbs) : 'no verbs')

    // Steady: keep it running a few more seconds.
    await sleep(Math.max(0, 12_000 - (Date.now() - t0)))
    clearInterval(watch)
    const end = await state()
    report.errors.push(...seen.reasons)
    ok('steady.try no crash: no throw, no missed pings, still running at the end', seen.crashes === 0 && end?.state === 'running', JSON.stringify({ states: seen.states, reasons: seen.reasons, end }))
    // What each output sent over the whole trial.
    const taps = await js('window.__studio.taps()')
    const outs = Object.keys(kit.outputs)
    for (const port of outs) report.outputs[port] = taps.sent[`${id}.${port}`] ?? { n: 0 }
    report.refused = taps.refused[id] ?? 0
    const silent = outs.filter((p) => !(report.outputs[p].n > 0))
    ok('outputs.try each output sends at least one value of its type, and the host refuses none', silent.length === 0 && report.refused === 0,
      outs.length || report.refused ? JSON.stringify({ outputs: Object.fromEntries(outs.map((p) => [p, { n: report.outputs[p].n, last: JSON.stringify(report.outputs[p].last ?? null)?.slice(0, 120) }])), refused: report.refused }) : 'no outputs')

    ok('csp.try the kit page breaks none of its CSP (nothing fetched, no inline script, nothing from outside its folder)', report.csp.length === 0, JSON.stringify(report.csp.slice(0, 3)))

    // Draws: more than a flat fill inside the panel's frame.
    const rect = await js(`(() => { const f = document.querySelector('section[data-panel="' + ${JSON.stringify(id)} + '"] iframe.kitframe'); if (!f) return null; const r = f.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } })()`)
    let colours = 0
    if (rect && rect.width > 4 && rect.height > 4) {
      const img = await wc.capturePage(rect)
      const { width, height } = img.getSize()
      const px = img.toBitmap()
      const set = new Set()
      for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) { const o = (y * width + x) * 4; set.add(((px[o] >> 4) << 8) | ((px[o + 1] >> 4) << 4) | (px[o + 2] >> 4)) }
      colours = set.size
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(join(SHOTS, `${KIT}.png`), img.toPNG()) }
    }
    ok('draws.try the panel shows more than a flat fill', colours >= 4, JSON.stringify({ rect, colours }))
    if (space) report.space = space
    clearTimeout(guard)
    server.close?.()
    finish(report.errors.length ? `Kit errors: ${report.errors.slice(0, 3).join(' | ')}` : '')
  } catch (e) {
    ok('try.run the trial ran to the end', false, String(e?.stack ?? e).slice(0, 400))
    finish()
  }
})
