/* M940. Thirty live panels: how long a frame takes, and where the time goes.

     npm run build && node scripts/bench-panels.cjs
     node scripts/bench-panels.cjs --base <a built worktree>   before and after, interleaved
     xvfb-run -a -s "-screen 0 1700x1100x24" node scripts/bench-panels.cjs   (Linux)

   perf:stage1 answers "did we meet the limit" for a whole visit. This answers
   "which part of a visit is slow, and what was the app doing": it times the
   phases apart and then runs each again under the profiler.

     bare    the app with no panel open: what this machine can do at best
     rest    thirty agents printing, nobody touching the camera
     fly     the camera flies to another panel (terminals go on and off screen)
     pan     a wheel event every frame
     zoom    the same with ctrl held, which is what a trackpad pinch is: 3% a frame,
             about twice as large in half a second
     pinch   the same at 6% a frame, faster than most hands

   THE NUMBER. Frame deltas from requestAnimationFrame, pooled over every run
   of a tree. The timed pass and the profiled pass are separate: a profiler
   slows what it measures, so no timed frame is ever taken with it on.

   WHERE IT GOES. From the profiled pass, for frames over SLOW_MS only (the
   average frame is not the problem): the window's main thread by kind of work
   (script, style, layout, paint, collection), the functions that held it, and
   how busy the GPU process was in the same moments. A slow frame whose main
   thread was idle was held up by painting, not by the app's code.

   THE MACHINE. A hosted Mac's GPU is virtual, so its figures are compared only
   with another tree's on the same runner in the same job, or with `bare`, never
   with 16.7 ms: a Mac that is slow on an empty app is not slow because of us.
   Trees take turns, run by run, so a machine that slows down slows both.

   Flags: --tree <dir> --base <dir> --panels 30 --runs 2 --seconds 6
          --no-profile --out <file> */
'use strict'

const { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { dirname, join, resolve } = require('node:path')
const os = require('node:os')
const R = require('./lib/real-app.cjs')
const { AGENT_SH } = require('./lib/perf-agent.cjs')
const { SLOW_MS, profiled, stats } = require('./lib/frame-profile.cjs')

const PHASES = ['rest', 'fly', 'pan', 'zoom', 'pinch']
const FLY_EVERY_MS = 1200 // a flight is 300 ms or so; the rest is the arrival, where terminals attach

function flags(argv) {
  const f = { tree: R.ROOT, base: null, panels: 30, runs: 2, seconds: 6, profile: true, out: join(R.ROOT, 'out', 'bench-panels.json') }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const val = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v }
    if (a === '--tree') f.tree = resolve(val())
    else if (a === '--base') f.base = resolve(val())
    else if (a === '--panels') f.panels = Number(val())
    else if (a === '--runs') f.runs = Number(val())
    else if (a === '--seconds') f.seconds = Number(val())
    else if (a === '--out') f.out = resolve(val())
    else if (a === '--no-profile') f.profile = false
    else throw new Error(`unknown flag ${a}`)
  }
  for (const k of ['panels', 'runs', 'seconds']) if (!Number.isInteger(f[k]) || f[k] < 1) throw new Error(`--${k} must be a whole number`)
  return f
}

/* ---- driving ------------------------------------------------------------ */

async function key(app, k, code, modifiers, vk) {
  const base = { modifiers, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }
  await app.page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await app.page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}
async function pastFirstRun(app) {
  await R.waitUntil(() => app.js(`!!document.querySelector('[data-onboard-skip]')`), 4000, 100)
  await app.js(`document.querySelector('[data-onboard-skip]')?.click(), true`)
  if (!(await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 4000, 100))) {
    await key(app, 'Shift', 'ShiftLeft', 0, 16)
    await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 4000, 100)
  }
  await app.js(`document.querySelector('[data-guide-skip]')?.click(), true`)
}

