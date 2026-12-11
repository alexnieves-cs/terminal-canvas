/* Run with: npm run build && npm run soak
   M654. THE SOAK: MANY PANELS, HOURS, AND WHAT GREW.

   A leak in this app does not show in a 90-minute gate. It shows at hour
   five, as a canvas that got slow overnight — which is when the product is
   supposed to be doing its best work. This runs the BUILT app (the real
   composition root, through scripts/lib/real-app.cjs) with a set of terminals
   that keep printing the way agents do, moves the camera between them the way
   a person checking in does, and samples from outside once a minute:

     memory     the whole process tree's resident size, and main's alone
     handles    main's open file descriptors
     processes  the tree's size (a helper that is never reaped is a leak too)
     sessions   what main lists, and what tmux lists — a PTY that died is a
                failure whatever the memory says
     heap, DOM  the renderer's own JS heap and node count
     disk       userData, and the scrollback logs inside it (capped per panel
                by design; the cap is checked)

   WHAT FAILS IT, AND WHY NOT MORE. Two kinds of rule:

   - INVARIANTS, checked on every run however short: the app is still up,
     every session is still alive at every sample, the scrollback stays under
     its cap, and a clean quit at the end leaves no session behind.
   - GROWTH, checked only on a run long enough to mean something
     (GROWTH_MIN_MINUTES): after a warm-up, memory, handles, processes, heap
     and DOM nodes must be FLAT. Flat is judged twice and both must say
     "grew" to fail — a least-squares slope per hour AND the difference
     between the medians of the first and last quarter of the post-warm-up
     samples — because either alone is fooled: a slope by one late spike, a
     difference by a slow sawtooth of GC.

   A THIRD TEST FOR RESIDENT MEMORY (`reclaimable`). `ps` reports resident
   size, and macOS takes pages OUT of it without the app freeing anything:
   the compressor and the purge move them aside under the runner's memory
   pressure, and they come back the moment they are touched. The 2026-12-06
   weekly run is the case: the tree fell from 1,204 to 871 MB at minute 38,
   came back to 1,085 at minute 128 and was flat from there to the end, BELOW
   where it stood at minute 21. Starting the judged window inside that dip
   made a flat app read as 58 MB/hour. So a resident series must ALSO end
   above the highest sample of its own warm-up to have grown: a leak keeps
   climbing past where the app settled, a reclaim only returns to it. The
   renderer heap and DOM count are read from inside the page and are not
   subject to this, so they keep the two tests.

   The warm-up is long on purpose. Every terminal's scrollback fills to its
   cap, xterm's buffers fill to theirs, V8 settles its heap: all of that is
   growth, none of it is a leak, and a soak that starts measuring at minute
   five reports all of it.

   THE THRESHOLDS ARE MEASURED (M869). Each is about three times the largest
   figure three full-length runs of the `terminals` profile showed on the
   hosted runner (6, 8 and 10 Dec), and never under a floor of one step that
   would matter; docs/reliability.md keeps the figures and says how to
   re-pin. Every run prints its samples to the log and uploads them.

   TWO MORE RULES, BOTH M868 (RL5), BOTH ON A JUDGED RUN ONLY:

   - A CEILING. Flat is not small: a tree that settles at three gigabytes
     and stays there passes every growth test. So where the whole tree ENDED
     (its last quarter's median) must also be under CEILING, a base plus a
     figure per terminal, pinned from measured runs. This is the line the
     terminal memory cap (memory-ration.ts, FULL_BUFFERS_OFFSCREEN) is held
     to: fifty terminals stay under it however long they print.
   - AN IDLE ENERGY BUDGET. After the last sample every terminal is stopped
     (Ctrl-C, its shell left at a prompt), nobody touches the canvas, and
     the tree's CPU is averaged over IDLE_WINDOW_S. An app that does work
     when there is nothing to do drains a laptop for no one; CPU is the part
     of "energy impact" that can be read from outside on any machine. On
     macOS `top` also reports the tree's energy-impact score and idle
     wake-ups for the same window; those are REPORTED, not judged, until
     enough runs exist to pin them.

   TWO PROFILES (M869, RL6). `terminals`, the default and the original:
   every panel a shell printing a line every half second. `work`: what a
   person's canvas holds while agents work — most terminals run an agent's
   turn on a loop (scripts/soak-agent.cjs replays a real Claude Code TUI
   recording, then edits and commits in its own git repo), the rest print,
   and on top of them sit review nodes over four of the agents (their diffs
   change every turn) and three workflow panels. The camera visits all of
   them. PANELS still counts terminals, which is what the session invariant
   counts; the review and workflow panels are extra.

   Knobs (environment): TC_SOAK_MINUTES (default 300), TC_SOAK_PANELS (20),
   TC_SOAK_PROFILE (terminals | work), TC_SOAK_SAMPLE_S (60),
   TC_SOAK_OUT (out/soak). */
