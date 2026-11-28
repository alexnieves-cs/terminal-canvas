/* Stage 1 prototype: the live half of verify:kits and M701, in a real
   Electron window over the studio page.
   Run with: npm run studio:live   (builds the studio first; --no-build skips that)

   What a pure check can't show:
   - off.live     a fresh profile mounts no kit frame at all;
   - sandbox.live every kit frame is sandboxed to allow-scripts, has an
                  opaque origin, and runs in a process of its own;
   - net.live     from inside each kit: fetch, XHR, WebSocket, EventSource,
                  beacon, a cross-site image and a worker all fail, and the
                  server sees none of those requests; the kit can't reach
                  the page, its storage or a cookie;
   - origin.live  the page's host serves no kit script; a kit's site serves
                  only that kit;
   - crash.live   the crash-test kit hangs, floods refused values and throws;
                  it backs off, restarts and stops after the third crash,
                  while the other kits keep running and their timers keep
                  their beat;
   - perf.live    30 live panels, wired the way the first of each kind is:
                  every kit panel settles with no crash (no more than 2
                  frames start at once, one per kit), 6 gpu-heavy panels
                  draw and the rest wait without a frame, "Draw this one"
                  gives a waiting panel a slot; then frame time p95 and
                  memory, judged against the M701 limits only on a hardware
                  GPU (a software GPU's frame times say nothing about the app);
   - csp.live     through all of the above, the studio page itself breaks
                  none of its own CSP, which allows no inline style.

   Not in `npm run verify`: it opens a window for about a minute and
   needs the studio built, so it is run by hand, like verify:visual.

   The one step a person would take is stood in for here: the kits are
   turned on by writing the switch the review sheet's Turn on writes, then
   reloading, because a test can't press Turn on for anyone. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const ROOT = join(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-unsafe-swiftshader')
  app.commandLine.appendSwitch('ignore-gpu-blocklist')
}
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const KITS_ON = ['vision', 'chart', 'shader', 'scene', 'crash-test']
// --shots <dir> saves what the window showed at three moments, for the report.
const SHOTS = (() => { const i = process.argv.indexOf('--shots'); return i > 0 ? process.argv[i + 1] : null })()
const LIMITS = { p95Ms: 16.7 }

function summaryAndExit(extra) {
  if (extra) console.log(extra)
  console.log('\n' + '='.repeat(60))
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
  app.exit(failed.length ? 1 : 0)
}

app.whenReady().then(async () => {
  const guard = setTimeout(() => { ok('live.timeout the live check finished inside 5 minutes', false, 'gave up'); summaryAndExit() }, 300_000)
  if (!process.argv.includes('--no-build')) execFileSync(process.env.npm_node_execpath || 'node', [join(ROOT, 'scripts/build-studio.cjs')], { stdio: 'inherit', cwd: ROOT })
  const hits = []
  const server = await require('./serve-studio.cjs').start({ port: 0, onRequest: (r) => hits.push(r) })
  const base = `http://127.0.0.1:${server.port}/`
  const partition = `studio-live-${Date.now()}`
  const win = new BrowserWindow({ width: 1600, height: 1000, show: true, backgroundColor: '#0B0B0C', webPreferences: { partition, backgroundThrottling: false } })
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(code)
  // csp.live: Chromium logs every CSP refusal to the console. Count only the studio page's own
  // (its main frame); the kits' refusals are the point of net.live.
  const pageCsp = []
  wc.on('console-message', (e, _level, message, _line, sourceId) => {
    const text = String(e?.message ?? message ?? '')
    if (!/Content Security Policy/i.test(text)) return
    const frame = e?.frame
    const mine = frame ? frame === wc.mainFrame : !/\.localhost[:/]/.test(String(e?.sourceId ?? sourceId ?? ''))
    if (mine) pageCsp.push(text.slice(0, 200))
  })
  const until = async (code, ms = 15_000, every = 200) => {
    const end = Date.now() + ms
    let v
    while (Date.now() < end) { v = await js(code).catch(() => null); if (v) return v; await sleep(every) }
    return v
  }
  const kitFrames = () => wc.mainFrame.framesInSubtree.filter((f) => f !== wc.mainFrame && /\.localhost$/.test(new URL(f.url || 'about:blank').hostname || ''))
  const kitOf = (f) => new URL(f.url).hostname.replace(/\.localhost$/, '')
  const run = (line) => js(`window.__studio.run(${JSON.stringify(line)})`)
  const shot = async (name) => {
    if (!SHOTS) return
    require('node:fs').mkdirSync(SHOTS, { recursive: true })
    require('node:fs').writeFileSync(join(SHOTS, name + '.png'), (await wc.capturePage()).toPNG())
  }
  const state = (id) => js(`(() => { const r = window.__studio.get().runs[${JSON.stringify(id)}]; return r ? { state: r.state, crashes: r.crashes.length, reason: r.reason ?? null } : null })()`)

  try {
    // off.live: a fresh profile.
    await wc.loadURL(base)
    await until('window.__studio && Object.keys(window.__studio.get().kits).length >= 5')
    await sleep(1500)
    const offFrames = await js('document.querySelectorAll("iframe").length')
    const offRuns = await js('Object.values(window.__studio.get().runs).filter((r) => r.state !== "off").length')
    ok('off.live a fresh profile shows the kit panels but mounts no kit frame and starts no kit', offFrames === 0 && offRuns === 0 && kitFrames().length === 0, JSON.stringify({ offFrames, offRuns }))

    // Stand in for the person's Turn on, then reload.
    await js(`localStorage.setItem('tc-studio-kits', ${JSON.stringify(JSON.stringify({ enabled: KITS_ON, granted: Object.fromEntries(KITS_ON.map((k) => [k, []])) }))})`)
    await wc.loadURL(base)
    await until('window.__studio && Object.keys(window.__studio.get().kits).length >= 5')
    const added = await run('tc panel new crash-test --at 1320,1120')
    const crashId = await js('window.__studio.get().panels.find((p) => p.kit === "crash-test")?.id')
    const ids = ['vision', 'chart', 'shader', 'scene', crashId]
    const allRunning = await until(`(() => { const r = window.__studio.get().runs; return ${JSON.stringify(ids)}.every((id) => r[id]?.state === 'running') })()`, 25_000)
    ok('live.start all four demo kits and the crash-test kit report ready and running once turned on', !!allRunning && !!crashId, JSON.stringify({ added, states: await Promise.all(ids.map(state)) }))

    // sandbox.live
    const frames = kitFrames()
    const attrs = await js('[...document.querySelectorAll("iframe")].map((f) => f.getAttribute("sandbox"))')
    const pagePid = wc.mainFrame.osProcessId
    const byKit = {}
    for (const f of frames) byKit[kitOf(f)] = { pid: f.osProcessId, origin: f.origin }
    const pids = Object.values(byKit).map((k) => k.pid)
    ok('sandbox.live every kit frame carries sandbox="allow-scripts" and nothing more, and has an opaque origin',
      attrs.length === 5 && attrs.every((a) => a === 'allow-scripts') && Object.values(byKit).every((k) => k.origin === 'null'), JSON.stringify({ attrs, byKit }))
    ok('sandbox.live each of the five kits runs in its own process, none of them the page\'s',
      Object.keys(byKit).length === 5 && new Set(pids).size === 5 && !pids.includes(pagePid), JSON.stringify({ pagePid, byKit }))

    // net.live: try every way out, from inside every kit.
    const probe = (kit) => `(async () => {
      // Which directive refused each attempt. A request that fails for another reason (CORS, a 404)
      // still left the frame, so only a CSP refusal counts as blocked.
      const vio = {}; document.addEventListener('securitypolicyviolation', (e) => { vio[e.effectiveDirective] = (vio[e.effectiveDirective] ?? 0) + 1 })
      const P = 'http://127.0.0.1:${server.port}/__probe/${kit}/'
      const own = location.protocol + '//' + location.host + '/__probe/${kit}/own'
      const out = {}
      const t = async (k, f) => { try { await f(); out[k] = 'allowed' } catch { out[k] = 'blocked' } }
      await t('fetch', () => fetch(P + 'fetch'))
      await t('fetchOwnHost', () => fetch(own))
      out.xhr = await new Promise((r) => { try { const x = new XMLHttpRequest(); x.onload = () => r('allowed'); x.onerror = () => r('blocked'); x.open('GET', P + 'xhr'); x.send() } catch { r('blocked') } })
      out.ws = await new Promise((r) => { try { const s = new WebSocket('ws://127.0.0.1:${server.port}/__probe/${kit}/ws'); s.onopen = () => r('allowed'); s.onerror = () => r('blocked'); setTimeout(() => r('no answer'), 3000) } catch { r('blocked') } })
      out.es = await new Promise((r) => { try { const e = new EventSource(P + 'es'); e.onopen = () => r('allowed'); e.onerror = () => { e.close(); r('blocked') }; setTimeout(() => r('no answer'), 3000) } catch { r('blocked') } })
      try { navigator.sendBeacon(P + 'beacon', 'x'); out.beacon = 'tried' } catch { out.beacon = 'blocked' }
      out.img = await new Promise((r) => { const i = new Image(); i.onload = () => r('allowed'); i.onerror = () => r('blocked'); i.src = P + 'img.png' })
      // worker-src 'none' refuses a worker after the constructor returns, so wait for it to run or be refused.
      out.worker = await new Promise((r) => { try { const w = new Worker(URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' }))); w.onmessage = () => r('ran'); w.onerror = () => r('blocked'); setTimeout(() => r('blocked'), 2000) } catch { r('blocked') } })
      try { out.parent = parent.document ? 'reached' : 'blocked' } catch { out.parent = 'blocked' }
      try { localStorage.setItem('x', '1'); out.storage = 'reached' } catch { out.storage = 'blocked' }
      try { document.cookie = 'a=1'; out.cookie = document.cookie ? 'reached' : 'blocked' } catch { out.cookie = 'blocked' }
      await new Promise((r) => setTimeout(r, 300))
      out.refusedBy = vio
      return out
    })()`
    const net = {}
    for (const f of kitFrames()) net[kitOf(f)] = await f.executeJavaScript(probe(kitOf(f)))
    await sleep(1500)
    const probeHits = hits.filter((h) => h.path.startsWith('/__probe/'))
    const leaks = Object.entries(net).flatMap(([k, o]) => Object.entries(o).filter(([key, val]) => key !== 'refusedBy' && key !== 'beacon' && val !== 'blocked').map(([key, val]) => `${k}.${key}=${val}`))
    // fetch x2, XHR, WebSocket, EventSource and the beacon are six connect-src refusals; the image and the worker one each.
    const short = Object.entries(net).filter(([, o]) => !((o.refusedBy['connect-src'] ?? 0) >= 6 && (o.refusedBy['img-src'] ?? 0) >= 1 && (o.refusedBy['worker-src'] ?? 0) >= 1)).map(([k, o]) => `${k} ${JSON.stringify(o.refusedBy)}`)
    ok('net.live from inside each kit, fetch (even to its own host), XHR, WebSocket, EventSource, a beacon, a cross-site image and a worker are each refused by the kit\'s CSP, and the kit can\'t reach the page, storage or cookies',
      Object.keys(net).length === 5 && leaks.length === 0 && short.length === 0, [...leaks, ...short].join(', ') || JSON.stringify(net.vision))
    ok('net.live the server saw none of the probe requests, beacons included',
      probeHits.length === 0, JSON.stringify({ probeHits: probeHits.length, first: probeHits[0] ?? null }))

    // origin.live: kit code comes only from the kit's own site, never from the page's host, so the
    // page's script-src 'self' covers the app's bundle alone. Asked straight of the server.
    const status = (host, p) => new Promise((r) => require('node:http').get({ host: '127.0.0.1', port: server.port, path: p, headers: { host: `${host}:${server.port}` } }, (res) => { res.resume(); r(res.statusCode) }).on('error', () => r('error')))
    const origin = {}
    for (const k of KITS_ON) {
      origin[k] = {
        pageScript: await status('127.0.0.1', `/kits/${k}/tc-kit.js`), pageSlash: await status('127.0.0.1', `/kits//${k}/tc-kit.js`),
        pageManifest: await status('127.0.0.1', `/kits/${k}/kit.json`), ownScript: await status(`${k}.localhost`, `/kits/${k}/tc-kit.js`),
        neighbour: await status(`${k}.localhost`, `/kits/${KITS_ON.find((o) => o !== k)}/tc-kit.js`), ownPage: await status(`${k}.localhost`, '/app.js'),
      }
    }
    ok("origin.live the page's host serves a kit's kit.json but none of its scripts; only the kit's own site serves them, and it serves no other kit and not the app",
      Object.values(origin).every((o) => o.pageScript === 404 && o.pageSlash === 404 && o.pageManifest === 200 && o.ownScript === 200 && o.neighbour === 404 && o.ownPage === 404), JSON.stringify(origin))

    // crash.live: hang, junk, throw; the others keep their beat.
    const meter = 'window.__gap = 0; (() => { let t = performance.now(); setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - t); t = n }, 50) })(); true'
    const others = () => kitFrames().filter((f) => kitOf(f) !== 'crash-test')
    for (const f of others()) await f.executeJavaScript(meter)
    await js(meter)
    const t0 = Date.now()
    const hang = await run(`tc crash hang --panel ${crashId}`)
    const sawBackoff1 = await until(`window.__studio.get().runs[${JSON.stringify(crashId)}]?.state === 'backoff'`, 8000, 100)
    const reason1 = (await state(crashId))?.reason
    await sleep(250)
    await shot('live-1-backoff')
    const back1 = await until(`(() => { const r = window.__studio.get().runs[${JSON.stringify(crashId)}]; return r?.state === 'running' && r.crashes.length === 1 })()`, 15_000)
    const hangMs = Date.now() - t0
    const gaps = {}
    for (const f of others()) gaps[kitOf(f)] = Math.round(await f.executeJavaScript('window.__gap'))
    gaps.page = Math.round(await js('window.__gap'))
    const othersState = await Promise.all(['vision', 'chart', 'shader', 'scene'].map(state))
    ok('crash.live a 6 s hang in the crash-test kit is caught as "stopped answering", backs off and restarts while it runs',
      !!sawBackoff1 && reason1 === 'stopped answering' && !!back1, JSON.stringify({ hang, reason1, hangMs }))
    ok('crash.live during the hang, the page and the other four kits kept their timers (largest gap under 1 s against the 6 s hang) and stayed running with no crash',
      Object.values(gaps).every((g) => g < 1000) && othersState.every((s) => s?.state === 'running' && s.crashes === 0), JSON.stringify({ gaps, othersState }))

    const junk = await run(`tc crash junk --panel ${crashId}`)
    const sawBackoff2 = await until(`(() => { const r = window.__studio.get().runs[${JSON.stringify(crashId)}]; return r?.state === 'backoff' && r.crashes.length === 2 })()`, 6000, 100)
    const reason2 = (await state(crashId))?.reason
    const back2 = await until(`(() => { const r = window.__studio.get().runs[${JSON.stringify(crashId)}]; return r?.state === 'running' && r.crashes.length === 2 })()`, 15_000)
    const thrown = await run(`tc crash throw --panel ${crashId}`)
    const stopped = await until(`window.__studio.get().runs[${JSON.stringify(crashId)}]?.state === 'stopped'`, 6000, 100)
    const final = await state(crashId)
    await sleep(400)
    await shot('live-2-stopped')
    const frameGone = !kitFrames().some((f) => kitOf(f) === 'crash-test')
    const words = await js(`[...document.querySelectorAll('section.term')].map((p) => p.textContent).find((t) => /stopped after 3 crashes/.test(t)) ? true : false`)
    const othersAfter = await Promise.all(['vision', 'chart', 'shader', 'scene'].map(state))
    ok('crash.live 20 refused values are the second crash; a throw is the third inside a minute, which stops the kit, drops its frame, and the panel says "stopped after 3 crashes"',
      !!sawBackoff2 && /refuse/.test(reason2 ?? '') && !!back2 && !!stopped && final.crashes === 3 && frameGone && words, JSON.stringify({ junk, reason2, thrown, final, frameGone, words }))
    ok('crash.live after all three crashes the other four kits are still running and have never crashed', othersAfter.every((s) => s?.state === 'running' && s.crashes === 0), JSON.stringify(othersAfter))

    // perf.live: 30 live panels.
    const spots = []
    for (let row = 0; row < 4; row++) for (let col = 0; col < 5; col++) spots.push([40 + col * 620, 1500 + row * 420])
    const kinds = ['chart', 'shader', 'scene']
    await js('window.__maxStarting = 0; window.__startSampler = setInterval(() => { window.__maxStarting = Math.max(window.__maxStarting, window.__studio.starts().starting) }, 50); true')
    for (let i = 0; i < spots.length && (await js('window.__studio.get().panels.length')) < 30; i++) await run(`tc panel new ${kinds[i % 3]} --at ${spots[i][0]},${spots[i][1]}`)
    // Wire every added panel the way the first of its kind is wired, so the 30 panels carry the real load:
    // video frames fanned out to every Shader, Vision's counts to every Chart, the flight to every Scene.
    const WIRING = {
      chart: [['vision.roofs', 'a'], ['vision.pools', 'b']],
      shader: [['video.frames', 'frames'], ['vision.count', 'uCount'], ['edges.code', 'code']],
      scene: [['log.track', 'track'], ['video.time', 'time'], ['vision.boxes', 'boxes']]
    }
    const extra = await js('window.__studio.get().panels.filter((p) => p.kind === "kit" && /-\\d+$/.test(p.id)).map((p) => [p.id, p.kit])')
    const wireErrors = []
    let wired = 0
    for (const [id, kit] of extra) for (const [from, port] of WIRING[kit] ?? []) {
      const out = await run(`tc wire add ${from} ${id}.${port}`)
      if (out.length !== 1 || out[0].cls !== 'ok') wireErrors.push(`${from}->${id}.${port}: ${out.map((l) => l.text).join(' ')}`)
      else wired++
    }
    ok('perf.live every added panel is wired like the first of its kind (frames, counts and the flight track fan out to all of them)',
      extra.length >= 19 && wireErrors.length === 0, JSON.stringify({ added: extra.length, wired, wireErrors: wireErrors.slice(0, 3) }))
    const box = await js('(() => { const r = document.querySelector(".canvas").getBoundingClientRect(); return [Math.round(r.left + 60), Math.round(r.top + 60)] })()')
    for (let i = 0; i < 8 && (await js('window.__studio.get().cam.z')) > 0.26; i++) {
      wc.sendInputEvent({ type: 'mouseWheel', x: box[0], y: box[1], deltaX: 0, deltaY: -240, modifiers: ['control'] })
      await sleep(150)
    }
    const liveAll = await until('(() => { const s = window.__studio.get(); return s.panels.length >= 30 && s.dormant.length === 0 })()', 8000)
    const kitIds = await js('window.__studio.get().panels.filter((p) => p.kind === "kit" && p.kit !== "crash-test").map((p) => p.id)')
    // Every kit that isn't gpu-heavy runs. Of the gpu-heavy ones, 6 hold a GPU slot and run; the rest
    // wait for a slot without a frame (no WebGL context), the way a terminal over the live budget is a card.
    const heavyIds = await js('(() => { const s = window.__studio.get(); return s.panels.filter((p) => p.kind === "kit" && s.kits[p.kit]?.asks.includes("gpu-heavy")).map((p) => p.id) })()')
    const STATE = `((id) => { const s = window.__studio.get(); const r = s.runs[id]; const sec = [...document.querySelectorAll('section.term')].find((e) => e.dataset.panel === id); return { state: r?.state ?? 'none', crashes: r?.crashes.length ?? 0, reason: r?.reason ?? '', frame: !!sec?.querySelector('iframe'), drawing: s.gpu.drawing.includes(id), paused: s.gpu.paused.includes(id) } })`
    const settled = `(() => { const f = ${STATE}; return ${JSON.stringify(kitIds)}.every((id) => { const x = f(id); if (x.crashes) return false; if (!${JSON.stringify(heavyIds)}.includes(id)) return x.state === 'running'; return x.drawing ? x.state === 'running' : (x.paused && !x.frame) }) && window.__studio.get().gpu.drawing.length === 6 })()`
    const t1 = Date.now()
    const allRun = await until(settled, 90_000, 500)
    const rampMs = Date.now() - t1
    const maxStarting = await js('clearInterval(window.__startSampler); window.__maxStarting')
    const states = await js(`(() => { const f = ${STATE}; return Object.fromEntries(${JSON.stringify(kitIds)}.map((id) => [id, f(id)])) })()`)
    const bad = Object.entries(states).filter(([id, x]) => x.crashes || (heavyIds.includes(id) ? (x.drawing ? x.state !== 'running' : !(x.paused && !x.frame)) : x.state !== 'running')).map(([id, x]) => `${id}:${x.state}:${x.crashes}:${x.reason}:frame=${x.frame}`)
    const heavyRunning = Object.entries(states).filter(([id, x]) => heavyIds.includes(id) && x.state === 'running').length
    const waiting = Object.entries(states).filter(([id, x]) => heavyIds.includes(id) && x.state === 'starting' && !x.frame).length
    ok(`perf.live all ${kitIds.length} kit panels settle with no crash: every kit that isn't gpu-heavy runs, 6 gpu-heavy panels run, the other gpu-heavy panels wait without a frame, and no more than 2 frames started at once`,
      !!allRun && bad.length === 0 && heavyRunning === 6 && waiting === heavyIds.length - 6 && maxStarting <= 2 && maxStarting >= 1,
      JSON.stringify({ kitPanels: kitIds.length, heavy: heavyIds.length, heavyRunning, waiting, rampMs, maxStarting, bad: bad.slice(0, 4) }))
    // Every panel without a slot says so; pressing "Draw this one" on a waiting panel starts it and it
    // runs, while exactly 6 still draw (the panel it displaced pauses on its last frame).
    await sleep(1000)
    const gpu = await js(`(() => { const s = window.__studio.get(); return { drawing: s.gpu.drawing, paused: s.gpu.paused, notes: document.querySelectorAll('.gpunote').length } })()`)
    const target = gpu.paused.find((id) => states[id]?.state === 'starting')
    await shot('30-panels-gpu-budget')
    const pressed = await js(`(() => { for (const sec of document.querySelectorAll('section.term')) { const b = sec.querySelector('.gpunote button'); if (b && sec.dataset.panel === ${JSON.stringify(target)}) { b.click(); return true } } return false })()`)
    const took = await until(`(() => { const s = window.__studio.get(); return s.gpu.drawing.includes(${JSON.stringify(target)}) && s.gpu.drawing.length === 6 && s.runs[${JSON.stringify(target)}]?.state === 'running' })()`, 30_000, 250)
    const displaced = await js(`(() => { const s = window.__studio.get(); return s.gpu.paused.filter((id) => s.runs[id]?.state === 'running') })()`)
    ok('perf.live the GPU budget holds at 30 panels: every panel without a slot says so, and "Draw this one" on a waiting panel starts it while exactly 6 draw and the one it displaced pauses',
      gpu.drawing.length === 6 && gpu.paused.length === heavyIds.length - 6 && gpu.notes === gpu.paused.length && !!target && pressed && !!took && displaced.length === 1,
      JSON.stringify({ heavy: heavyIds.length, drawing: gpu.drawing.length, paused: gpu.paused.length, notes: gpu.notes, target, pressed, took: !!took, displaced }))
    await sleep(2000)
    await js('window.__studio.resetFrames()')
    await sleep(10_000)
    const perf = await js('window.__studio.perf()')
    await shot('live-3-thirty-panels')
    const counts = await js('(() => { const s = window.__studio.get(); return { panels: s.panels.length, live: s.panels.length - s.dormant.length, kits: s.panels.filter((p) => p.kind === "kit").length } })()')
    const metrics = app.getAppMetrics()
    const totalMB = Math.round(metrics.reduce((a, m) => a + (m.memory?.workingSetSize ?? 0), 0) / 1024)
    const renderer = await js('(() => { const g = document.createElement("canvas").getContext("webgl"); const x = g && g.getExtension("WEBGL_debug_renderer_info"); return g ? String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : "none" })()')
    const software = /swiftshader|llvmpipe|software|softpipe/i.test(renderer)
    const report = { ...counts, frameP95Ms: Number(perf.p95.toFixed(1)), frames: perf.frames, pageHeapMB: Math.round(perf.heap / 1048576), allProcessesMB: totalMB, processes: metrics.length, gpu: renderer }
    ok('perf.live 30 panels on the canvas, all of them live (none dormant)', !!liveAll && counts.panels >= 30 && counts.live === counts.panels, JSON.stringify(counts))
    if (software) {
      console.log(`SKIP  perf.live frame p95 ≤ ${LIMITS.p95Ms} ms is judged on a hardware GPU only; this run drew with ${renderer}`)
    } else {
      ok(`perf.live frame time p95 at 30 live panels is at most ${LIMITS.p95Ms} ms`, perf.p95 <= LIMITS.p95Ms, JSON.stringify(report))
    }
    console.log('\nperf at 30 live panels: ' + JSON.stringify(report))
    ok("csp.live the studio page ran every step above, 30 panels included, with no CSP refusal of its own (its CSP has no 'unsafe-inline')",
      pageCsp.length === 0 && !/unsafe-inline/.test(require('node:fs').readFileSync(join(ROOT, 'src/web/studio/studio.html'), 'utf8')), JSON.stringify(pageCsp.slice(0, 3)))
    // A close look at one panel waiting for a GPU slot, for the screenshots only (nothing is judged here).
    if (SHOTS) {
      const waitBox = await js(`(() => { const s = window.__studio.get(); const id = s.gpu.paused.find((x) => s.runs[x]?.state === 'starting'); const sec = id && [...document.querySelectorAll('section.term')].find((e) => e.dataset.panel === id); if (!sec) return null; const r = sec.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)] })()`)
      if (waitBox) {
        for (let i = 0; i < 12 && (await js('window.__studio.get().cam.z')) < 0.5; i++) {
          wc.sendInputEvent({ type: 'mouseWheel', x: waitBox[0], y: waitBox[1], deltaX: 0, deltaY: 240, modifiers: ['control'] })
          await sleep(150)
        }
        await sleep(2500)
        await shot('live-4-waiting-for-gpu')
      }
    }
    console.log('The M701 limits compare against main (≤10% above it); main has no kits or wires, so that comparison belongs to the app build. These are the absolute numbers.')
    clearTimeout(guard)
    server.close()
    summaryAndExit()
  } catch (e) {
    ok('live.run the live check ran to the end', false, String(e && e.stack || e).slice(0, 400))
    summaryAndExit()
  }
})
