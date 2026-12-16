/* Stage 1's performance limit: frame time and memory with 30 live panels,
   the Stage 1 branch against main, on the same machine.

   Run with (both trees built first; the baseline is a worktree of main):
     npm run build && npm run build:studio
     (cd <main worktree> && npm run build)
     npm run perf:stage1 -- --main <main worktree>

   THE LIMITS. They were set before this harness was built and are not tuned
   after seeing results: at 30 live panels,
     - frame time p95 ≤ 16.7 ms, and ≤ 10% above main on the same machine;
     - memory (the whole process tree's resident size, as `ps` shows it)
       ≤ 10% above main.
   If Stage 1 fails one, the numbers say so; the limit, the panel count and
   the scenario stay as they are. */
'use strict'

/* At 30 live panels: frame time p95 ≤ 16.7 ms, and ≤ 10% above main on the
   same machine; memory (the whole process tree's resident size, as `ps`
   shows it) ≤ 10% above main. */
const PANELS = 30
const LIMITS = Object.freeze({
  frameP95Ms: 16.7,
  frameP95OverMain: 0.10,
  memoryOverMain: 0.10
})

/* WHAT THIS RUNS, AND WHY THAT.

   Each run launches a BUILT app (out/main/index.js of a tree) through
   scripts/lib/real-app.cjs, the M653 launcher soak uses: a throwaway
   --user-data-dir, a scratch tmux socket, DevTools on a free port. It drives
   the app from outside (the control socket, DevTools) and measures it from
   outside (`ps`), so nothing compiled into either tree is asked to be honest
   about itself.

   A  "the canvas everyone has": 30 terminal panels, each running a small
      loop that prints the way an agent does — a burst of lines between OSC
      133 prompt marks, then a pause, and now and then an OSC 9 notification —
      while the camera moves between them the way a person checks in: focus a
      panel (the camera flies there), then pan or pinch. Run on main and on
      the branch, same steps, same seed. Every user pays for this one.
   B  "a canvas with kits" (branch only): 20 such terminals and 10 kit panels,
      turned on the way verify:app-kits:electron turns them on (the switch
      file the review sheet's Turn on writes, then `tc kit add` over the
      socket). Chart and the other crash-free kits; crash-test never. A kit
      that needs WebGL is left out when the page gets no WebGL context, and
      the run says so. Compared against main's A: 30 panels either way.
   C  (branch only) A, with the Command page open for part of the run (⌘⇧K,
      walking the asks with ⌘] the way the page is used), so its frames are
      timed too. Its canvas part and its page part are reported apart.

   Main runs A only (it has no kits and no Command page). Runs are
   interleaved — main A, branch A, B, C, then again — so a machine that gets
   busier halfway through spreads over every row instead of deciding one.
   Every number in the table is the MEDIAN OF RUNS (at least 3).

   THE BACKEND. Direct by default: the scratch tmux socket is given a name
   longer than a Unix socket path may be, so tmux cannot start and the app
   falls back to the direct backend, as it does on a machine without tmux
   (the trick scripts/app-command-live.cjs uses). On tmux, the agent signals
   this scenario prints never reach the app — tmux 3.4 does not pass OSC 9,
   99 or 777 through to the pane's reader — so a tmux run would time a Stage
   1 that reads nothing. `--backend tmux` runs it on tmux anyway, for a
   person who wants that number. Either way the backend each tree actually
   started on is checked, and a run on the wrong one is refused.

   FRAMES are timed where they are painted: requestAnimationFrame deltas in
   the window's renderer, over fixed windows while the camera moves (the same
   measure real-app.cjs's wheelFrames and the studio's perf.live take).
   p50/p95/max. When the page's GPU is software (no WebGL context, or a
   SwiftShader/llvmpipe/paravirtual renderer: a VM, xvfb), frame times say nothing about
   the app, so they are recorded and reported as not meaningful, and neither
   frame limit is passed or failed. The memory limit still applies. The same
   goes for a window that was hidden or behind another while it was timed:
   Chromium throttles its frames. So on a Mac, leave the app's window in
   front and the machine alone for the ~25 minutes a full run takes.

   MEMORY is sampled with `ps` after a warm-up, several times, median. The
   tree is the app's own processes: main and every Electron helper under it
   (GPU, utility, each renderer, each kit frame's process). On the direct
   backend the panels' shells and their loops are children of main too; they
   are the same on both trees, so counting them would only water down the
   percentage. They are reported beside it, never inside it. Also reported:
   the window renderer's JS heap (performance.memory, precise) and the
   process count.

   Linux, headless (no display, no GPU; node-pty may need a local build):
     unset ELECTRON_RUN_AS_NODE; xvfb-run -a -s "-screen 0 1700x1100x24" \
       node scripts/perf-stage1.cjs --main <main worktree>
   Nothing Linux-specific is in this file: real-app.cjs adds --no-sandbox on
   Linux only, and a node-pty build kept elsewhere is reached through the
   environment (NODE_OPTIONS=--require <shim>), which the app inherits.

   Flags:
     --main <dir>        the baseline tree (a built worktree of main). Without
                         it only --tree runs, and the vs-main limits are not
                         measured.
     --tree <dir>        the tree under test (default: this checkout)
     --scenarios A,B,C   which scenarios the tree under test runs (default all)
     --runs <n>          runs of each (default 3; fewer is refused unless --smoke)
     --seed <n>          the agents' seed (default 1)
     --backend direct|tmux   (default direct, see above)
     --out <file>        the JSON (default out/perf-stage1/perf-stage1.json)
     --smoke             one short run of each, to prove the harness: nothing
                         is judged */

const { execFileSync } = require('node:child_process')
const { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } = require('node:fs')
const { basename, dirname, join, resolve } = require('node:path')
const os = require('node:os')
const R = require('./lib/real-app.cjs')

/* ---- flags ----------------------------------------------------------- */