'use strict'
const { existsSync, mkdirSync, mkdtempSync, writeFileSync, appendFileSync, readdirSync, statSync, rmSync, realpathSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { execFileSync } = require('node:child_process')
const R = require('./lib/real-app.cjs')

const num = (name, fallback, min) => { const n = Number(process.env[name]); return Number.isFinite(n) && n >= min ? n : fallback }
const MINUTES = num('TC_SOAK_MINUTES', 300, 1)
const PANELS = Math.round(num('TC_SOAK_PANELS', 20, 1))
const SAMPLE_S = num('TC_SOAK_SAMPLE_S', 60, 5)
const PROFILE = process.env.TC_SOAK_PROFILE === 'work' ? 'work' : 'terminals'
/* The work profile's mix: a share of the terminals are agents, and on top of
   them this many review nodes and workflow panels. */
const WORK = { agentShare: 0.6, reviews: 4, workflows: 3 }
const OUT = process.env.TC_SOAK_OUT || join(R.ROOT, 'out', 'soak')

/* Under this, a run is a SMOKE: it proves the harness and the invariants and
   reports growth without judging it. */
const GROWTH_MIN_MINUTES = 90
/* The warm-up: a fifth of the run, never under 30 minutes on a judged run. */
const warmupMinutes = () => (MINUTES < GROWTH_MIN_MINUTES ? Math.min(2, MINUTES / 4) : Math.max(30, MINUTES * 0.2))

/* The growth limits. `perHour` is the slope; `total` is the quarter-median
   difference over the whole post-warm-up window. BOTH must be exceeded.
   M869: re-pinned from the 6, 8 and 10 Dec runs (`measured` is the largest
   slope and difference among them). Where three times measured is below a
   step that means anything (a series that did not move at all), `floor`
   sets it. The tree's own measured figure comes from the 10 Dec run only:
   the other two dipped and returned (see `reclaimable`), which the third
   test judges, and their slope measures the OS and not the app. Its
   absolute size is the CEILING's job. */
const LIMITS = {
  treeRssMb: { perHour: 75, total: 330, measured: '25.7/h, 109', label: 'memory, whole process tree (MB)', reclaimable: true },
  mainRssMb: { perHour: 5, total: 20, measured: '0.5/h, 3', floor: true, label: 'memory, main process (MB)', reclaimable: true },
  openFiles: { perHour: 2, total: 8, measured: '0/h, 0', floor: true, label: 'open file descriptors, main' },
  processes: { perHour: 1, total: 3, measured: '0/h, 0', floor: true, label: 'processes in the tree' },
  heapMb: { perHour: 5, total: 20, measured: '0.8/h, 3', floor: true, label: 'renderer JS heap (MB)' },
  domNodes: { perHour: 300, total: 1200, measured: '0.1/h, 0', floor: true, label: 'DOM nodes' }
}
/* M868. The ceiling on where the whole tree's memory ENDS, in MB: `base`
   plus `perPanel` for every terminal. Re-pinned 11 Dec from post-cap runs, see `pinnedFrom`. */
const CEILING = { base: 1300, perPanel: 8, pinnedFrom: '20-terminal runs ending at 1,021-1,218 MB on Electron 43 and 45 (both profiles) and a full 50-terminal run with the cap ending at 1,367 MB; each terminal past twenty costs about 5 MB once the cap holds, so most of the figure is the base' }
const ceilingMb = () => CEILING.base + CEILING.perPanel * PANELS
/* M868. The idle energy budget: the whole tree's average CPU, percent of one
   core, with every terminal stopped and nobody touching the canvas.
   perf.idle.1 holds fifty idle shells to the same figure for 20 s; this holds
   it after hours of use, which is when a timer that was never cleared or a
   cache that keeps re-rendering shows. */
const IDLE = { settleS: 60, windowS: 120, budgetPct: 30, pinnedFrom: 'perf.idle.1\'s budget, until soak runs measure their own' }

/* scrollback.persist's own promise: "up to 2 MB per panel". A little slack
   for a write in flight. */
const SCROLLBACK_CAP_MB_PER_PANEL = 2.5

const SOCKET = require('./verify-socket.cjs').verifySocket('tc-soak')
const log = (line) => console.log(`[soak ${new Date().toISOString().slice(11, 19)}] ${line}`)

const dirBytes = (dir) => {
  let total = 0
  const walk = (d) => {
    let names
    try { names = readdirSync(d) } catch { return }
    for (const n of names) {
      const p = join(d, n)
      let st
      try { st = statSync(p) } catch { continue }
      if (st.isDirectory()) walk(p); else total += st.size
    }
  }
  walk(dir)
  return total
}
const scrollbackBytes = (userData) => {
  // Wherever the logs are kept under userData: found by name, not by a path
  // copied from main that would silently read 0 if it moved.
  let total = 0
  try { for (const n of readdirSync(userData)) if (/scrollback/i.test(n)) total += dirBytes(join(userData, n)) } catch { /* nothing yet */ }
  return total
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length === 0 ? NaN : s[Math.floor(s.length / 2)] }
/* Least squares, x in hours. */
const slopePerHour = (rows, key) => {
  const pts = rows.filter((r) => typeof r[key] === 'number' && Number.isFinite(r[key])).map((r) => [r.minute / 60, r[key]])
  if (pts.length < 3) return NaN
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length
  const my = pts.reduce((a, p) => a + p[1], 0) / pts.length
  const den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0)
  return den === 0 ? NaN : pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / den
}
const quarterDelta = (rows, key) => {
  const v = rows.map((r) => r[key]).filter((x) => typeof x === 'number' && Number.isFinite(x))
  const q = Math.max(1, Math.floor(v.length / 4))
  return median(v.slice(v.length - q)) - median(v.slice(0, q))
}

