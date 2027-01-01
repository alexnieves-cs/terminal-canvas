/* M940, shared since M1270 by scripts/bench-panels.cjs and scripts/bench-one.cjs:
   frame statistics, and where the slow frames of a profiled pass went. */
'use strict'

const SLOW_MS = 25

/* ---- the profiled pass --------------------------------------------------- */

const KIND = [
  [/^(MajorGC|MinorGC|V8\.GC.*|BlinkGC.*|CppGC.*)$/, 'collection'],
  [/^(UpdateLayoutTree|ScheduleStyleRecalculation|ParseAuthorStyleSheet)$/, 'style'],
  [/^(Layout|HitTest)$/, 'layout'],
  [/^(PrePaint|Paint|Layerize|Commit|UpdateLayer|UpdateLayerTree|CompositeLayers|PaintImage)$/, 'paint'],
  [/^(FunctionCall|EvaluateScript|FireAnimationFrame|TimerFire|EventDispatch|RunMicrotasks|v8\..*|V8.*)$/, 'script']
]
const kindOf = (name) => (KIND.find(([re]) => re.test(name)) || [null, 'other'])[1]

async function profiled(app, run) {
  const events = []
  let complete
  const done = new Promise((r) => { complete = r })
  const off = app.page.onEvent((m) => {
    if (m.method === 'Tracing.dataCollected') events.push(...m.params.value)
    if (m.method === 'Tracing.tracingComplete') complete()
  })
  await app.page.send('Profiler.enable')
  await app.page.send('Profiler.setSamplingInterval', { interval: 500 })
  await app.page.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['toplevel', 'devtools.timeline', 'v8', 'blink.user_timing', 'cc', 'gpu', 'viz'], excludedCategories: ['*'] } })
  await app.page.send('Profiler.start')
  await run()
  const { profile } = await app.page.send('Profiler.stop')
  await app.page.send('Tracing.end')
  await done
  off()
  return account(events, profile)
}

/* Self time of complete events on one thread, clipped to the slow windows. */
function selfTimes(list, windows, into, nameOf) {
  const within = (a, b) => { let t = 0; for (const [x, y] of windows) { if (y <= a) continue; if (x >= b) break; t += Math.min(b, y) - Math.max(a, x) } return t }
  const sorted = list.sort((a, b) => a.ts - b.ts || b.dur - a.dur)
  const stack = []
  const add = (e, us) => { const n = nameOf(e); into[n] = (into[n] || 0) + us }
  for (const e of sorted) {
    const end = e.ts + e.dur
    while (stack.length > 0 && stack[stack.length - 1].end <= e.ts) stack.pop()
    const t = within(e.ts, end)
    if (stack.length > 0) add(stack[stack.length - 1].e, -t)
    add(e, t)
    stack.push({ e, end })
  }
}