function flags(argv) {
  const f = { main: null, tree: R.ROOT, scenarios: ['A', 'B', 'C'], runs: 3, seed: 1, backend: 'direct', out: join(R.ROOT, 'out', 'perf-stage1', 'perf-stage1.json'), smoke: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const val = () => { const v = argv[++i]; if (v === undefined) throw new Error(`${a} needs a value`); return v }
    if (a === '--main') f.main = resolve(val())
    else if (a === '--tree') f.tree = resolve(val())
    else if (a === '--scenarios') f.scenarios = val().split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
    else if (a === '--runs') f.runs = Number(val())
    else if (a === '--seed') f.seed = Number(val())
    else if (a === '--backend') f.backend = val()
    else if (a === '--out') f.out = resolve(val())
    else if (a === '--smoke') f.smoke = true
    else if (a === '--help' || a === '-h') { f.help = true }
    else throw new Error(`unknown flag ${a}`)
  }
  if (f.smoke) f.runs = 1
  if (!Number.isInteger(f.runs) || f.runs < 1) throw new Error('--runs must be a whole number')
  if (!f.smoke && f.runs < 3) throw new Error('--runs under 3 lets one noisy run decide a row; use --smoke to prove the harness')
  if (!Number.isInteger(f.seed)) throw new Error('--seed must be a whole number')
  if (f.backend !== 'direct' && f.backend !== 'tmux') throw new Error('--backend is direct or tmux')
  for (const s of f.scenarios) if (!['A', 'B', 'C'].includes(s)) throw new Error(`no scenario ${s}`)
  return f
}

/* ---- the scenario's clock ---------------------------------------------- */

/* Fixed before any measured run, the same for every tree. A smoke run
   shortens them to prove the harness and judges nothing. */
const SCRIPT = (smoke) => ({
  warmupMs: smoke ? 10_000 : 60_000, // visits before anything is measured: scrollback, xterm buffers and V8 settle
  visitMs: 3_000, //                     one check-in: the focus fly, then the wheel
  flyMs: 1_000, //                       how long into a visit the wheel starts
  visits: smoke ? 4 : 12, //             measured visits
  memoryEvery: 2, //                     a `ps` sample after every 2nd measured visit
  commandMs: smoke ? 4_000 : 12_000, //  C: how long the Command page is open, timed
  commandKeyMs: 400, //                  C: a ⌘] (next ask) this often while it is open
  commandSamples: smoke ? 1 : 4, //      C: `ps` samples while it is open
  kitSettleMs: smoke ? 3_000 : 8_000 //  B: settle before and after the kits, for the per-kit cost
})
const KIT_PANELS = 10
const B_TERMINALS = PANELS - KIT_PANELS
/* Every built kit but crash-test, in the order a B canvas cycles through
   them: 10 panels are chart, vision, scene, shader, chart, … */
const KIT_ORDER = ['chart', 'vision', 'scene', 'shader']
const NEEDS_WEBGL = new Set(['scene', 'shader'])
const STRIDE = 7 // the camera visits panel (k * STRIDE) mod n: a person jumping around, not a sweep

/* ---- the agent loop ----------------------------------------------------- */

/* One agent's terminal, deterministic from (seed, panel index): a burst of
   2–25 lines between OSC 133 prompt marks (A, B, C, then D with the exit
   code), a pause of 0.4–1.6 s, and about one turn in 25 an OSC 9
   notification. POSIX sh only, so the login shell does not matter (zsh,
   bash, dash). It stops by itself when its own file is gone, so a run that
   is killed leaves no loop printing into nothing. */
const AGENT_SH = `#!/bin/sh
seed=$1; me=$2
r=$(( (seed * 7919 + me * 104729 + 12345) % 2147483647 ))
n=0
while [ -f "$0" ]; do
  n=$((n + 1))
  printf '\\033]133;A\\007agent %s> \\033]133;B\\007' "$me"
  r=$(( (r * 1103515245 + 12345) % 2147483648 )); lines=$(( 2 + r % 24 ))
  printf 'turn %d, %d steps\\n\\033]133;C\\007' "$n" "$lines"
  i=0
  while [ $i -lt $lines ]; do
    r=$(( (r * 1103515245 + 12345) % 2147483648 ))
    set -- reading writing testing editing searching planning checking building
    shift $(( r % 8 ))
    printf '  %4d.%-3d %-9s src/module_%03d.ts  +%d -%d  %08x\\n' "$n" "$i" "$1" $(( r % 512 )) $(( r % 40 )) $(( r % 17 )) "$r"
    i=$((i + 1))
  done
  printf '\\033]133;D;0\\007'
  r=$(( (r * 1103515245 + 12345) % 2147483648 ))
  if [ $(( r % 25 )) -eq 0 ]; then printf '\\033]9;Agent %s: may I apply turn %d?\\007' "$me" "$n"; fi
  r=$(( (r * 1103515245 + 12345) % 2147483648 )); ms=$(( 400 + r % 1200 ))
  sleep $(( ms / 1000 )).$(( ms % 1000 / 100 ))$(( ms % 100 / 10 ))$(( ms % 10 ))
done
`

/* ---- measuring ---------------------------------------------------------- */

const median = (xs) => { const s = xs.filter((x) => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b); return s.length === 0 ? null : s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }
/* The same index real-app.cjs's frameStats and the studio's p95 take, unrounded. */
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
function frameStats(dts) {
  if (dts.length === 0) return null
  const s = [...dts].sort((a, b) => a - b)
  return { frames: s.length, p50Ms: pct(s, 0.5), p95Ms: pct(s, 0.95), p99Ms: pct(s, 0.99), maxMs: s[s.length - 1], over33Ms: s.filter((d) => d > 33.4).length }
}