/* rAF deltas for `ms`, with a wheel event a frame when `wheel` names one. */
const frames = (app, ms, wheel) => app.js(`new Promise((resolve) => {
  const host = document.querySelector('.canvas'); const r = host.getBoundingClientRect()
  const dts = []; let last = -1; let t0 = -1; let i = 0
  let hidden = document.visibilityState !== 'visible'
  const bail = setTimeout(() => resolve({ dts, hidden, stalled: true }), ${ms} + 8000)
  const step = (now) => {
    if (t0 < 0) t0 = now
    if (last >= 0) dts.push(now - last)
    last = now; i += 1
    if (document.visibilityState !== 'visible') hidden = true
    if (${JSON.stringify(wheel)} !== null) {
      const sign = i % 40 < 20 ? 1 : -1; const pinch = ${JSON.stringify(wheel)} !== 'pan'; const by = ${JSON.stringify(wheel)} === 'zoom' ? 3 : 6
      host.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaMode: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
        ctrlKey: pinch, deltaX: pinch ? 0 : sign * 24, deltaY: pinch ? sign * by : sign * 12 }))
    }
    if (now - t0 < ${ms}) requestAnimationFrame(step); else { clearTimeout(bail); resolve({ dts, hidden, stalled: false }) }
  }
  requestAnimationFrame(step)
})`)

async function phase(app, name, ids, cursor, ms) {
  if (name === 'rest') return frames(app, ms, null)
  if (name === 'pan' || name === 'zoom' || name === 'pinch') return frames(app, ms, name)
  const timed = frames(app, ms, null)
  const until = Date.now() + ms - FLY_EVERY_MS / 2
  while (Date.now() < until) {
    cursor.k += 1
    await app.control({ verb: 'plan', line: `focus ${ids[(cursor.k * 7) % ids.length]}` }, 10_000)
    await R.sleep(FLY_EVERY_MS)
  }
  return timed
}

/* ---- one run --------------------------------------------------------------- */

const live = { stop: null }

async function runOnce(tree, f, index) {
  const say = (s) => console.log(`[bench ${new Date().toISOString().slice(11, 19)}] ${tree.label} run ${index + 1}: ${s}`)
  const userData = R.scratchUserData('bench')
  const dir = mkdtempSync(join(os.tmpdir(), 'tcbench-'))
  const script = join(dir, 'agent.sh')
  writeFileSync(script, AGENT_SH)
  // Too long for a Unix socket path, so tmux cannot start and the app takes
  // its direct backend: perf-stage1.cjs says why that is the one to time.
  const socket = `bench-${'x'.repeat(120)}`
  const app = R.launchApp({ userData, socket, root: tree.dir })
  live.stop = async () => { await app.kill(); rmSync(dir, { recursive: true, force: true }); R.cleanup(userData, socket) }
  try {
    await app.ready()
    await pastFirstRun(app)
    await app.page.send('Page.bringToFront').catch(() => {})
    const gpu = await app.js(`(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return 'none'; const x = g.getExtension('WEBGL_debug_renderer_info'); const s = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return s })()`)
    const bare = await frames(app, f.seconds * 1000, null)
    if (bare.stalled) throw new Error('frames stopped on an empty app')
    const ids = await R.openPanels(app, f.panels)
    for (let i = 0; i < ids.length; i++) await app.js(`window.canvas.pty.write({ panelId: ${JSON.stringify(ids[i])}, data: ${JSON.stringify(`sh '${script}' 1 ${i}\n`)} }).then(() => true)`)
    say(`${ids.length} agents printing (gpu: ${gpu})`)
    const cursor = { k: 0 }
    // Warm: every phase once, kept out of the numbers (JIT, glyph atlases, scrollback).
    for (const p of PHASES) await phase(app, p, ids, cursor, 3000)
    const out = { tree: tree.label, run: index + 1, gpu, phases: { bare }, profile: {} }
    for (const p of PHASES) {
      const r = await phase(app, p, ids, cursor, f.seconds * 1000)
      if (r.stalled) throw new Error(`frames stopped during ${p}`)
      out.phases[p] = r
    }
    const cost = R.sampleCost(app)
    out.memoryMb = R.processTree(app.pid).filter((x) => /electron|crashpad/i.test(x.comm)).reduce((a, x) => a + x.rssKb, 0) / 1024
    out.processes = cost.processes
    out.live = await app.js(`document.querySelectorAll('.panel__slot').length`)
    if (f.profile && index === 0) for (const p of PHASES) out.profile[p] = await profiled(app, () => phase(app, p, ids, cursor, 3000))
    const sessions = ((await app.control({ verb: 'list' }, 15_000)).sessions || []).length
    if (sessions !== f.panels) throw new Error(`${sessions} sessions at the end, not ${f.panels}`)
    say(['bare', ...PHASES].map((p) => `${p} p95 ${stats(out.phases[p].dts).p95}`).join(', '))
    return out
  } finally {
    await app.quit(20_000).catch(() => app.kill())
    rmSync(dir, { recursive: true, force: true })
    R.cleanup(userData, socket)
    live.stop = null
  }
}