/* The last quarter's median: where a series ended, steadier than its last sample. */
const endLevel = (rows, key) => {
  const v = rows.map((r) => r[key]).filter((x) => typeof x === 'number' && Number.isFinite(x))
  return median(v.slice(v.length - Math.max(1, Math.floor(v.length / 4))))
}

/* The original fixture: every panel a shell printing. */
async function terminalsFixture(app) {
  const ids = await R.openPanels(app, PANELS)
  for (const id of ids) await R.chatter(app, id, 0.5)
  log(`fixture up: ${ids.length} terminals printing`)
  return { ids, visits: ids }
}

/* M869. The work fixture (see the header). Each agent gets its own repo so
   its review node's diff is its own; the repos live outside userData and
   are removed at the end with it. A review or workflow that does not appear
   breaks the soak outright: a profile that quietly lost half its fixture
   would pass while measuring something smaller than it says. */
async function workFixture(app, repos) {
  const agents = Math.max(1, Math.min(PANELS, Math.round(PANELS * WORK.agentShare)))
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=soak', '-c', 'user.email=soak@localhost', ...args], { cwd, stdio: 'ignore' })
  for (let i = 0; i < agents; i++) {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'tcr-soak-repo-')))
    repos.push(dir)
    git(dir, 'init', '-q')
    writeFileSync(join(dir, 'work.md'), `# agent ${i + 1}\n`)
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'start')
  }
  const ids = await R.openPanels(app, PANELS, 15000, repos)
  const q = (p) => `'${p}'`
  const recording = join(R.ROOT, 'scripts', 'fixtures', 'agent-bench', 'claude-code.rec.json')
  const agentScript = join(R.ROOT, 'scripts', 'soak-agent.cjs')
  for (let i = 0; i < ids.length; i++) {
    if (i < agents) await app.js(`window.canvas.pty.write({ panelId: ${JSON.stringify(ids[i])}, data: ${JSON.stringify(`${q(process.execPath)} ${q(agentScript)} ${q(recording)} ${q(repos[i])}\n`)} }).then(() => true)`)
    else await R.chatter(app, ids[i], 0.5)
  }
  const panelIds = () => app.js(`[...document.querySelectorAll('.panel[data-panel-id]')].map((e) => e.getAttribute('data-panel-id'))`)
  const known = new Set(await panelIds())
  const extra = async (line, what) => {
    const before = (await panelIds()).length
    const r = await app.control({ verb: 'plan', line }, 15000)
    if (!r.ok) throw new Error(`${what}: the plan line "${line}" was refused: ${r.error}`)
    if (!(await R.waitUntil(async () => (await panelIds()).length > before, 15000, 100))) throw new Error(`${what}: "${line}" ran but no panel appeared`)
  }
  // Give each agent's first turn time to start, so a review has a session
  // and a baseline to read; then the reviews and workflows.
  await R.sleep(5000)
  for (let i = 0; i < Math.min(WORK.reviews, agents); i++) await extra(`review ${ids[i]}`, 'a review node')
  for (let i = 0; i < WORK.workflows; i++) await extra('create-workflow', 'a workflow panel')
  const extras = (await panelIds()).filter((id) => !known.has(id))
  log(`fixture up: ${agents} agent turns on a loop and ${ids.length - agents} terminals printing, ${extras.length} review and workflow panels (${extras.join(' ')})`)
  return { ids, visits: [...ids, ...extras] }
}