/* The app's own processes and the panels' processes, apart. An app process
   is the Electron binary or one of its helpers (`electron` on Linux, the
   Electron and Electron Helper (…) executables on a Mac, Chromium's
   crashpad handler); anything else under main is a terminal's (a shell, its
   loop, a tmux client) and so is everything under that. */
const APP_EXE = /^(electron|electron helper.*|chrome_crashpad.*)$/i
function costNow(pid) {
  const rows = R.processTree(pid)
  if (rows.length === 0) return null
  const app = new Set([pid])
  const pty = new Set()
  for (const r of rows) {
    if (r.pid === pid) continue
    if (pty.has(r.ppid) || !APP_EXE.test(basename(r.comm.trim()))) pty.add(r.pid)
    else if (app.has(r.ppid)) app.add(r.pid)
  }
  const sum = (set) => Math.round(rows.filter((r) => set.has(r.pid)).reduce((a, r) => a + r.rssKb, 0) / 1024)
  const types = typesOf([...app])
  return {
    at: Date.now(), appRssMb: sum(app), appProcesses: app.size, ptyRssMb: sum(pty), ptyProcesses: pty.size, mainRssMb: Math.round(rows[0].rssKb / 1024),
    procs: rows.filter((r) => app.has(r.pid)).map((r) => ({ pid: r.pid, type: types.get(r.pid) ?? '?', rssMb: Math.round(r.rssKb / 1024) })),
    pty: rows.filter((r) => pty.has(r.pid)).map((r) => ({ pid: r.pid, comm: r.comm }))
  }
}
/* Each app process's role, from Chromium's own --type switch: main (none),
   zygote, gpu-process, utility (with its sub-type), renderer, crashpad. */
function typesOf(pids) {
  let text = ''
  try { text = execFileSync('ps', ['-o', 'pid=,args=', '-p', pids.join(',')], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }) } catch (e) { text = String(e.stdout || '') }
  const out = new Map()
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line)
    if (!m) continue
    const t = /--type=([\w-]+)/.exec(m[2])
    const u = /--utility-sub-type=([\w.]+)/.exec(m[2])
    out.set(Number(m[1]), t ? `${t[1]}${u ? `:${u[1]}` : ''}` : /crashpad/i.test(m[2]) ? 'crashpad' : 'main')
  }
  return out
}
const pageNow = (app) => app.js(`({ heapMb: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null, domNodes: document.getElementsByTagName('*').length })`).catch(() => ({ heapMb: null, domNodes: null }))
async function sample(app, label) {
  const c = costNow(app.pid)
  const p = await pageNow(app)
  return { label, appRssMb: c?.appRssMb ?? null, appProcesses: c?.appProcesses ?? null, ptyRssMb: c?.ptyRssMb ?? null, ptyProcesses: c?.ptyProcesses ?? null, mainRssMb: c?.mainRssMb ?? null, heapMb: p.heapMb, domNodes: p.domNodes, procs: c?.procs ?? [] }
}
const sampleMedian = (samples) => samples.length === 0 ? null : {
  samples: samples.length,
  appRssMb: median(samples.map((s) => s.appRssMb)),
  appProcesses: median(samples.map((s) => s.appProcesses)),
  ptyRssMb: median(samples.map((s) => s.ptyRssMb)),
  ptyProcesses: median(samples.map((s) => s.ptyProcesses)),
  mainRssMb: median(samples.map((s) => s.mainRssMb)),
  heapMb: median(samples.map((s) => s.heapMb)),
  domNodes: median(samples.map((s) => s.domNodes)),
  // RSS by process role (renderer counts every renderer: the window's and each kit site's).
  byTypeMb: Object.fromEntries([...new Set(samples.flatMap((s) => (s.procs || []).map((q) => q.type)))].sort().map((t) =>
    [t, median(samples.map((s) => (s.procs || []).filter((q) => q.type === t).reduce((a, q) => a + q.rssMb, 0)))]))
}

/* rAF deltas for `ms`, in the page, where a dropped frame is felt. From
   `wheelAfterMs` on, a wheel event every frame — a pan that swings back and
   forth, or (ctrl held, which is what a trackpad pinch IS) a zoom out and
   back. `wheel: false` for a page that covers the canvas. Resolves with what
   it has if frames stop coming, and says so. `hidden` says the window was
   hidden or occluded at some point (a window behind another on a Mac):
   Chromium throttles such a window's frames, so they time the throttle, not
   the app. */
const frameWindow = (app, { ms, wheelAfterMs = 0, wheel = true, pinch = false }) => app.js(`new Promise((resolve) => {
  const host = ${wheel ? `document.querySelector('.canvas')` : 'null'}
  const r = host ? host.getBoundingClientRect() : null
  const dts = []; let last = -1; let t0 = -1; let i = 0
  let hidden = document.visibilityState !== 'visible'
  const seen = () => { if (document.visibilityState !== 'visible') hidden = true }
  document.addEventListener('visibilitychange', seen)
  const done = (stalled) => { document.removeEventListener('visibilitychange', seen); seen(); resolve({ dts, stalled, hidden }) }
  const bail = setTimeout(() => done(true), ${ms} + 5000)
  const step = (now) => {
    if (t0 < 0) t0 = now
    if (last >= 0) dts.push(now - last)
    last = now
    if (host && now - t0 >= ${wheelAfterMs}) {
      i += 1
      const sign = i % 40 < 20 ? 1 : -1
      host.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaMode: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
        ctrlKey: ${pinch}, deltaX: ${pinch ? '0' : 'sign * 24'}, deltaY: ${pinch ? 'sign * 6' : 'sign * 12'} }))
    }
    if (now - t0 < ${ms}) requestAnimationFrame(step); else { clearTimeout(bail); done(false) }
  }
  requestAnimationFrame(step)
})`)

/* What the page's GPU is. Software when there is no WebGL context at all or
   the renderer is a software rasterizer. The context is given back at once:
   the app budgets its own WebGL contexts (lod.ts) and this is not one. */