;(async () => {
  const f = flags(process.argv.slice(2))
  const trees = [...(f.base ? [{ label: 'before', dir: f.base }] : []), { label: f.base ? 'after' : 'tree', dir: f.tree }]
  for (const t of trees) if (!existsSync(join(t.dir, 'out', 'main', 'index.js'))) throw new Error(`no build in ${t.dir}: run npm run build there first`)
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { void (async () => { if (live.stop) await live.stop(); process.exit(130) })() })
  const runs = []
  for (let i = 0; i < f.runs; i++) for (const t of i % 2 ? [...trees].reverse() : trees) runs.push(await runOnce(t, f, i))

  const summary = {}
  console.log(`\n${f.panels} live panels, ${f.runs} runs of ${f.seconds} s a phase, ${process.platform} ${os.cpus()[0]?.model}, gpu ${runs[0].gpu}`)
  console.log(['phase', 'tree', 'frames', 'fps', 'p50', 'p95', 'p99', 'max', `>${SLOW_MS}ms %`].map((x) => x.padEnd(9)).join(''))
  for (const p of ['bare', ...PHASES]) for (const t of trees) {
    const mine = runs.filter((r) => r.tree === t.label)
    const s = stats(mine.flatMap((r) => r.phases[p].dts))
    s.hidden = mine.some((r) => r.phases[p].hidden)
    ;(summary[t.label] ??= {})[p] = s
    console.log([p, t.label, s.frames, s.fps, s.p50, s.p95, s.p99, s.max, s.slowPct].map((x) => String(x).padEnd(9)).join('') + (s.hidden ? ' WINDOW HIDDEN: these time a throttle' : ''))
  }
  for (const t of trees) { const m = runs.filter((r) => r.tree === t.label).map((r) => Math.round(r.memoryMb)); summary[t.label].memoryMb = m; console.log(`memory ${t.label}: ${m.join(', ')} MB`) }
  for (const r of runs) for (const [p, a] of Object.entries(r.profile)) {
    if (!a) continue
    console.log(`\nWHERE ${r.tree} ${p}: ${a.slowFrames} of ${a.frames} frames over ${SLOW_MS} ms, mean ${a.slowMeanMs} ms. Milliseconds a slow frame:`)
    console.log(`  main thread   ${JSON.stringify(a.mainPerSlowFrameMs)}`)
    console.log(`  other threads ${JSON.stringify(a.otherThreadsPerSlowFrameMs)}`)
    console.log(`  in itself     ${a.selfPerSlowFrameMs.slice(0, 14).map(([k, ms]) => `${ms} ${k}`).join(' | ')}`)
    console.log(`  with callees  ${a.inclusivePerSlowFrameMs.map(([k, ms]) => `${ms} ${k}`).join(' | ')}`)
  }
  mkdirSync(dirname(f.out), { recursive: true })
  writeFileSync(f.out, JSON.stringify({ at: new Date().toISOString(), flags: f, summary, profiles: runs.map((r) => ({ tree: r.tree, run: r.run, profile: r.profile })) }, null, 2))
  console.log(`\nJSON: ${f.out}`)
})().catch(async (e) => { console.error(e); if (live.stop) await live.stop().catch(() => {}); process.exit(2) })