/* macOS only: the tree's energy-impact score and idle wake-ups over a
   window, from `top` in logging mode (two samples; the second is the window).
   Blocks for the window, which is the point: nothing else runs meanwhile.
   Null anywhere else, or if top's columns are not what this reads. */
function energyOver(pids, windowS) {
  if (process.platform !== 'darwin' || pids.length === 0) return null
  try {
    const args = ['-l', '2', '-s', String(windowS), '-stats', 'pid,power,idlew']
    for (const p of pids.slice(0, 60)) args.push('-pid', String(p))
    const text = require('node:child_process').execFileSync('top', args, { encoding: 'utf8', timeout: (windowS + 30) * 1000, maxBuffer: 8 * 1024 * 1024 })
    const blocks = text.split(/\n(?=Processes:)/)
    const last = blocks[blocks.length - 1].split('\n')
    let power = 0; let wakeups = 0; let seen = 0
    for (const line of last) {
      const m = /^\s*(\d+)\s+([\d.]+)\s+(\d+)\s*$/.exec(line)
      if (!m || !pids.includes(Number(m[1]))) continue
      power += Number(m[2]); wakeups += Number(m[3]); seen += 1
    }
    return seen === 0 ? null : { powerScore: Math.round(power * 10) / 10, idleWakeups: wakeups, topProcesses: seen }
  } catch { return null }
}

/* One chart per series, hand-drawn SVG: nothing to install on the runner, and
   it renders in the job summary and in the artifact alike. */