const gpuOf = (app) => app.js(`(() => {
  const c = document.createElement('canvas')
  const g = c.getContext('webgl2') || c.getContext('webgl')
  if (!g) return { webgl: false, renderer: 'none (no WebGL context)', vendor: '' }
  const x = g.getExtension('WEBGL_debug_renderer_info')
  const out = { webgl: true, renderer: String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)), vendor: String(g.getParameter(x ? x.UNMASKED_VENDOR_WEBGL : g.VENDOR)) }
  const lose = g.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext()
  return out
})()`)
/* M900: a paravirtual GPU is a VM's too (Apple's Virtualization framework,
   which is what a hosted macOS runner is). It gives the page a WebGL context,
   so it used to be judged against the 16.7 ms limit and missed it at 68 to
   200 ms p95 on a machine no person uses the app on. */
const isSoftware = (gpu) => !gpu.webgl || /swiftshader|llvmpipe|softpipe|software|basic render|paravirtual/i.test(`${gpu.renderer} ${gpu.vendor}`)

/* ---- driving the app ---------------------------------------------------- */

const META = 4
const SHIFT = 8
async function key(app, k, code, modifiers, vk) {
  const base = { modifiers, key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }
  await app.page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
  await app.page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
}
const commandKey = (app) => key(app, 'K', 'KeyK', META | SHIFT, 75) // ⌘⇧K: Command, and back
const nextAskKey = (app) => key(app, ']', 'BracketRight', META, 221) // ⌘]: the next ask
const onCommand = (app) => app.js(`!!document.querySelector('[data-command-host]')`)

/* A scratch userData is a first launch: the setup card, the splash and the
   first-canvas tour are each left the way a person leaves them (the
   verify:app-kits:electron dance). */
async function pastFirstRun(app) {
  await R.waitUntil(() => app.js(`!!document.querySelector('[data-onboard-skip]')`), 4000, 100)
  await app.js(`document.querySelector('[data-onboard-skip]')?.click(), true`)
  if (!(await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 4000, 100))) {
    await key(app, 'Shift', 'ShiftLeft', 0, 16)
    await R.waitUntil(() => app.js(`!document.querySelector('.startup-splash')`), 4000, 100)
  }
  await app.js(`document.querySelector('[data-guide-skip]')?.click(), true`)
}

const startAgent = (app, id, script, seed, index) =>
  app.js(`window.canvas.pty.write({ panelId: ${JSON.stringify(id)}, data: ${JSON.stringify(`sh '${script}' ${seed} ${index}\n`)} }).then(() => true)`)

/* One check-in: the camera flies to the panel (the `focus` verb an agent's
   plan line would use), then a pan or a pinch; frames timed throughout. */
async function visit(app, id, k, S) {
  const timed = frameWindow(app, { ms: S.visitMs, wheelAfterMs: S.flyMs, pinch: k % 3 === 2 })
  const went = await app.control({ verb: 'plan', line: `focus ${id}` }, 10_000)
  const r = await timed
  return { dts: r.dts, stalled: r.stalled, hidden: r.hidden, focused: went.ok === true }
}

const dirBytes = (dir) => {
  let total = 0
  const walk = (d) => { let names; try { names = readdirSync(d) } catch { return } for (const n of names) { const p = join(d, n); let st; try { st = statSync(p) } catch { continue } if (st.isDirectory()) walk(p); else total += st.size } }
  walk(dir)
  return total
}

/* A shell left by a run that could not quit cleanly is killed by pid — only
   while that pid is still the process recorded, never one that reused it —
   and its loop also stops on its own once its script is gone. */
function sweep(procs) {
  for (const { pid, comm } of procs) {
    let now = ''
    try { now = execFileSync('ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8' }).trim() } catch { continue }
    if (now !== comm.trim()) continue
    try { process.kill(pid, 'SIGKILL') } catch { /* gone */ }
  }
}

/* ---- one run ------------------------------------------------------------ */

