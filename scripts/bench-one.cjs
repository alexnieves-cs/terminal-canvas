/* M1270. Thirty busy agents in the One zoom window of the BUILT app: how long a
   frame takes, and what a slow one was spent on.

     npm run build && node scripts/bench-one.cjs
     node scripts/bench-one.cjs --base <a built worktree>    before and after, in turns
     xvfb-run -a -s "-screen 0 1700x1100x24" node scripts/bench-one.cjs --runs 1   (Linux)

   WHAT IS REAL. The app is out/main/index.js, launched as `npm start` does. Half
   of the agents are terminals with a program that prints (lib/perf-agent.cjs), and
   half are chats, each its own process that sends what the Claude CLI sends while
   it works (fixtures/busy-agent/claude) and never stops. They stand in rooms made
   with the app's own moves. The rooms have no tasks, so the lead and the runner idle.

     bare     the new window before there is an agent: what this machine can do
     floor    at rest on the floor, everybody working
     room     at rest in the largest room, with every agent's screen
     screen   at rest on one chat's screen
     terminal at rest on one terminal's screen
     pan      a room slid sideways to the next one and back
     zoom     a mouse wheel with the command key, in from the floor to a room, and out again. Without the key a
              floor taller than the window scrolls, and the runner's window is only 677 px high
     pinch    the same with a pinch, a room further: floor, room, screen and back
     fly      a press goes in, a key goes out: floor, room, screen, room, floor

   FIRST DRAWING (M1491). A room nobody pointed at is not in the page. Before the phases it is pressed a few times from
   nothing, and the press is timed: what React does, then styles and layout, then the time to the frame after it.

   THE NUMBERS are animation-frame deltas pooled over the runs. A movement counts
   only the frames in which the camera moves (`data-moving`): its pauses are rest,
   and would hide it. One that did not get where it goes is said, and the job is red. LIMIT_MS is not
   16.7: a hosted Mac's clock wobbles to 18.7 on an empty page. A frame that shows
   30 ms here missed one on any machine. The timed pass runs without a profiler, and
   says what its longest frames were spent on through the browser's own
   long-animation-frame entries. A second pass is profiled (lib/frame-profile.cjs).

   `canvas renders` is how often the covered 7.x canvas rendered while nobody could see it.
   Trees take turns, run by run. Only trees of one job can be compared.

   Flags: --tree <dir> --base <dir> --terminals 15 --chats 15 --runs 3 --seconds 6
          --every 50   milliseconds between two pieces of a sentence a chat writes
          --without shadows,ground   the same again without a part of the picture (PARTS)
          --only floor,fly --no-profile --out <file> --shots <dir> */
'use strict'

const { chmodSync, existsSync, mkdirSync, writeFileSync } = require('node:fs')
const { dirname, join, resolve } = require('node:path')
const os = require('node:os')
const { buildSync } = require('esbuild')
const R = require('./lib/real-app.cjs')
const W = require('./lib/first-run-walk.cjs')
const { AGENT_SH } = require('./lib/perf-agent.cjs')
const { SLOW_MS, profiled, stats, round } = require('./lib/frame-profile.cjs')

const LIMIT_MS = 20
const WORST_MS = 50
const PHASES = ['floor', 'room', 'screen', 'terminal', 'pan', 'zoom', 'pinch', 'fly']
/* `--without a,b`: the same build again with one part of the picture taken away, so its share can be read off. */
const PARTS = {
  ground: '.one-stage > .z8-ground { display: none !important }',
  shadows: '.one * { box-shadow: none !important; text-shadow: none !important }',
  masks: '.one * { mask: none !important; -webkit-mask: none !important; filter: none !important; backdrop-filter: none !important }',
  layers: '.one-stage[data-moving] .one-layer { will-change: auto !important }',
  tiles: '.one-stage[data-moving] .room__screen > * { visibility: hidden !important }',
  bar: '.one .z8-prompt { display: none !important }',
  motion: '.one *, .one *::before, .one *::after { animation: none !important; transition: none !important }',
  fades: '.one [data-room-card] > * > * { opacity: 1 !important } .one .one-layer::before { opacity: 1 !important }'
}
/* Not taken away but drawn another way, to see what that would buy. */
const KEPT = '.one-stage .one-layer { will-change: transform, opacity !important }'
const NO_EDGE = '[data-eight] { --z-edge: 0 0 0 0 transparent !important; --z-edge-need: 0 0 0 0 transparent !important }'
const NO_LIFT = '[data-eight] { --z-lift-0: 0 0 0 0 transparent !important; --z-lift-1: 0 0 0 0 transparent !important; --z-lift-2: 0 0 0 0 transparent !important }'
Object.assign(PARTS, { kept: KEPT, edges: NO_EDGE, lifts: NO_LIFT, keptflat: `${KEPT} ${PARTS.shadows}` })
const BUSY_BIN = join(R.ROOT, 'scripts', 'fixtures', 'busy-agent')