function account(events, profile) {
  const threads = new Map()
  for (const e of events) if (e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args.name)
  const raf = events.filter((e) => e.name === 'FireAnimationFrame' && typeof e.dur === 'number')
  // The window's main thread is the one that runs the animation frames.
  const count = new Map()
  for (const e of raf) { const k = `${e.pid}:${e.tid}`; count.set(k, (count.get(k) || 0) + 1) }
  const main = [...count].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!main) return null
  const starts = [...new Set(raf.filter((e) => `${e.pid}:${e.tid}` === main).map((e) => e.ts))].sort((a, b) => a - b)
  const windows = []
  for (let i = 1; i < starts.length; i++) if (starts[i] - starts[i - 1] > SLOW_MS * 1000) windows.push([starts[i - 1], starts[i]])
  const slowUs = windows.reduce((a, [x, y]) => a + y - x, 0)

  const complete = events.filter((e) => e.ph === 'X' && e.dur > 0)
  // Every frame, slow or not: what a phase costs even where it is still in time.
  const all = {}
  if (starts.length > 1) selfTimes(complete.filter((e) => `${e.pid}:${e.tid}` === main), [[starts[0], starts[starts.length - 1]]], all, (e) => kindOf(e.name))
  const kinds = {}
  selfTimes(complete.filter((e) => `${e.pid}:${e.tid}` === main), windows, kinds, (e) => kindOf(e.name))
  const other = {}
  for (const [k, name] of threads) {
    if (!/CrGpuMain|VizCompositor/.test(name)) continue
    const o = {}
    selfTimes(complete.filter((e) => `${e.pid}:${e.tid}` === k), windows, o, () => 'busy')
    if (o.busy > 0) other[name] = (other[name] || 0) + o.busy
  }

  // The worst frames by themselves, on every thread there is: the page may be doing nothing while it waits for the
  // threads that draw it.
  const worst = [...windows].sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, 3).map(([x, y]) => ({
    ms: Math.round((y - x) / 1000),
    threads: [...threads].map(([k, name]) => {
      const o = {}
      selfTimes(complete.filter((e) => `${e.pid}:${e.tid}` === k && e.ts < y && e.ts + e.dur > x), [[x, y]], o, (e) => e.name)
      return { name, at: Object.entries(o).map(([n, us]) => [n, Math.round(us / 1000)]).filter(([, ms]) => ms >= 2).sort((a, b) => b[1] - a[1]).slice(0, 5) }
    }).filter((th) => th.at.length > 0).sort((a, b) => b.at[0][1] - a.at[0][1]).slice(0, 7)
  }))

  // The profiler's samples inside the same slow windows: self, and inclusive
  // (every function on the stack once).
  const nodes = new Map(profile.nodes.map((n) => [n.id, n]))
  const parent = new Map()
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id)
  const label = (n) => { const f = n.callFrame; const file = f.url.split('/').pop(); return `${f.functionName || '(anonymous)'}${file ? ` ${file.replace(/-[\w-]{8}\.js$/, '')}:${f.lineNumber + 1}:${f.columnNumber + 1}` : ''}` }
  const self = {}
  const incl = {}
  let t = profile.startTime
  let w = 0
  for (let i = 0; i < profile.samples.length; i++) {
    t += profile.timeDeltas[i]
    const dt = profile.timeDeltas[i + 1] ?? 0
    while (w < windows.length && windows[w][1] <= t) w += 1
    if (w >= windows.length) break
    if (t < windows[w][0]) continue
    const seen = new Set()
    let id = profile.samples[i]
    const top = label(nodes.get(id))
    self[top] = (self[top] || 0) + dt
    for (; id !== undefined; id = parent.get(id)) { const l = label(nodes.get(id)); if (!seen.has(l)) { seen.add(l); incl[l] = (incl[l] || 0) + dt } }
  }
  const n = Math.max(1, windows.length)
  const per = (o) => Object.entries(o).map(([k, us]) => [k, Math.round(us / n / 100) / 10]).filter(([, ms]) => ms >= 0.2).sort((a, b) => b[1] - a[1])
  return {
    worst, frames: starts.length, slowFrames: windows.length, slowMeanMs: Math.round(slowUs / n / 100) / 10,
    mainPerFrameMs: Object.fromEntries(Object.entries(all).map(([k, us]) => [k, Math.round(us / Math.max(1, starts.length - 1) / 10) / 100])),
    mainPerSlowFrameMs: Object.fromEntries(per(kinds)), otherThreadsPerSlowFrameMs: Object.fromEntries(per(other)),
    selfPerSlowFrameMs: per(self).filter(([k]) => k !== '(idle)').slice(0, 25),
    inclusivePerSlowFrameMs: per(incl).filter(([k]) => !/^\((root|idle|program)\)/.test(k)).slice(0, 45)
  }
}

/* ---- numbers --- */

const round = (x) => Math.round(x * 10) / 10
function stats(dts) {
  const s = [...dts].sort((a, b) => a - b)
  const at = (p) => round(s[Math.min(s.length - 1, Math.floor(s.length * p))])
  return { frames: s.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: round(s[s.length - 1]), fps: round(1000 * s.length / s.reduce((a, b) => a + b, 0)), slowPct: round(100 * s.filter((d) => d > SLOW_MS).length / s.length) }
}

module.exports = { SLOW_MS, profiled, stats, round }