async function runOnce(ctx, tree, scenario, runIndex) {
  const { S, seed, backend } = ctx
  const log = (line) => console.log(`[perf ${new Date().toISOString().slice(11, 19)}] ${tree.label} ${scenario} run ${runIndex + 1}: ${line}`)
  const userData = R.scratchUserData('perf')
  const loopDir = mkdtempSync(join(os.tmpdir(), 'tcperf-'))
  const script = join(loopDir, 'agent.sh')
  writeFileSync(script, AGENT_SH)
  // Over the ~104-byte sun_path cap on every platform: tmux cannot start, and
  // the app takes the direct backend. A real name for --backend tmux.
  const socket = backend === 'direct' ? `perf-${'x'.repeat(120)}` : `tc-perf-${process.pid}-${runIndex}`
  if (scenario === 'B') {
    // The switch the review sheet's Turn on writes, before launch (the
    // verify:app-kits:electron setup): every kit this canvas may add.
    writeFileSync(join(userData, 'kit-switches.json'), JSON.stringify({ enabled: KIT_ORDER, granted: Object.fromEntries(KIT_ORDER.map((n) => [n, NEEDS_WEBGL.has(n) ? ['gpu-heavy'] : []])) }))
  }
  const app = R.launchApp({ userData, socket, root: tree.dir })
  ctx.live = { app, userData, socket, loopDir }
  // The machine's load at both ends: a run beside someone else's build is
  // noisier, and the JSON should let a reader see that.
  const run = { tree: tree.label, scenario, run: runIndex + 1, ok: false, error: null, phases: {}, notes: [], loadAvgStart: os.loadavg().map((x) => Math.round(x * 100) / 100) }
  let ptyProcs = []
  try {
    await app.ready()
    const seen = (/backend=(\w+)/.exec(app.out()) || [])[1] ?? null
    run.backend = seen
    if (seen !== backend) throw new Error(`the app started on the ${seen} backend, not ${backend}`)
    await pastFirstRun(app)
    // In front, so no other window occludes it while frames are timed.
    await app.page.send('Page.bringToFront').catch(() => {})
    run.gpu = await gpuOf(app)
    run.softwareGpu = isSoftware(run.gpu)
    run.window = await app.js(`({ width: innerWidth, height: innerHeight, devicePixelRatio })`)

    const terminals = scenario === 'B' ? B_TERMINALS : PANELS
    const t0 = Date.now()
    const ids = await R.openPanels(app, terminals)
    for (let i = 0; i < ids.length; i++) await startAgent(app, ids[i], script, seed, i)
    log(`${ids.length} terminals live in ${Math.round((Date.now() - t0) / 1000)} s, agents started (gpu: ${run.gpu.renderer})`)
    const order = [...ids]

    if (scenario === 'B') {
      const kits = []
      const skipped = []
      for (let i = 0; kits.length < KIT_PANELS && i < KIT_PANELS * KIT_ORDER.length; i++) {
        const name = KIT_ORDER[i % KIT_ORDER.length]
        if (NEEDS_WEBGL.has(name) && !run.gpu.webgl) { if (!skipped.includes(name)) skipped.push(name); continue }
        kits.push(name)
      }
      if (skipped.length > 0) run.notes.push(`left out ${skipped.join(' and ')}: ${skipped.length === 1 ? 'it needs' : 'they need'} WebGL, and this GPU gives the page no WebGL context`)
      run.kitsSkipped = skipped
      await R.sleep(S.kitSettleMs)
      const before = []
      for (let i = 0; i < 3; i++) { before.push(await sample(app, 'before-kits')); await R.sleep(500) }
      // The window's own clock: its longest gap between 200 ms ticks, and when the
      // first kit frame left the shared site, to tell a blocked window from a
      // blocked kit process when a stall moves kits.
      await app.js(`(() => { const g = window.__perfGap = { maxMs: 0, at: 0, movedAt: 0 }; let last = performance.now(); setInterval(() => { const n = performance.now(); if (n - last > g.maxMs) { g.maxMs = Math.round(n - last); g.at = Date.now() } last = n; if (!g.movedAt && [...document.querySelectorAll('[data-kit-node] iframe')].some((f) => f.src && !f.src.includes('//shared.kits/'))) g.movedAt = Date.now() }, 200); return true })()`)
      const added = []
      for (const name of kits) {
        const r = await app.control({ verb: 'kit', op: 'add', name })
        if (!r.ok) throw new Error(`tc kit add ${name} refused: ${r.error}`)
        added.push(r.id)
      }
      const allRunning = await R.waitUntil(async () => {
        const states = await app.js(`Object.fromEntries([...document.querySelectorAll('[data-kit-node]')].map((n) => [n.getAttribute('data-kit-panel'), n.getAttribute('data-kit-state')]))`)
        return added.every((id) => states[id] === 'running') ? states : false
      }, 30_000, 250)
      if (!allRunning) throw new Error(`not every kit panel reached running: ${JSON.stringify(await app.js(`[...document.querySelectorAll('[data-kit-node]')].map((n) => [n.getAttribute('data-kit-panel'), n.getAttribute('data-kit-state'), n.querySelector('[data-kit-words]')?.textContent ?? ''])`))}`)
      await R.sleep(S.kitSettleMs)
      const after = []
      for (let i = 0; i < 3; i++) { after.push(await sample(app, 'after-kits')); await R.sleep(500) }
      const b = sampleMedian(before)
      const a = sampleMedian(after)
      // The processes that came with the kits (kit frames are out-of-process:
      // a sandboxed tc-kit:// frame is its own site), and what they hold.
      const had = new Set(before.flatMap((x) => x.procs.map((q) => q.pid)))
      const fresh = after.map((x) => x.procs.filter((q) => !had.has(q.pid)))
      run.kits = {
        added: kits, ids: added,
        before: b, after: a,
        perKitAppRssMb: (a.appRssMb - b.appRssMb) / added.length,
        addedAppProcesses: a.appProcesses - b.appProcesses,
        newProcesses: fresh[fresh.length - 1],
        newProcessesRssMb: median(fresh.map((ps) => ps.reduce((t, q) => t + q.rssMb, 0))),
        perKitHeapMb: (a.heapMb - b.heapMb) / added.length
      }
      order.push(...added)
      log(`${added.length} kit panels running (${kits.join(', ')}): app RSS ${b.appRssMb} → ${a.appRssMb} MB, processes ${b.appProcesses} → ${a.appProcesses}`)
    }

    // ---- warm-up: the same check-ins, nothing kept -----------------------
    let k = 0
    const warmEnd = Date.now() + S.warmupMs
    while (Date.now() < warmEnd) { await visit(app, order[(k * STRIDE) % order.length], k, S); k += 1 }
    log(`warmed up (${k} visits)`)

    // ---- measured ---------------------------------------------------------
    const canvas = { dts: [], samples: [], stalls: 0, hidden: 0, unfocused: 0 }
    const page = { dts: [], samples: [], stalls: 0, hidden: 0, keys: 0 }
    for (let v = 0; v < S.visits; v++) {
      if (scenario === 'C' && v === S.visits / 2) {
        // The Command page, open for a fixed window in the middle of the run.
        await commandKey(app)
        if (!(await R.waitUntil(() => onCommand(app), 5000, 50))) throw new Error('⌘⇧K did not open the Command page')
        await R.sleep(500)
        run.commandLanes = await app.js(`Object.fromEntries([...document.querySelectorAll('[data-command-lane]')].map((e) => [e.getAttribute('data-command-lane'), e.querySelectorAll('[data-command-card]').length]))`)
        const timed = frameWindow(app, { ms: S.commandMs, wheel: false })
        const until = Date.now() + S.commandMs
        const sampleAt = Array.from({ length: S.commandSamples }, (_, i) => Date.now() + ((i + 1) * S.commandMs) / (S.commandSamples + 1))
        while (Date.now() < until) {
          await nextAskKey(app); page.keys += 1
          if (sampleAt.length > 0 && Date.now() >= sampleAt[0]) { sampleAt.shift(); page.samples.push(await sample(app, 'command')) }
          await R.sleep(S.commandKeyMs)
        }
        const r = await timed
        page.dts.push(...r.dts); if (r.stalled) page.stalls += 1; if (r.hidden) page.hidden += 1
        await commandKey(app)
        if (!(await R.waitUntil(async () => !(await onCommand(app)), 5000, 50))) throw new Error('⌘⇧K did not close the Command page')
        await R.sleep(300)
      }
      const id = order[(k * STRIDE) % order.length]
      const r = await visit(app, id, k, S)
      k += 1
      canvas.dts.push(...r.dts); if (r.stalled) canvas.stalls += 1; if (r.hidden) canvas.hidden += 1; if (!r.focused) canvas.unfocused += 1
      if ((v + 1) % S.memoryEvery === 0) canvas.samples.push(await sample(app, 'canvas'))
    }
    if (app.exit() !== null) throw new Error(`the app exited ${JSON.stringify(app.exit())} during the run`)

    const sessions = ((await app.control({ verb: 'list' }, 15_000)).sessions || []).length
    run.sessionsAtEnd = sessions
    if (sessions !== terminals) throw new Error(`main lists ${sessions} sessions at the end, not ${terminals}: a terminal's process died`)
    run.wantsYouAtEnd = await app.js(`document.querySelectorAll('.panel--agent-wants-you').length`)
    // Which process each kit frame ended in: the shared site, or its own after a stall.
    if (scenario === 'B') run.windowClockAtEnd = await app.js(`window.__perfGap ?? null`)
    if (scenario === 'B') run.kitSitesAtEnd = await app.js(`(() => { const c = {}; for (const f of document.querySelectorAll('[data-kit-node] iframe')) { let h = 'none'; try { h = new URL(f.src).host } catch {} c[h] = (c[h] || 0) + 1 } return c })()`)
    run.userDataMb = Math.round((dirBytes(userData) / 1048576) * 10) / 10
    const phase = (p, name) => ({
      name,
      frames: frameStats(p.dts),
      stalledWindows: p.stalls,
      hiddenWindows: p.hidden,
      memory: sampleMedian(p.samples),
      raw: { samples: p.samples }
    })
    run.phases.canvas = { ...phase(canvas, 'canvas'), visitsNotFocused: canvas.unfocused }
    if (scenario === 'C') run.phases.command = { ...phase(page, 'command'), keys: page.keys }
    run.ok = true
    const f = run.phases.canvas.frames
    log(`canvas frames p95 ${f ? f.p95Ms.toFixed(1) : '-'} ms; app RSS ${run.phases.canvas.memory?.appRssMb} MB in ${run.phases.canvas.memory?.appProcesses} processes; heap ${run.phases.canvas.memory?.heapMb?.toFixed(1)} MB`)
    if (scenario === 'C') { const g = run.phases.command.frames; log(`command page frames p95 ${g ? g.p95Ms.toFixed(1) : '-'} ms; app RSS ${run.phases.command.memory?.appRssMb} MB`) }
    ptyProcs = costNow(app.pid)?.pty ?? []
    run.loadAvgEnd = os.loadavg().map((x) => Math.round(x * 100) / 100)
  } catch (error) {
    run.error = String(error && error.stack || error)
    run.appOutputTail = app.out().slice(-2000)
    log(`FAILED: ${String(error && error.message || error)}`)
    ptyProcs = costNow(app.pid)?.pty ?? ptyProcs
  } finally {
    await app.quit(30_000).catch(() => app.kill())
    rmSync(loopDir, { recursive: true, force: true })
    sweep(ptyProcs)
    R.cleanup(userData, socket)
    ctx.live = null
  }
  return run
}