function flags(argv) {
  const f = { tree: R.ROOT, base: null, terminals: 15, chats: 15, runs: 3, seconds: 6, every: 50, only: PHASES, profile: true, without: [], shots: null, out: join(R.ROOT, 'out', 'bench-one.json') }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const val = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v }
    if (a === '--tree') f.tree = resolve(val())
    else if (a === '--base') f.base = resolve(val())
    else if (a === '--terminals') f.terminals = Number(val())
    else if (a === '--chats') f.chats = Number(val())
    else if (a === '--runs') f.runs = Number(val())
    else if (a === '--seconds') f.seconds = Number(val())
    else if (a === '--every') f.every = Number(val())
    else if (a === '--only') f.only = val().split(',')
    else if (a === '--without') f.without = val().split(',')
    else if (a === '--out') f.out = resolve(val())
    else if (a === '--shots') f.shots = resolve(val())
    else if (a === '--no-profile') f.profile = false
    else throw new Error(`unknown flag ${a}`)
  }
  for (const k of ['terminals', 'chats', 'runs', 'seconds', 'every']) if (!Number.isInteger(f[k]) || f[k] < 1) throw new Error(`--${k} must be a whole number`)
  if (f.seconds > 30) throw new Error('--seconds is at most 30: a phase that takes longer than the watchdog looks stuck')
  for (const p of f.only) if (!PHASES.includes(p)) throw new Error(`no phase ${p}`)
  for (const p of f.without) if (PARTS[p] === undefined) throw new Error(`no part ${p}: ${Object.keys(PARTS).join(', ')}`)
  return f
}

/* ---- the rooms --------------------------------------------------------- */