function chart(rows, warmup) {
  const keys = Object.keys(LIMITS)
  const W = 720; const H = 120; const PAD = 44
  const maxMin = Math.max(1, rows[rows.length - 1].minute)
  const blocks = keys.map((key, i) => {
    const vals = rows.map((r) => r[key]).filter((v) => typeof v === 'number' && Number.isFinite(v))
    if (vals.length === 0) return ''
    const lo = Math.min(...vals); const hi = Math.max(...vals); const span = hi - lo || 1
    const x = (m) => PAD + (m / maxMin) * (W - PAD - 10)
    const y = (v) => 16 + (1 - (v - lo) / span) * (H - 34)
    const pts = rows.filter((r) => typeof r[key] === 'number').map((r) => `${x(r.minute).toFixed(1)},${y(r[key]).toFixed(1)}`).join(' ')
    const top = i * (H + 8)
    return `<g transform="translate(0,${top})"><rect x="${PAD}" y="16" width="${W - PAD - 10}" height="${H - 34}" fill="none" stroke="#8884" />` +
      `<rect x="${PAD}" y="16" width="${Math.max(0, x(warmup) - PAD).toFixed(1)}" height="${H - 34}" fill="#8882" />` +
      `<polyline points="${pts}" fill="none" stroke="#3b82f6" stroke-width="1.5" />` +
      `<text x="${PAD}" y="11" font-size="11" fill="#888">${LIMITS[key].label}</text>` +
      `<text x="${PAD - 4}" y="24" font-size="10" fill="#888" text-anchor="end">${Math.round(hi)}</text>` +
      `<text x="${PAD - 4}" y="${H - 18}" font-size="10" fill="#888" text-anchor="end">${Math.round(lo)}</text>` +
      `<text x="${W - 10}" y="${H - 4}" font-size="10" fill="#888" text-anchor="end">${Math.round(maxMin)} min</text></g>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${keys.length * (H + 8)}" font-family="ui-monospace,monospace">${blocks.join('')}</svg>\n`
}

;(async () => {
  if (!existsSync(join(R.ROOT, 'out', 'main', 'index.js'))) { console.error('no build found — run npm run build first'); process.exit(2) }
  mkdirSync(OUT, { recursive: true })
  const judged = MINUTES >= GROWTH_MIN_MINUTES
  const warmup = warmupMinutes()
  log(`profile ${PROFILE}: ${PANELS} panels for ${MINUTES} min, a sample every ${SAMPLE_S}s, warm-up ${Math.round(warmup)} min — ${judged ? 'growth is JUDGED' : `a SMOKE run (under ${GROWTH_MIN_MINUTES} min): invariants only, growth reported and not judged`}`)

  const userData = R.scratchUserData('soak')
  const repos = []
  R.killTmux(SOCKET)
  const app = R.launchApp({ userData, socket: SOCKET })
  const failures = []
  const fail = (line) => { failures.push(line); log(`FAIL ${line}`) }
  let stopping = false
  const stop = async (code) => {
    if (stopping) return
    stopping = true
    try { await app.kill() } catch { /* gone */ }
    R.cleanup(userData, SOCKET)
    for (const dir of repos) { try { rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ } }
    process.exit(code)
  }
  process.on('SIGINT', () => void stop(130))
  process.on('SIGTERM', () => void stop(143))

  const rows = []
  const csv = join(OUT, 'samples.csv')
  const COLS = ['minute', 'treeRssMb', 'mainRssMb', 'openFiles', 'processes', 'heapMb', 'domNodes', 'sessions', 'tmuxSessions', 'cpuPct', 'userDataMb', 'scrollbackMb']
  writeFileSync(csv, `${COLS.join(',')}\n`)

  try {
    await app.ready()
    const tmux = /backend=tmux/.test(app.out())
    const { ids, visits } = PROFILE === 'work' ? await workFixture(app, repos) : await terminalsFixture(app)

    const t0 = Date.now()
    const end = t0 + MINUTES * 60_000
    let prev = R.sampleCost(app)
    let visit = 0
    while (Date.now() < end) {
      // Between samples, a person checking in: go to the next panel (which
      // promotes it to live and demotes another — the attach/detach path),
      // and move the camera. Spread across the interval, not bunched.
      const until = Math.min(end, Date.now() + SAMPLE_S * 1000)
      while (Date.now() < until) {
        if (app.exit() !== null) break
        try {
          await app.control({ verb: 'plan', line: `focus ${visits[visit % visits.length]}` }, 10000)
          visit += 1
          await R.wheelFrames(app, { frames: 30, pinch: visit % 3 === 0, timeoutMs: 8000 })
        } catch { /* the sample below says whether the app is still there */ }
        await R.sleep(Math.max(1000, Math.min(15000, until - Date.now())))
      }
      if (app.exit() !== null) { fail(`the app exited ${JSON.stringify(app.exit())} at minute ${Math.round((Date.now() - t0) / 60000)}`); break }

      const cost = R.sampleCost(app)
      const listed = ((await app.control({ verb: 'list' }, 15000)).sessions || []).length
      let page = { heapMb: null, domNodes: null }
      try { page = await app.js(`({ heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, domNodes: document.getElementsByTagName('*').length })`) } catch { /* reported as a blank */ }
      const row = {
        minute: Math.round(((cost.at - t0) / 60000) * 10) / 10,
        treeRssMb: cost.rssMb, mainRssMb: cost.mainRssMb, openFiles: cost.openFiles, processes: cost.processes,
        heapMb: page.heapMb, domNodes: page.domNodes,
        sessions: listed, tmuxSessions: tmux ? R.tmuxSessions(SOCKET).length : null,
        cpuPct: Math.round(((cost.cpuSeconds - prev.cpuSeconds) / ((cost.at - prev.at) / 1000)) * 1000) / 10,
        userDataMb: Math.round((dirBytes(userData) / 1048576) * 10) / 10,
        scrollbackMb: Math.round((scrollbackBytes(userData) / 1048576) * 10) / 10
      }
      prev = cost
      rows.push(row)
      appendFileSync(csv, `${COLS.map((c) => row[c] ?? '').join(',')}\n`)
      log(COLS.map((c) => `${c}=${row[c] ?? '-'}`).join(' '))

      if (row.sessions !== PANELS) fail(`minute ${row.minute}: main lists ${row.sessions} sessions, not ${PANELS} — a terminal's process died`)
      if (tmux && row.tmuxSessions !== PANELS) fail(`minute ${row.minute}: tmux has ${row.tmuxSessions} sessions, not ${PANELS}`)
      if (row.scrollbackMb > PANELS * SCROLLBACK_CAP_MB_PER_PANEL) fail(`minute ${row.minute}: scrollback on disk is ${row.scrollbackMb} MB, over the ${SCROLLBACK_CAP_MB_PER_PANEL} MB per panel cap`)
      // One dead session is one finding, not one per remaining minute.
      if (failures.length > 0 && rows.length > 1 && failures.length > 5) break
    }

    // ---- idle: the energy budget (M868) -------------------------------
    let idle = null
    if (app.exit() === null && failures.length === 0) {
      for (const id of ids) { try { await app.js(`window.canvas.pty.write({ panelId: ${JSON.stringify(id)}, data: '\\u0003' }).then(() => true)`) } catch { /* the sample says */ } }
      log(`idle: every terminal stopped; settling ${IDLE.settleS}s, then measuring ${IDLE.windowS}s with nobody touching it`)
      await R.sleep(IDLE.settleS * 1000)
      const a = R.sampleCost(app)
      const energy = energyOver(R.processTree(app.pid).map((t) => t.pid), IDLE.windowS)
      if (energy === null) await R.sleep(Math.max(0, IDLE.windowS * 1000 - (Date.now() - a.at)))
      const b = R.sampleCost(app)
      idle = {
        cpuPct: Math.round(((b.cpuSeconds - a.cpuSeconds) / ((b.at - a.at) / 1000)) * 1000) / 10,
        treeRssMb: b.rssMb, ...(energy ?? {})
      }
      log(`MEASURE ${JSON.stringify({ what: 'idle after the soak', panels: PANELS, windowS: IDLE.windowS, ...idle })}`)
      if (judged && idle.cpuPct > IDLE.budgetPct) fail(`idle: with every terminal stopped, the tree averaged ${idle.cpuPct}% of one core over ${IDLE.windowS}s (budget ${IDLE.budgetPct}%)`)
    }

    // ---- the end: a clean quit leaves nothing behind -----------------
    if (app.exit() === null) {
      const quit = await app.quit(30000)
      if (!quit) fail('the app did not quit within 30 s of being asked')
      else if (tmux) {
        const left = await R.waitUntil(() => R.tmuxSessions(SOCKET).length === 0, 15000, 250)
        if (!left) fail(`a clean quit left ${R.tmuxSessions(SOCKET).length} tmux session(s) running (session.keepOnQuit is off by default)`)
      }
    }

    // ---- growth ---------------------------------------------------------
    const post = rows.filter((r) => r.minute >= warmup)
    const pre = rows.filter((r) => r.minute < warmup)
    const table = []
    for (const [key, lim] of Object.entries(LIMITS)) {
      const slope = slopePerHour(post, key)
      const delta = quarterDelta(post, key)
      // The reclaim test (see the header): where the series ended against the
      // highest it reached while settling. NaN (no warm-up samples) passes it,
      // so a run without a warm-up is judged on the two tests as before.
      const settled = Math.max(...pre.map((r) => r[key]).filter((x) => typeof x === 'number' && Number.isFinite(x)))
      const ended = endLevel(post, key)
      const pastSettled = !lim.reclaimable || !Number.isFinite(settled) || !Number.isFinite(ended) || ended > settled
      const grew = Number.isFinite(slope) && Number.isFinite(delta) && slope > lim.perHour && delta > lim.total && pastSettled
      const returned = !pastSettled && slope > lim.perHour && delta > lim.total
      table.push({ key, label: lim.label, first: post[0]?.[key], last: post[post.length - 1]?.[key], slope, delta, lim, grew, returned })
      if (judged && grew) fail(`${lim.label} grew: ${slope.toFixed(1)}/hour (limit ${lim.perHour}) and ${delta.toFixed(1)} across the run (limit ${lim.total}), ending at ${ended} against a warm-up high of ${settled}`)
      if (returned) log(`${lim.label}: slope and difference are over their limits, but it ended at ${ended}, under its warm-up high of ${settled} — the OS took pages back and they returned, not a leak`)
    }
    const treeEnded = endLevel(post, 'treeRssMb')
    if (judged && Number.isFinite(treeEnded) && treeEnded > ceilingMb()) fail(`memory, whole process tree ended at ${treeEnded} MB, over the ceiling of ${ceilingMb()} MB for ${PANELS} terminals (${CEILING.base} + ${CEILING.perPanel} each)`)
    if (judged && post.length < 10) fail(`only ${post.length} samples after the warm-up — not enough to judge growth`)

    const fmt = (v) => (typeof v === 'number' && Number.isFinite(v) ? (Math.abs(v) >= 100 ? String(Math.round(v)) : v.toFixed(1)) : '—')
    const summary = [
      `# Soak: ${PANELS} terminals, ${MINUTES} minutes, profile ${PROFILE}`,
      '',
      failures.length === 0 ? '**Passed.**' : `**Failed** (${failures.length}):`,
      ...failures.map((f) => `- ${f}`),
      '',
      judged
        ? `Growth is judged on the ${post.length} samples after a ${Math.round(warmup)}-minute warm-up. A series fails only when BOTH its slope and its first-to-last-quarter difference are over the limit.`
        : `A smoke run (under ${GROWTH_MIN_MINUTES} minutes): the invariants were checked; growth below is reported, not judged.`,
      '',
      '| Series | After warm-up | At the end | Per hour | Limit | Across the run | Limit | |',
      '|---|---:|---:|---:|---:|---:|---:|---|',
      ...table.map((t) => `| ${t.label} | ${fmt(t.first)} | ${fmt(t.last)} | ${fmt(t.slope)} | ${t.lim.perHour} | ${fmt(t.delta)} | ${t.lim.total} | ${t.grew ? (judged ? 'GREW' : 'grew (not judged)') : t.returned ? 'returned to its warm-up level' : 'flat'} |`),
      '',
      `Ceiling (M868): the whole tree ended at ${fmt(treeEnded)} MB against ${ceilingMb()} MB for ${PANELS} terminals${judged ? '' : ' (not judged on a smoke)'}.`,
      idle === null ? 'Idle: not measured (the app was gone or the run had already failed).'
        : `Idle (M868): every terminal stopped, ${IDLE.windowS}s untouched, the tree averaged ${fmt(idle.cpuPct)}% of one core (budget ${IDLE.budgetPct}%)${idle.powerScore === undefined ? '' : `; macOS energy impact ${fmt(idle.powerScore)}, idle wake-ups ${fmt(idle.idleWakeups)} in the window (reported, not judged)`}.`,
      '',
      `Sessions alive at every sample: ${rows.every((r) => r.sessions === PANELS) ? 'yes' : 'NO'}. Peak scrollback on disk: ${fmt(Math.max(0, ...rows.map((r) => r.scrollbackMb)))} MB. Mean CPU: ${fmt(rows.reduce((a, r) => a + r.cpuPct, 0) / Math.max(1, rows.length))}% of one core.`,
      '',
      'Samples: `samples.csv`. Chart: `chart.svg` (the shaded band is the warm-up).',
      ''
    ].join('\n')
    writeFileSync(join(OUT, 'summary.md'), summary)
    if (rows.length > 1) writeFileSync(join(OUT, 'chart.svg'), chart(rows, warmup))
    console.log(`\n${summary}`)
    if (process.env.GITHUB_STEP_SUMMARY) { try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`) } catch { /* not on a runner */ } }
  } catch (error) {
    fail(`the soak itself broke: ${String(error && error.stack || error)}`)
    console.log(`--- app output (tail) ---\n${app.out().slice(-3000)}`)
  }
  await stop(failures.length === 0 ? 0 : 1)
})()