/* ---- the table and the verdicts ----------------------------------------- */

function rowOf(runs, phase) {
  const ok = runs.filter((r) => r.ok && r.phases[phase])
  if (ok.length === 0) return null
  const f = (key) => median(ok.map((r) => r.phases[phase].frames?.[key]))
  const m = (key) => median(ok.map((r) => r.phases[phase].memory?.[key]))
  return {
    runs: ok.length,
    failedRuns: runs.length - ok.length,
    softwareGpu: ok.some((r) => r.softwareGpu),
    hiddenWindows: ok.reduce((a, r) => a + (r.phases[phase].hiddenWindows ?? 0), 0),
    gpu: [...new Set(ok.map((r) => r.gpu?.renderer))].join(' | '),
    frames: { p50Ms: f('p50Ms'), p95Ms: f('p95Ms'), p99Ms: f('p99Ms'), maxMs: f('maxMs'), frames: f('frames') },
    memory: {
      appRssMb: m('appRssMb'), appProcesses: m('appProcesses'), heapMb: m('heapMb'), mainRssMb: m('mainRssMb'), ptyRssMb: m('ptyRssMb'), ptyProcesses: m('ptyProcesses'), domNodes: m('domNodes'),
      byTypeMb: Object.fromEntries([...new Set(ok.flatMap((r) => Object.keys(r.phases[phase].memory?.byTypeMb ?? {})))].sort().map((t) => [t, median(ok.map((r) => r.phases[phase].memory?.byTypeMb?.[t]))]))
    },
    perRun: ok.map((r) => ({ run: r.run, p95Ms: r.phases[phase].frames?.p95Ms ?? null, appRssMb: r.phases[phase].memory?.appRssMb ?? null }))
  }
}