const rooms = (() => {
  const { outputFiles } = buildSync({ entryPoints: [join(R.ROOT, 'src/shared/rooms/index.ts')], bundle: true, write: false, platform: 'node', format: 'cjs', alias: { '@shared': join(R.ROOT, 'src/shared') } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
  return mod.exports
})()

/* The first room is large, the rest share what is left. Terminals and chats alternate, so every room has both. */
const ROOMS = [['web', 'Web app', 'Members can take their recipes with them'], ['pay', 'Payments', 'No charge is ever taken twice'], ['api', 'Search API', 'Answers in 80 milliseconds'], ['doc', 'The guide', 'Every step has a picture'], ['mob', 'Phone app', 'It opens without a network'], ['ops', 'Deploys', 'A release takes one press']]
function makeRooms(terminals, chats) {
  const mixed = []
  for (let i = 0; i < Math.max(terminals.length, chats.length); i += 1) mixed.push(...[terminals[i], chats[i]].filter((x) => x !== undefined))
  const must = (x) => { if (!x.ok) throw new Error(x.reason); return x.value }
  let at = Date.now() - 3_600_000, list = ROOMS.map(([id, name, goal]) => must(rooms.newRoom({ id, name, goal, at: at += 1000 })))
  const large = Math.min(mixed.length, 10)
  mixed.forEach((panelId, i) => {
    const roomId = i < large ? ROOMS[0][0] : ROOMS[1 + (i - large) % (ROOMS.length - 1)][0]
    list = must(rooms.makeMove(list, { kind: 'hire', roomId, agentId: `p:${panelId}`, panelId }, { id: `m${i}`, at: at += 1000, by: 'lead', why: 'The work needs somebody' }))
  })
  return { list, mixed }
}

/* ---- driving, in the page ------------------------------------------------ */

const DRIVE = `window.__bench = (() => {
  const q = (s) => document.querySelector(s), raf = () => new Promise(requestAnimationFrame), sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const level = () => q('.one-layer[data-here]')?.dataset.oneLevel
  const still = () => !q('.one-stage').hasAttribute('data-moving')
  const rest = async (want, ms = 8000) => { const end = performance.now() + ms; while (!(level() === want && still())) { if (performance.now() > end) throw new Error('never came to rest at ' + want + ', at ' + level()); await sleep(16) } }
  const key = (k, more = {}) => (document.activeElement ?? q('.one-stage')).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }))
  const card = () => q('[data-room-card="web"] .one-floor__card')
  const tile = (id) => q('.one-layer[data-one-level="room"] [data-screen-of="' + id + '"]')
  const toFloor = async () => { if (level() !== 'floor') { q('.one-stage').focus(); key('0', { metaKey: true }) } await rest('floor') }
  const toRoom = async () => { if (level() === 'room' && still()) return; await toFloor(); card().click(); await rest('room') }
  const toScreen = async (id) => { await toRoom(); tile(id).querySelector('.room__screen').click(); await rest('screen') }
  const middle = (el) => { const r = el.getBoundingClientRect(); return { clientX: r.x + r.width / 2, clientY: Math.min(innerHeight - 160, r.y + r.height / 2) } }
  // One wheel event a frame, as a hand on a trackpad sends them, then a pause in which the camera settles.
  const push = async (el, frames, more) => { const at = middle(el); for (let i = 0; i < frames; i += 1) { el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...at, ...more })); await raf() } await sleep(700) }
  const settled = async () => { const end = performance.now() + 8000; while (!still() && performance.now() < end) await sleep(16) }
  const seen = {}
  const moves = {
    fly: async (id) => { card().click(); await rest('room'); await sleep(150); tile(id).querySelector('.room__screen').click(); await rest('screen'); await sleep(150); key('Escape'); await rest('room'); await sleep(150); key('Escape'); await rest('floor'); await sleep(150) },
    zoom: async () => { await push(card(), 20, { deltaY: -60, metaKey: true }); await settled(); await push(q('.one-stage'), 20, { deltaY: 60, metaKey: true }); await settled(); if (level() !== 'floor') await toFloor() },
    pinch: async (id) => { await push(card(), 24, { deltaY: -9, ctrlKey: true }); await settled(); if (level() === 'room') { await push(tile(id), 24, { deltaY: -9, ctrlKey: true }); await settled() } for (let i = 0; i < 4 && level() !== 'floor'; i += 1) { await push(q('.one-stage'), 24, { deltaY: 9, ctrlKey: true }); await settled() } },
    pan: async () => { for (const d of [1, -1]) { const here = q('.one-layer[data-here]'); await push(here, 24, { deltaX: d * 40 }); await settled() } if (level() !== 'room') await toRoom() }
  }
  return {
    /* A press on a room that is not in the page, in milliseconds. */
    first: async (times) => {
      const all = []
      for (let i = 0; i < times; i += 1) {
        await toFloor()
        // A card that has the keyboard has its room made ready. It is let go of after four seconds.
        document.activeElement?.blur(); card().dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body }))
        const end = performance.now() + 9000
        while (q('.one-layer[data-one-level="room"]') !== null) { if (performance.now() > end) return { all, failed: 'the room never left the page' }; await sleep(50) }
        await sleep(300); await raf()
        const t0 = performance.now(); card().click(); await Promise.resolve(); await Promise.resolve()
        const layer = q('.one-layer[data-one-level="room"]'), t1 = performance.now()
        if (layer === null) return { all, failed: 'the press was not answered at once' }
        layer.getBoundingClientRect(); layer.offsetHeight
        const t2 = performance.now(); await raf(); await raf()
        all.push({ react: t1 - t0, layout: t2 - t1, frame: performance.now() - t2, things: layer.querySelectorAll('*').length })
        await rest('room')
      }
      return { all, failed: null }
    },
    start: async (phase, id) => { if (phase === 'room' || phase === 'pan') await toRoom(); else if (phase === 'screen' || phase === 'terminal') await toScreen(id); else await toFloor(); await sleep(600); return level() },
    /* Frame deltas for ms, while the phase's movement repeats. */
    run: async (phase, ms, id) => {
      const dts = [], long = []; let hidden = document.hidden, on = true, last = -1, failed = null
      const watch = new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push(e) })
      watch.observe({ type: 'long-animation-frame', buffered: false })
      window.__panelRenders?.forget()
      const t0 = performance.now(), levels = new Set(), names = new Set()
      let was = false
      const step = (now) => { if (!on) return; const busy = moves[phase] === undefined || !still(); if (last >= 0 && (busy || was)) dts.push(now - last); was = busy; last = now; names.add(q('.one-layer[data-here]')?.getAttribute('aria-label')); if (document.hidden) hidden = true; levels.add(level()); requestAnimationFrame(step) }
      requestAnimationFrame(step)
      let times = 0
      if (moves[phase] === undefined) await sleep(ms)
      else while (performance.now() - t0 < ms) { try { await moves[phase](id) } catch (e) { failed = String(e); break } times += 1 }
      on = false; watch.disconnect()
      const goes = { zoom: 'room', pinch: 'screen', fly: 'screen' }[phase]
      if (failed === null && goes !== undefined && !levels.has(goes)) failed = 'it never got to a ' + goes + ' in ' + times + ' tries, in a window of ' + innerWidth + ' by ' + innerHeight
      if (failed === null && phase === 'pan' && names.size < 2) failed = 'it never got to another room'
      const took = performance.now() - t0
      const slowest = long.sort((a, b) => b.duration - a.duration).slice(0, 4).map((e) => ({
        ms: Math.round(e.duration), blocked: Math.round(e.blockingDuration), render: Math.round(e.renderStart === 0 ? 0 : e.startTime + e.duration - e.renderStart), layout: Math.round(e.styleAndLayoutStart === 0 ? 0 : e.startTime + e.duration - e.styleAndLayoutStart),
        scripts: [...e.scripts].sort((a, b) => b.duration - a.duration).slice(0, 4).map((s) => Math.round(s.duration) + ' ms ' + s.invoker + ' > ' + (s.sourceFunctionName || '?') + ' ' + (s.sourceURL.split('/').pop() ?? '') + ':' + s.sourceCharPosition + (s.forcedStyleAndLayoutDuration > 1 ? ' (layout ' + Math.round(s.forcedStyleAndLayoutDuration) + ')' : '')) }))
      return { dts, hidden, times, took, failed, slowest, levels: [...levels], canvas: window.__panelRenders?.canvas() ?? null }
    }
  }
})(); 0`

/* ---- one run --------------------------------------------------------------- */

const live = { stop: null }

/** A phase takes seconds. An app that has not finished one in this long answers nobody, which is a result: it is printed, and that tree is not run again. */
const STUCK_MS = 90_000

async function runOnce(tree, f, index) {
  let watch, out = null, at = '', stuck = false
  const say = (s) => { clearTimeout(watch); watch = setTimeout(() => { stuck = true; void app.kill() }, STUCK_MS); console.log(`[one ${new Date().toISOString().slice(11, 19)}] ${tree.label} run ${index + 1}: ${s}`) }
  // A home of its own, whose only `claude` is the busy one.
  const machine = W.cleanMachine('one')
  const { userData, repo } = machine
  const script = join(userData, 'agent.sh')
  writeFileSync(script, AGENT_SH)
  chmodSync(join(BUSY_BIN, 'claude'), 0o755)
  const socket = `one-${'x'.repeat(120)}` // too long for tmux, so the app takes its direct backend (perf-stage1.cjs says why)
  // `__m73Chat` and the render counts are the harness's doors, open under TC_FULL as in every suite.
  const app = R.launchApp({ userData, socket, root: tree.dir, env: W.walkEnv(machine, { TC_FULL: '1', TC_BUSY_EVERY: String(f.every), PATH: `${BUSY_BIN}:${process.env.PATH}` }) })
  live.stop = async () => { await app.kill(); R.cleanup(userData, socket) }
  try {
    await app.ready()
    // It must be the size of a real window whatever screen the runner has, and drawn as if in front.
    await app.page.send('Page.bringToFront').catch(() => {})
    await app.page.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    // A hosted Mac asks for less motion, and then there is no flight to time.
    await app.page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
    await R.waitUntil(() => app.js(`!!document.querySelector('[data-onboard-skip]')`), 6000, 100)
    await app.js(`document.querySelector('[data-onboard-skip]')?.click(), true`)
    await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 8000, 100)
    await app.js(`document.querySelector('[data-guide-skip]')?.click(), true`)
    const gpu = await app.js(`(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return 'none'; const x = g.getExtension('WEBGL_debug_renderer_info'); const s = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return s })()`)
    const setting = (id, v) => app.js(`window.canvas.settings.set(${JSON.stringify(id)}, ${JSON.stringify(v)}).then(() => true)`)
    const over = (on) => setting('labs.oneZoom', on).then(() => R.waitUntil(() => app.js(`(document.querySelector('.one') !== null) === ${on}`), 15000, 50))
    if (!(await over(true))) throw new Error('the new window never opened')
    await app.js(DRIVE)
    if (tree.css !== undefined) await app.js(`document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(tree.css)} })), true`)
    await R.sleep(1500)
    const bare = await app.js(`window.__bench.run('bare', ${f.seconds * 1000})`)
    await over(false)
    out = { tree: tree.label, run: index + 1, gpu, phases: { bare }, profile: {} }
    at = 'getting thirty agents to work'
    say('the new window opens')

    const terminals = await R.openPanels(app, f.terminals, 15000, Array(f.terminals).fill(repo))
    say(`${terminals.length} terminals open`)
    const before = new Set(await app.js(`[...document.querySelectorAll('.panel')].map((p) => p.dataset.panelId)`))
    for (let i = 0; i < f.chats; i += 1) {
      const r = await app.js(`window.__m73Chat(${JSON.stringify(repo)})`)
      if (r.kind !== 'spawned') throw new Error(`a chat was not opened: ${r.reason}`)
    }
    const chats = (await app.js(`[...document.querySelectorAll('.panel[data-panel-kind="chat"]')].map((p) => p.dataset.panelId)`)).filter((id) => !before.has(id))
    if (chats.length !== f.chats) throw new Error(`${chats.length} chats on the canvas, not ${f.chats}`)
    say(`${chats.length} chats open`)
    const { list } = makeRooms(terminals, chats)
    const workspace = await app.js(`window.canvas.workspace.list().then((l) => l.find((w) => w.active).id)`)
    const saved = await app.js(`window.canvas.room.save(${JSON.stringify(workspace)}, { rooms: ${JSON.stringify(list.map((r) => ({ ...r, rev: 0 })))} })`)
    if (saved.kind !== 'saved') throw new Error(`the rooms were not kept: ${saved.reason ?? saved.kind}`)
    if (!(await over(true))) throw new Error('the new window never opened over the agents')
    if (!(await R.waitUntil(() => app.js(`document.querySelectorAll('.one-floor__card').length === ${ROOMS.length}`), 8000, 50))) throw new Error('the floor never showed its rooms')
    // Told only now: the current app, uncovered, is so busy drawing fifteen chats at once that it answers nobody.
    for (const id of chats) {
      const sent = await app.js(`window.canvas.agentSession.send(${JSON.stringify(id)}, 'Go on until it is done', [])`)
      if (sent === undefined || sent.kind === 'refused') throw new Error(`a chat took no message: ${JSON.stringify(sent)}`)
    }
    for (let i = 0; i < terminals.length; i += 1) await app.js(`window.canvas.pty.write({ panelId: ${JSON.stringify(terminals[i])}, data: ${JSON.stringify(`sh '${script}' 1 ${i}\n`)} }).then(() => true)`)
    say('everybody has been told to work')
    const idOf = { screen: chats[0], terminal: terminals[0], pinch: chats[0], fly: chats[1] ?? chats[0] }
    const go = (p, ms) => app.js(`window.__bench.start('${p}', ${JSON.stringify(idOf[p] ?? null)}).then(() => window.__bench.run('${p}', ${ms}, ${JSON.stringify(idOf[p] ?? null)}))`)
    say(`${terminals.length} terminals and ${chats.length} chats at work (gpu: ${gpu})`)
    at = 'a first drawing'
    out.first = await app.js(`window.__bench.first(6)`)
    if (out.first.failed !== null) { console.log(`FAILED ${tree.label} first drawing: ${out.first.failed}`); if (tree.label !== 'before') process.exitCode = 1 }
    say(`a room drawn from nothing, React/styles and layout/to the frame after it: ${out.first.all.map((x) => [x.react, x.layout, x.frame].map(Math.round).join('/')).join(', ')} ms, ${out.first.all[0]?.things} things in it`)
    for (const p of f.only) {
      at = p
      // Once through first, kept out of the numbers.
      let r
      try { await go(p, 1500); r = await go(p, f.seconds * 1000) } catch (e) {
        // It never got to where the phase begins. The phases and runs before it are still true.
        if (stuck) throw e
        console.log(`FAILED ${tree.label} ${p}: ${e.message}`)
        if (tree.label !== 'before') process.exitCode = 1
        continue
      }
      // Its frames are still true, and so are the runs before it. The base may fail: that is what it is compared for.
      if (r.failed !== null) { console.log(`FAILED ${tree.label} ${p}: ${r.failed}`); if (tree.label !== 'before') process.exitCode = 1 }
      out.phases[p] = r
      say(`${p}: 95 of 100 under ${stats(r.dts).p95} ms, longest ${stats(r.dts).max}`)
      if (f.shots !== null && index === 0) { mkdirSync(f.shots, { recursive: true }); const { data } = await app.page.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(f.shots, `${tree.label}-${p}.png`), Buffer.from(data, 'base64')) }
    }
    const busy = await app.js(`window.canvas.agentSession.list().then((l) => l.filter((s) => s.status === 'streaming').length).catch(() => null)`)
    out.busyChats = busy
    out.memoryMb = Math.round(R.processTree(app.pid).filter((x) => /electron|crashpad/i.test(x.comm)).reduce((a, x) => a + x.rssKb, 0) / 1024)
    if (f.profile && index === 0) for (const p of f.only) { at = `${p}, profiled`; say(`${p}, profiled`); await app.js(`window.__bench.start('${p}', ${JSON.stringify(idOf[p] ?? null)})`); out.profile[p] = await profiled(app, () => app.js(`window.__bench.run('${p}', 3000, ${JSON.stringify(idOf[p] ?? null)}).then(() => 0)`)) }
    say(['bare', ...f.only].filter((p) => out.phases[p]).map((p) => { const s = stats(out.phases[p].dts); return `${p} ${s.p95}/${s.max}` }).join(', ') + ` (p95/longest), ${busy} chats still at work`)
    return out
  } catch (e) {
    if (!stuck || out === null) throw e
    console.log(`STUCK ${tree.label}, ${at}: the app answered nothing for ${STUCK_MS / 1000} s, and was closed`)
    return { ...out, stuck: at }
  } finally {
    clearTimeout(watch)
    await app.quit(20_000).catch(() => app.kill())
    R.cleanup(userData, socket)
    live.stop = null
  }
}

;(async () => {
  const f = flags(process.argv.slice(2))
  const trees = [...(f.base ? [{ label: 'before', dir: f.base }] : []), { label: f.base ? 'after' : 'tree', dir: f.tree }, ...f.without.map((p) => ({ label: `-${p}`, dir: f.tree, css: PARTS[p] }))]
  for (const t of trees) if (!existsSync(join(t.dir, 'out', 'main', 'index.js'))) throw new Error(`no build in ${t.dir}: run npm run build there first`)
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { void (async () => { if (live.stop) await live.stop(); process.exit(130) })() })
  const runs = []
  for (let i = 0; i < f.runs; i++) for (const t of i % 2 ? [...trees].reverse() : trees) if (!runs.some((r) => r.tree === t.label && r.stuck)) runs.push(await runOnce(t, f, i))

  // The base may be stuck: that is what it is compared for.
  if (runs.some((r) => r.stuck && r.tree !== 'before')) process.exitCode = 2
  const summary = {}
  console.log(`\nONE ZOOM: ${f.terminals} terminals and ${f.chats} chats at work, ${f.runs} runs of ${f.seconds} s a phase, ${process.platform} ${os.cpus()[0]?.model}, gpu ${runs[0].gpu}`)
  console.log(['phase', 'tree', 'frames', 'p50', 'p95', 'p95 by run', 'longest', `>${LIMIT_MS}ms %`, `>${WORST_MS}ms`, 'canvas renders/s'].map((x, i) => x.padEnd(i === 5 ? 26 : 10)).join(''))
  for (const p of ['bare', ...f.only]) for (const t of trees) {
    const mine = runs.filter((r) => r.tree === t.label && r.phases[p]).map((r) => r.phases[p])
    if (mine.length === 0) { console.log(`${p.padEnd(10)}${t.label.padEnd(10)}nothing: the app was stuck, or never got there`); continue }
    const dts = mine.flatMap((r) => r.dts), s = stats(dts)
    const row = { ...s, over: round(100 * dts.filter((d) => d > LIMIT_MS).length / dts.length), worst: dts.filter((d) => d > WORST_MS).length, p95ByRun: mine.map((r) => stats(r.dts).p95), canvasPerS: round(mine.reduce((a, r) => a + (r.canvas ?? 0), 0) / mine.reduce((a, r) => a + r.took / 1000, 0)), hidden: mine.some((r) => r.hidden), levels: [...new Set(mine.flatMap((r) => r.levels))] }
    ;(summary[t.label] ??= {})[p] = row
    console.log([p, t.label, s.frames, s.p50, s.p95, row.p95ByRun.join(' '), s.max, row.over, row.worst, row.canvasPerS].map((x, i) => String(x).padEnd(i === 5 ? 26 : 10)).join('') + (row.hidden ? ' WINDOW HIDDEN: these time a throttle' : ''))
  }
  for (const t of trees) {
    const all = runs.filter((r) => r.tree === t.label).flatMap((r) => r.first?.all ?? []), mid = (of) => { const a = all.map(of).sort((x, y) => x - y); return a.length === 0 ? '-' : a[a.length >> 1].toFixed(1) }
    console.log(`first drawing ${t.label}: ${all.length} presses, medians: React ${mid((x) => x.react)}, styles and layout ${mid((x) => x.layout)}, all, to the start of the frame after the one that shows it ${mid((x) => x.react + x.layout + x.frame)} ms`)
  }
  for (const t of trees) console.log(`memory ${t.label}: ${runs.filter((r) => r.tree === t.label).map((r) => r.memoryMb ?? 'stuck').join(', ')} MB`)
  for (const t of trees) for (const p of f.only) {
    const slow = runs.filter((r) => r.tree === t.label).flatMap((r) => r.phases[p]?.slowest ?? []).sort((a, b) => b.ms - a.ms).slice(0, 4)
    for (const e of slow) console.log(`LONG ${t.label} ${p}: ${e.ms} ms, of it rendering ${e.render} (style and layout ${e.layout}). ${e.scripts.join(' | ')}`)
  }
  for (const r of runs) for (const [p, a] of Object.entries(r.profile)) {
    if (!a) continue
    console.log(`\nWHERE ${r.tree} ${p}: ${a.slowFrames} of ${a.frames} frames over ${SLOW_MS} ms, mean ${a.slowMeanMs} ms. Milliseconds a slow frame:`)
    console.log(`  main thread   ${JSON.stringify(a.mainPerSlowFrameMs)}`)
    console.log(`  other threads ${JSON.stringify(a.otherThreadsPerSlowFrameMs)}`)
    for (const x of a.worst) console.log(`  one of ${x.ms} ms  ${x.threads.map((th) => `${th.name}: ${th.at.map(([n, ms]) => `${ms} ${n}`).join(', ')}`).join(' | ')}`)
    console.log(`  in itself     ${a.selfPerSlowFrameMs.slice(0, 14).map(([k, ms]) => `${ms} ${k}`).join(' | ')}`)
    console.log(`  with callees  ${a.inclusivePerSlowFrameMs.map(([k, ms]) => `${ms} ${k}`).join(' | ')}`)
    console.log(`  every frame   ${JSON.stringify(a.mainPerFrameMs)}`)
  }
  mkdirSync(dirname(f.out), { recursive: true })
  writeFileSync(f.out, JSON.stringify({ at: new Date().toISOString(), flags: f, summary, runs: runs.map((r) => ({ ...r, phases: Object.fromEntries(Object.entries(r.phases).map(([k, v]) => [k, { ...v, dts: v.dts.map(round) }])) })) }, null, 1))
  console.log(`\nJSON: ${f.out}`)
})().catch(async (e) => { console.error(e); if (live.stop) await live.stop().catch(() => {}); process.exit(2) })