function judge(row, base, smoke) {
  const v = (verdict, detail) => ({ verdict, ...detail })
  if (smoke) {
    const nj = v('not measured', { why: 'a smoke run: nothing is judged' })
    return { frameP95: nj, frameVsMain: nj, memoryVsMain: nj }
  }
  const out = {}
  const p95 = row.frames.p95Ms
  if (row.softwareGpu || (base && base.softwareGpu)) {
    const why = `software GPU (${row.gpu}): frame times are not meaningful here`
    out.frameP95 = v('not measured', { why, valueMs: p95 })
    out.frameVsMain = v('not measured', { why, valueMs: p95, mainMs: base ? base.frames.p95Ms : null })
  } else if (row.hiddenWindows > 0 || (base && base.hiddenWindows > 0)) {
    const why = 'the window was hidden or behind another while frames were timed, so they timed Chromium\'s throttle: run again with the window in front'
    out.frameP95 = v('not measured', { why, valueMs: p95 })
    out.frameVsMain = v('not measured', { why, valueMs: p95, mainMs: base ? base.frames.p95Ms : null })
  } else {
    out.frameP95 = p95 === null ? v('not measured', { why: 'no frames' }) : v(p95 <= LIMITS.frameP95Ms ? 'pass' : 'fail', { valueMs: p95, limitMs: LIMITS.frameP95Ms })
    if (!base) out.frameVsMain = v('not measured', { why: 'no --main run' })
    else {
      const over = p95 / base.frames.p95Ms - 1
      out.frameVsMain = v(over <= LIMITS.frameP95OverMain ? 'pass' : 'fail', { valueMs: p95, mainMs: base.frames.p95Ms, overMainPct: Math.round(over * 1000) / 10, limitPct: LIMITS.frameP95OverMain * 100 })
    }
  }
  if (!base) out.memoryVsMain = v('not measured', { why: 'no --main run' })
  else {
    const over = row.memory.appRssMb / base.memory.appRssMb - 1
    out.memoryVsMain = v(over <= LIMITS.memoryOverMain ? 'pass' : 'fail', { valueMb: row.memory.appRssMb, mainMb: base.memory.appRssMb, overMainPct: Math.round(over * 1000) / 10, limitPct: LIMITS.memoryOverMain * 100 })
  }
  return out
}

const fmt = (x, d = 1) => (typeof x === 'number' && Number.isFinite(x) ? x.toFixed(d) : '—')
function table(rows) {
  const head = ['Row', 'Runs', 'Frame p50', 'p95', 'max', 'Memory MB', 'Heap MB', 'Procs', 'p95 ≤ 16.7', 'p95 vs main', 'Memory vs main']
  const cell = (j) => (j.verdict === 'not measured' ? 'not measured' : `${j.verdict}${typeof j.overMainPct === 'number' ? ` (${j.overMainPct >= 0 ? '+' : ''}${j.overMainPct}%)` : ''}`)
  const lines = rows.map((r) => {
    const fr = r.row.softwareGpu ? ['not measured: software GPU', '', ''] : r.row.hiddenWindows > 0 ? ['not measured: window hidden', '', ''] : [fmt(r.row.frames.p50Ms), fmt(r.row.frames.p95Ms), fmt(r.row.frames.maxMs)]
    return [r.name, `${r.row.runs}${r.row.failedRuns ? ` (+${r.row.failedRuns} failed)` : ''}`, ...fr, fmt(r.row.memory.appRssMb, 0), fmt(r.row.memory.heapMb), fmt(r.row.memory.appProcesses, 0),
      r.judged ? cell(r.judged.frameP95) : '(baseline)', r.judged ? cell(r.judged.frameVsMain) : '', r.judged ? cell(r.judged.memoryVsMain) : '']
  })
  const widths = head.map((h, i) => Math.max(h.length, ...lines.map((l) => String(l[i]).length)))
  const line = (cells) => cells.map((c, i) => String(c).padEnd(widths[i])).join('  ')
  return [line(head), line(widths.map((w) => '-'.repeat(w))), ...lines.map(line)].join('\n')
}

/* ---- the trees ------------------------------------------------------------ */

function treeInfo(dir, label) {
  const git = (...args) => { try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return null } }
  const built = join(dir, 'out', 'main', 'index.js')
  return {
    label, dir,
    commit: git('rev-parse', 'HEAD'),
    subject: git('log', '-1', '--format=%s'),
    // The last commit that touched src/: what out/ was built from when it
    // was built at HEAD (a commit to scripts/ changes no build).
    srcCommit: git('log', '-1', '--format=%H %s', '--', 'src'),
    branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    dirty: (git('status', '--porcelain', '--untracked-files=no') ?? '') !== '',
    builtAt: existsSync(built) ? statSync(built).mtime.toISOString() : null
  }
}

function machine() {
  const electronPkg = (() => { try { return JSON.parse(readFileSync(join(R.ROOT, 'node_modules', 'electron', 'package.json'), 'utf8')).version } catch { return null } })()
  const cpus = os.cpus()
  return { platform: process.platform, release: os.release(), arch: process.arch, cpu: cpus[0]?.model ?? null, cores: cpus.length, memoryGb: Math.round(os.totalmem() / 1073741824), node: process.version, electron: electronPkg }
}

/* ---- main ------------------------------------------------------------------- */

;(async () => {
  let f
  try { f = flags(process.argv.slice(2)) } catch (e) { console.error(String(e.message)); process.exit(2) }
  if (f.help) { console.log(require('node:fs').readFileSync(__filename, 'utf8').split('\n').slice(0, 15).join('\n')); process.exit(0) }
  const S = SCRIPT(f.smoke)
  const under = { dir: f.tree, label: 'branch' }
  const base = f.main ? { dir: f.main, label: 'main' } : null
  for (const t of [under, base].filter(Boolean)) {
    if (!existsSync(join(t.dir, 'out', 'main', 'index.js'))) { console.error(`no build in ${t.dir}: run npm run build there first`); process.exit(2) }
  }
  if (f.scenarios.includes('B') && !existsSync(join(under.dir, 'out', 'web', 'studio', 'kits', 'chart', 'panel.html'))) { console.error(`no built kits in ${under.dir}: run npm run build:studio first`); process.exit(2) }

  const ctx = { S, seed: f.seed, backend: f.backend, live: null }
  const stop = async (code) => {
    const l = ctx.live
    if (l) { try { await l.app.kill() } catch { /* gone */ } rmSync(l.loopDir, { recursive: true, force: true }); R.cleanup(l.userData, l.socket) }
    process.exit(code)
  }
  process.on('SIGINT', () => void stop(130))
  process.on('SIGTERM', () => void stop(143))

  const plan = []
  for (let i = 0; i < f.runs; i++) {
    if (base) plan.push([base, 'A', i])
    for (const s of f.scenarios) plan.push([under, s, i])
  }
  console.log(`perf:stage1 — ${plan.length} runs (${f.runs} of each), ${PANELS} panels, seed ${f.seed}, ${f.backend} backend${f.smoke ? ', SMOKE: nothing judged' : ''}`)
  const runs = []
  for (const [tree, scenario, i] of plan) runs.push(await runOnce(ctx, tree, scenario, i))

  const pick = (label, scenario) => runs.filter((r) => r.tree === label && r.scenario === scenario)
  const mainRow = base ? rowOf(pick('main', 'A'), 'canvas') : null
  const rows = []
  if (mainRow) rows.push({ name: 'main A', key: 'main.A', row: mainRow, judged: null })
  for (const s of f.scenarios) {
    for (const phase of s === 'C' ? ['canvas', 'command'] : ['canvas']) {
      const row = rowOf(pick('branch', s), phase)
      if (!row) continue
      const name = s === 'C' ? `branch C (${phase === 'command' ? 'Command page' : 'canvas'})` : `branch ${s}`
      rows.push({ name, key: `branch.${s}${s === 'C' ? `.${phase}` : ''}`, row, judged: judge(row, mainRow, f.smoke) })
    }
  }

  const missing = [...(base ? [['main', 'A']] : []), ...f.scenarios.map((s) => ['branch', s])].filter(([t, s]) => pick(t, s).every((r) => !r.ok))
  const verdicts = rows.flatMap((r) => (r.judged ? Object.values(r.judged).map((j) => j.verdict) : []))
  const overall = missing.length > 0 ? 'broken' : verdicts.includes('fail') ? 'fail' : verdicts.every((x) => x === 'not measured') ? 'not measured' : verdicts.includes('not measured') ? 'pass (some not measured)' : 'pass'

  const kitRuns = pick('branch', 'B').filter((r) => r.ok && r.kits)
  const kitCost = kitRuns.length === 0 ? null : {
    kits: kitRuns[0].kits.added,
    skipped: kitRuns[0].kitsSkipped,
    perKitAppRssMb: median(kitRuns.map((r) => r.kits.perKitAppRssMb)),
    addedAppProcesses: median(kitRuns.map((r) => r.kits.addedAppProcesses)),
    newProcessesRssMb: median(kitRuns.map((r) => r.kits.newProcessesRssMb)),
    perKitHeapMb: median(kitRuns.map((r) => r.kits.perKitHeapMb))
  }

  const result = {
    harness: 'scripts/perf-stage1.cjs',
    at: new Date().toISOString(),
    limits: { panels: PANELS, ...LIMITS, statement: 'At 30 live panels: frame time p95 ≤ 16.7 ms, and ≤ 10% above main on the same machine; memory (the whole process tree\'s resident size, as ps shows it) ≤ 10% above main.' },
    memoryMeasure: 'app processes only: main and every Electron helper under it; the panels\' shells and loops are reported apart (ptyRssMb)',
    scenario: { seed: f.seed, backend: f.backend, smoke: f.smoke, runsEach: f.runs, script: S, kitPanels: KIT_PANELS, bTerminals: B_TERMINALS, kitOrder: KIT_ORDER, stride: STRIDE },
    machine: machine(),
    trees: { branch: treeInfo(under.dir, 'branch'), ...(base ? { main: treeInfo(base.dir, 'main') } : {}) },
    gpu: [...new Set(runs.filter((r) => r.gpu).map((r) => `${r.gpu.renderer}${r.gpu.vendor ? ` (${r.gpu.vendor})` : ''}`))],
    softwareGpu: runs.some((r) => r.softwareGpu),
    overall,
    rows: Object.fromEntries(rows.map((r) => [r.key, { name: r.name, ...r.row, limits: r.judged }])),
    kitCost,
    missing: missing.map(([t, s]) => `${t} ${s}`),
    runs
  }
  mkdirSync(dirname(f.out), { recursive: true })
  writeFileSync(f.out, `${JSON.stringify(result, null, 2)}\n`)

  console.log(`\n${table(rows)}\n`)
  if (result.softwareGpu) console.log(`GPU: ${result.gpu.join(' | ')} — software, so frame times are recorded but not meaningful here, and neither frame limit is judged. The memory limit is.`)
  if (kitCost) console.log(`Kits: ${kitCost.kits.join(', ')}${kitCost.skipped.length ? ` (left out: ${kitCost.skipped.join(', ')}, no WebGL)` : ''}; adding the ${KIT_PANELS} panels grew app RSS by ${fmt(kitCost.perKitAppRssMb)} MB a panel and the window heap by ${fmt(kitCost.perKitHeapMb, 2)} MB a panel; they added ${kitCost.addedAppProcesses} processes holding ${fmt(kitCost.newProcessesRssMb, 0)} MB.`)
  for (const r of runs.filter((x) => !x.ok)) console.log(`FAILED RUN ${r.tree} ${r.scenario} ${r.run}: ${String(r.error).split('\n')[0]}`)
  console.log(`Overall: ${overall}. JSON: ${f.out}`)
  process.exit(overall === 'broken' ? 2 : overall === 'fail' ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(2) })
