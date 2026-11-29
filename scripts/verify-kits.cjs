/* Verifies M702's kit API, Stage 1 prototype: the kit.json schema, the
   sandbox and CSP every kit frame gets, that kits have no way to the
   network, that a kit is off until the person turns it on, the supervisor's
   backoff, and that one crashing kit's state never touches another's.
   Run with: npm run verify:kits

   Plain node. The live half (a real frame trying fetch and WebSocket, a
   crashing kit beside running ones, 30 live panels) is verify:studio-live. */
const { loadStudio, read, code, kitNames, summary } = require('./lib/studio-load.cjs')
const S = loadStudio('kits')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const KITS = kitNames()
const base = () => ({ name: 'scope', title: 'Scope', version: '0.1.0', panel: { entry: 'panel.html', size: [480, 320] }, inputs: { pcm: 'pcm' }, outputs: { level: 'number' }, verbs: ['scope.freeze'] })
const errs = (over) => { const r = S.parseKitManifest({ ...base(), ...over }); return r.ok ? [] : r.errors }

// schema.1. Every kit that ships with the demo is valid and named for its folder.
{
  const bad = KITS.map((n) => { const r = S.parseKitManifest(JSON.parse(read(`src/web/studio/kits/${n}/kit.json`))); return r.ok && r.kit.name === n ? null : `${n}: ${r.ok ? 'name ' + r.kit.name : r.errors.join('; ')}` }).filter(Boolean)
  ok(`schema.1 all ${KITS.length} shipped kits parse and carry their folder's name`, KITS.length >= 4 && bad.length === 0, bad.join(' | ') || KITS.join(', '))
}

// schema.2. A good manifest parses to exactly what the host reads.
{
  const r = S.parseKitManifest(base())
  ok('schema.2 a valid kit.json parses, with no asks and one verb space',
    r.ok && r.kit.asks.length === 0 && r.kit.verbs[0] === 'scope.freeze' && r.kit.panel.size[0] === 480, JSON.stringify(r))
}

// schema.3. The refusals say what to change, in words.
{
  const cases = [
    ['network field', { network: ['example.com'] }, /can't reach the network/],
    ['network ask', { asks: ['network'] }, /can't reach the network/],
    ['unknown ask', { asks: ['files'] }, /not something a kit can ask for/],
    ['path out of the folder', { panel: { entry: '../app.html', size: [480, 320] } }, /inside the kit folder/],
    ['remote entry', { panel: { entry: 'https://x.test/p.html', size: [480, 320] } }, /inside the kit folder/],
    ['panel too big', { panel: { entry: 'panel.html', size: [4000, 320] } }, /between/],
    ['reserved verb space', { verbs: ['wire.cut'] }, /belongs to tc itself/],
    ['two verb spaces', { verbs: ['scope.freeze', 'other.go'] }, /one space per kit/],
    ['unknown port type', { inputs: { x: 'html' } }, /not a port type/],
    ['port both ways', { inputs: { level: 'number' } }, /either an input or an output/],
    ['bad name', { name: 'Scope Kit' }, /lowercase/],
    ['unknown field', { autostart: true }, /not a kit.json field/]
  ]
  const miss = cases.filter(([, over, re]) => !errs(over).some((e) => re.test(e))).map(([w, over]) => `${w}: ${JSON.stringify(errs(over))}`)
  ok(`schema.3 ${cases.length} bad manifests are refused, each with words that name the fix`, miss.length === 0, miss.join(' | '))
}

// sandbox.1. The frame's sandbox is one token, and the tightness check catches every escape token.
{
  const loose = S.FORBIDDEN_SANDBOX.filter((t) => S.sandboxIsTight(`allow-scripts ${t}`))
  ok('sandbox.1 a kit frame gets exactly allow-scripts; adding any forbidden token (allow-same-origin first) fails the check',
    S.KIT_SANDBOX === 'allow-scripts' && S.sandboxIsTight('allow-scripts') && !S.sandboxIsTight('') && loose.length === 0 && S.FORBIDDEN_SANDBOX.includes('allow-same-origin'), loose.join(', '))
}

// sandbox.2. The host sets that token and checks it before it mounts, every time.
{
  const host = code('src/web/studio/app/kit-host.ts')
  const sets = /setAttribute\(\s*'sandbox',\s*KIT_SANDBOX\s*\)/.test(host)
  const checks = /if \(!sandboxIsTight\(f\.getAttribute\('sandbox'\)/.test(host)
  const sameOrigin = /allow-same-origin/.test(host)
  ok('sandbox.2 kit-host sets the sandbox from KIT_SANDBOX, refuses to mount a frame whose sandbox is not tight, and never writes allow-same-origin', sets && checks && !sameOrigin, JSON.stringify({ sets, checks, sameOrigin }))
}

// csp.1. The kit CSP: nothing by default, no connections, scripts only from the kit's folder.
{
  const csp = S.kitCsp()
  const want = ["default-src 'none'", "connect-src 'none'", "script-src 'self'", "worker-src 'none'", "frame-src 'none'", "form-action 'none'"]
  const missing = want.filter((d) => !csp.split('; ').includes(d))
  const loose = /unsafe-eval|https?:|\*|wasm-unsafe/.test(csp)
  ok('csp.1 kitCsp blocks connections, workers, frames and forms, and names no host, wildcard or eval', missing.length === 0 && !loose, missing.join(', ') || csp)
}

// csp.2. Every kit page carries that CSP word for word, ahead of anything it loads (so a scanner
// reading src/ sees what ships), and the build refuses a page that carries anything else.
{
  const meta = `<meta http-equiv="Content-Security-Policy" content="${S.kitCsp()}">`
  const bad = KITS.filter((n) => {
    const html = read(`src/web/studio/kits/${n}/panel.html`)
    const first = html.search(/<(script|link|style|img|video|iframe)\b/i)
    return !html.includes(meta) || (first >= 0 && html.indexOf(meta) > first)
  })
  const build = code('scripts/build-studio.cjs')
  const refuses = /const cspMeta = `<meta http-equiv="Content-Security-Policy" content="\$\{kitCsp\(\)\}">`/.test(build) &&
    /if \(!html\.includes\(cspMeta\) \|\| \(first >= 0 && html\.indexOf\(cspMeta\) > first\)\)\s*\{\s*console\.error\([\s\S]{0,200}?\);\s*process\.exit\(1\)/.test(build)
  ok('csp.2 every kit page carries kitCsp() word for word before anything it loads, and the build refuses a page that does not', bad.length === 0 && refuses, JSON.stringify({ bad, refuses }))
}

// net.1. No kit, and not the runtime, reaches for the network in code. The CSP is
// the guarantee; this keeps the shipped examples from teaching the wrong thing.
{
  const NET = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|RTCPeerConnection)\b/
  const files = [...KITS.map((n) => `src/web/studio/kits/${n}/panel.ts`), 'src/web/studio/kits/_runtime/tc-kit.ts']
  const hits = files.filter((f) => NET.test(code(f)))
  ok('net.1 no kit panel and not the kit runtime names fetch, XHR, WebSocket, EventSource, beacon, importScripts or WebRTC', hits.length === 0, hits.join(', '))
}

// net.2. The runtime listens to its parent only and talks over the one port it was handed.
{
  const rt = code('src/web/studio/kits/_runtime/tc-kit.ts')
  const parentOnly = /e\.source !== (window\.)?parent/.test(rt) || /source\s*!==\s*parent/.test(rt)
  const noWildcardPost = !/postMessage\([^)]*['"]\*['"]/.test(rt)
  ok('net.2 the kit runtime ignores messages not from its parent and never posts to "*"', parentOnly && noWildcardPost, JSON.stringify({ parentOnly, noWildcardPost }))
}

// off.1. Off by default, and only enable mounts.
{
  const t0 = 1000
  const ticked = S.stepKit(S.OFF, { e: 'tick' }, t0)
  const ready = S.stepKit(S.OFF, { e: 'ready' }, t0)
  const restarted = S.stepKit(S.OFF, { e: 'restart' }, t0)
  const on = S.stepKit(S.OFF, { e: 'enable' }, t0)
  ok('off.1 an off kit stays off through tick, ready and restart with nothing mounted; enable mounts it as starting',
    S.NO_SWITCHES.enabled.length === 0 && !S.isOn(S.NO_SWITCHES, 'vision') &&
    ticked.action === null && ticked.run.state === 'off' && ready.run.state === 'off' && restarted.action === null &&
    on.action === 'mount' && on.run.state === 'starting', JSON.stringify({ ticked, ready, restarted, on }))
}

// off.2. Only the review sheet's Turn on adds to the switches: not the console, not a wire, not an agent.
{
  const callers = ['Sheets.tsx', 'Console.tsx', 'Canvas.tsx', 'model.ts', 'kit-host.ts', 'agents.ts', 'App.tsx', 'panels.tsx', 'Command.tsx']
    .filter((f) => /\bturnOn\(/.test(code(`src/web/studio/app/${f}`)))
  const sheet = code('src/web/studio/app/Sheets.tsx')
  const gated = /disabled=\{[^}]*\}/.test(sheet) && /turnOn\(/.test(sheet)
  const consoleOn = /case 'kit\.on'[\s\S]{0,300}?review/.test(code('src/web/studio/app/Console.tsx'))
  const persistedDefault = /NO_SWITCHES/.test(code('src/web/studio/app/model.ts'))
  ok('off.2 turnOn is called only from the review sheet (behind its disabled Turn on), tc kit on only opens that sheet, and a fresh profile starts from NO_SWITCHES',
    callers.length === 1 && callers[0] === 'Sheets.tsx' && gated && consoleOn && persistedDefault, JSON.stringify({ callers, gated, consoleOn, persistedDefault }))
}

// super.1. Crash, back off 1 s, 2 s, then stop at the third crash inside a minute.
{
  let r = S.stepKit(S.OFF, { e: 'enable' }, 0).run
  r = S.stepKit(r, { e: 'ready' }, 100).run
  const c1 = S.stepKit(r, { e: 'error', reason: 'boom' }, 1000)
  const early = S.stepKit(c1.run, { e: 'tick' }, 1999)
  const back1 = S.stepKit(c1.run, { e: 'tick' }, 2000)
  let r2 = S.stepKit(back1.run, { e: 'ready' }, 2100).run
  const c2 = S.stepKit(r2, { e: 'error', reason: 'boom' }, 3000)
  const back2 = S.stepKit(c2.run, { e: 'tick' }, 5000)
  r2 = S.stepKit(back2.run, { e: 'ready' }, 5100).run
  const c3 = S.stepKit(r2, { e: 'error', reason: 'boom' }, 6000)
  ok('super.1 the first crash backs off 1 s, the second 2 s, the third inside a minute stops the kit and unmounts it',
    c1.action === 'unmount' && c1.run.state === 'backoff' && c1.run.until === 2000 && early.action === null &&
    back1.action === 'mount' && back1.run.state === 'starting' && c2.run.until === 5000 &&
    c3.run.state === 'stopped' && c3.action === 'unmount' && /stopped after 3 crashes/.test(S.runWords(c3.run, 6000)),
    JSON.stringify({ c1: c1.run, c2: c2.run, c3: c3.run }))
}

// super.2. A start that never says ready, and a kit that stops answering pings, both count as crashes.
{
  const start = S.stepKit(S.OFF, { e: 'enable' }, 0).run
  const silent = S.stepKit(start, { e: 'tick' }, S.SUPERVISION.startMs)
  let run = S.stepKit(start, { e: 'ready' }, 10).run
  run = S.stepKit(run, { e: 'pong' }, 1000).run
  const fine = S.stepKit(run, { e: 'tick' }, 1000 + S.SUPERVISION.pingMs * S.SUPERVISION.missedPings - 1)
  const hung = S.stepKit(run, { e: 'tick' }, 1000 + S.SUPERVISION.pingMs * S.SUPERVISION.missedPings)
  ok('super.2 no ready within 5 s is a crash ("never said it was ready"); three missed pings is a crash ("stopped answering")',
    silent.run.state === 'backoff' && /never said/.test(silent.run.reason) && fine.action === null && hung.run.state === 'backoff' && /stopped answering/.test(hung.run.reason),
    JSON.stringify({ silent: silent.run, hung: hung.run }))
}

// super.3. A kit that floods refused values is restarted; one good value forgives.
{
  let run = S.stepKit(S.stepKit(S.OFF, { e: 'enable' }, 0).run, { e: 'ready' }, 1).run
  for (let i = 0; i < S.SUPERVISION.maxRefused - 1; i++) run = S.stepKit(run, { e: 'refused' }, 2 + i).run
  const forgiven = S.stepKit(run, { e: 'accepted' }, 50).run
  const last = S.stepKit(run, { e: 'refused' }, 60)
  ok('super.3 nineteen refused values are tolerated and a good one resets the count; the twentieth restarts the kit',
    run.state === 'running' && run.refused === 19 && forgiven.refused === 0 && last.run.state === 'backoff' && /refuse/.test(last.run.reason), JSON.stringify(last.run))
}

// super.4. Old crashes age out; Restart after a stop starts clean.
{
  let run = S.stepKit(S.stepKit(S.OFF, { e: 'enable' }, 0).run, { e: 'ready' }, 1).run
  run = S.stepKit(run, { e: 'error', reason: 'a' }, 1000).run
  run = S.stepKit(S.stepKit(run, { e: 'tick' }, 2000).run, { e: 'ready' }, 2001).run
  run = S.stepKit(run, { e: 'error', reason: 'b' }, 3000).run
  run = S.stepKit(S.stepKit(run, { e: 'tick' }, 5000).run, { e: 'ready' }, 5001).run
  const late = S.stepKit(run, { e: 'error', reason: 'c' }, 3000 + S.SUPERVISION.windowMs + 1000)
  const stopped = { state: 'stopped', crashes: [1, 2, 3], refused: 0, reason: 'x' }
  const again = S.stepKit(stopped, { e: 'restart' }, 99)
  ok('super.4 a crash more than a minute after the first two only backs off; Restart on a stopped kit mounts it with its crash count cleared',
    late.run.state === 'backoff' && again.action === 'mount' && again.run.crashes.length === 0, JSON.stringify({ late: late.run, again: again.run }))
}

// super.5. Starts are queued. At most SUPERVISION.maxStarting frames start at once, so many panels of
// one kit (which share a process) don't all miss the ready deadline together; a queued start's 5 s
// begins when its frame mounts, and a host waiting for a slot is never timed out.
{
  const req = S.stepKit(S.OFF, { e: 'enable' }, 0).run
  const mounted = S.stepKit(req, { e: 'mounted' }, 8000).run
  const before = S.stepKit(mounted, { e: 'tick' }, 8000 + S.SUPERVISION.startMs - 1)
  const after = S.stepKit(mounted, { e: 'tick' }, 8000 + S.SUPERVISION.startMs)
  const running = S.stepKit(req, { e: 'ready' }, 10).run
  const noop = S.stepKit(running, { e: 'mounted' }, 20)
  const host = code('src/web/studio/app/kit-host.ts')
  const mounts = host.match(/\.mount\(\)/g) ?? []
  const pump = /function pumpStarts[\s\S]*?starting\.size\s*<\s*SUPERVISION\.maxStarting[\s\S]*?\.mount\(\)[\s\S]*?step\(\{\s*e:\s*'mounted'\s*\}\)/.test(host)
  const queued = /if \(r\.action === 'mount'\)\s*\{[^}]*startQueue\.push\(this\)/.test(host)
  const noTick = /tick\(\): void \{\s*(\/\/[^\n]*\s*)?if \(startQueue\.includes\(this\)\) return/.test(host)
  ok('super.5 a start waits for one of 2 slots, its 5 s ready deadline counts from mount, a waiting host is never timed out, and the host mounts frames only from the start queue',
    S.SUPERVISION.maxStarting === 2 && before.run.state === 'starting' && after.run.state === 'backoff' && after.run.reason === 'never said it was ready' &&
    noop.run === running && noop.action === null && mounts.length === 1 && pump && queued && noTick,
    JSON.stringify({ max: S.SUPERVISION.maxStarting, before: before.run.state, after: after.run.state, mounts: mounts.length, pump, queued, noTick }))
}

// super.6. Panels of one kit share a process, so a start blocks every panel of that kit. One panel
// per kit starts at a time; pings a running panel misses while a sibling starts don't count, and its
// three-ping window begins again when that start ends; a hang with no sibling start is still caught.
// The runtime says hello to its parent's origin (never "*") so the port doesn't wait for the load event.
{
  const W = S.SUPERVISION.pingMs * S.SUPERVISION.missedPings
  const run = S.stepKit(S.stepKit(S.OFF, { e: 'enable' }, 0).run, { e: 'ready' }, 1000).run
  const excused = S.stepKit(run, { e: 'tick', sharedAt: 1000 + W + 500 }, 1000 + W + 600)
  const after = S.stepKit(run, { e: 'tick', sharedAt: 1000 + W + 500 }, 1000 + W + 500 + W)
  const alone = S.stepKit(run, { e: 'tick' }, 1000 + W)
  const host = code('src/web/studio/app/kit-host.ts')
  const rt = code('src/web/studio/kits/_runtime/tc-kit.ts')
  const onePerKit = /function pumpStarts[\s\S]*?\[\.\.\.starting\]\.some\(\(o\) => o\.kit\.name === h\.kit\.name\)\) \{ i\+\+; continue \}[\s\S]*?\.mount\(\)/.test(host)
  const passes = /step\(\{ e: 'tick', sharedAt: sharedAt\(this\) \}\)/.test(host) && /function leaveStart[\s\S]*?startEnded\.set\(h\.kit\.name/.test(host)
  const hello = /parent\.postMessage\(\{ tc: 'hello' \}, parentOrigin\)/.test(rt) && /ancestorOrigins/.test(rt)
  const routed = /tc !== 'hello'[\s\S]*?h\.owns\(e\.source\)[\s\S]*?h\.connect\(/.test(host) && /connect\(f: HTMLIFrameElement\): void \{\s*if \(this\.frame !== f \|\| !f\.contentWindow \|\| this\.port\) return/.test(host)
  ok('super.6 one panel per kit starts at a time; a sibling start excuses missed pings until it ends, then the window starts again; a hang with no sibling start is caught; the port goes to the frame on its hello, once',
    excused.run.state === 'running' && after.run.state === 'backoff' && after.run.reason === 'stopped answering' && alone.run.state === 'backoff' && onePerKit && passes && hello && routed,
    JSON.stringify({ excused: excused.run.state, after: after.run.state, alone: alone.run.state, onePerKit, passes, hello, routed }))
}

// gpu.1. The kit GPU budget (kit-gpu.ts): at most 6 gpu-heavy panels draw, the selected one always
// does, panels already drawing keep their slot over a larger newcomer, dormant and normal panels never
// count, and the answer doesn't depend on array order.
{
  const view = { x0: 0, y0: 0, x1: 2000, y1: 1000 }
  const heavy = (id, x, y, w = 300, h = 200, more = {}) => ({ id, heavy: true, dormant: false, x, y, w, h, ...more })
  const ten = Array.from({ length: 10 }, (_, i) => heavy(`s${i}`, (i % 5) * 400, Math.floor(i / 5) * 500))
  const plain = { id: 'chart', heavy: false, dormant: false, x: 0, y: 0, w: 300, h: 200 }
  const asleep = heavy('far', 0, 0, 300, 200, { dormant: true })
  const all = [...ten, plain, asleep]
  const first = S.gpuDrawing(all, view)
  const reversed = S.gpuDrawing([...all].reverse(), view)
  const paused = S.gpuPausedOf(all, first)
  const focused = S.gpuDrawing(all, view, { focused: 's9', held: first })
  const big = heavy('big', 600, 250, 900, 600)
  const sticky = S.gpuDrawing([...all, big], view, { held: first })
  const fresh = S.gpuDrawing([...all, big], view)
  const same = (a, b) => [...a].sort().join() === [...b].sort().join()
  ok('gpu.1 of 10 gpu-heavy panels 6 draw and 4 pause; normal and dormant panels never count; the selected panel draws; drawing panels keep their slot over a larger newcomer, which wins only without them; order-independent',
    S.KIT_GPU_BUDGET === 6 && first.size === 6 && paused.length === 4 && !first.has('chart') && !first.has('far') && !paused.includes('chart') && !paused.includes('far') &&
    same(first, reversed) && focused.has('s9') && focused.size === 6 && same(sticky, first) && fresh.has('big'),
    JSON.stringify({ first: [...first], paused, focused: [...focused], sticky: [...sticky], fresh: [...fresh] }))
}

// gpu.2. The budget is wired: the canvas computes it beside dormancy from each kit's gpu-heavy ask
// with the selected panel and the panels already drawing, the host pauses every kit on the paused
// list, and the review sheet's promise for gpu-heavy still says it pauses first.
{
  const canvas = code('src/web/studio/app/Canvas.tsx')
  const host = code('src/web/studio/app/kit-host.ts')
  const manifest = read('src/shared/studio/kit-manifest.ts')
  const computes = /gpuDrawing\(cands,[^)]*focused:\s*s\.selPanel,\s*held:\s*new Set\(s\.gpu\.drawing\)/.test(canvas) && /asks\.includes\('gpu-heavy'\)/.test(canvas)
  const pauses = /h\.pause\(!isRunning\(h\.panel\)\s*\|\|\s*paused\.includes\(h\.panel\)\)/.test(host) && /const paused = studio\.get\(\)\.gpu\.paused/.test(host)
  const promise = /'gpu-heavy':\s*'[^']*first to pause when the canvas is busy/.test(manifest)
  const heavyKits = kitNames().filter((k) => (JSON.parse(read(`src/web/studio/kits/${k}/kit.json`) || '{}').asks ?? []).includes('gpu-heavy'))
  ok('gpu.2 the canvas computes the budget from gpu-heavy asks, the selection and the panels already drawing; the host pauses every kit on the paused list; Shader and Scene ask for gpu-heavy',
    computes && pauses && promise && heavyKits.includes('shader') && heavyKits.includes('scene'), JSON.stringify({ computes, pauses, promise, heavyKits }))
}

// gpu.3. A gpu-heavy kit without a GPU slot isn't started at all: it waits in the start queue,
// unmounted and untimed (so it holds no WebGL context), and starts when it gets a slot. Only kits
// that are on compete for slots, and every change to the budget pumps the queue.
{
  const host = code('src/web/studio/app/kit-host.ts')
  const canvas = code('src/web/studio/app/Canvas.tsx')
  const waits = /function pumpStarts[\s\S]*?const drawing = studio\.get\(\)\.gpu\.drawing[\s\S]*?if \(h\.heavy && !drawing\.includes\(h\.panel\)\) \{ i\+\+; continue \}[\s\S]*?\.mount\(\)/.test(host)
  const heavy = /this\.heavy = kit\.asks\.includes\('gpu-heavy'\)/.test(host)
  const pumps = /studio\.sub\(\(\) => \{[\s\S]*?h\.pause\([\s\S]*?pumpStarts\(\)\s*\}\)/.test(host)
  const onOnly = /heavy:[^\n]*asks\.includes\('gpu-heavy'\)\s*&&\s*on\.has\(p\.id\)/.test(canvas) && /\['starting', 'running', 'backoff'\]/.test(canvas)
  ok('gpu.3 a gpu-heavy kit without a GPU slot waits unmounted in the start queue and starts when it gets one; only kits that are on compete; budget changes pump the queue',
    waits && heavy && pumps && onOnly, JSON.stringify({ waits, heavy, pumps, onOnly }))
}

// gpu.4. A panel without a GPU slot rests like a dormant one, so nothing is made for it: no video
// frames are cut for a waiting Shader, and a source only it needs rests too. The bus recomputes
// its live set when the budget changes.
{
  const model = code('src/web/studio/app/model.ts')
  const bus = code('src/web/studio/app/bus.ts')
  const rests = /function nodesOf[\s\S]*?s\.dormant\.includes\(id\)\s*\|\|\s*!!s\.gpu\?\.paused\.includes\(id\)[\s\S]*?dormant:\s*resting\(p\.id\)/.test(model)
  const keyed = /s\.gpu === lastGpu/.test(bus) && /lastGpu = s\.gpu/.test(bus)
  const N = (id, more = {}) => ({ id, inputs: {}, outputs: {}, dormant: false, ...more })
  // The video is scrolled away, so it runs only while a live panel needs its frames.
  const nodes = [N('video', { outputs: { frames: 'frames' }, dormant: true }), N('shader', { inputs: { frames: 'frames' }, dormant: true }), N('shader-2', { inputs: { frames: 'frames' } })]
  const wires = [{ id: 'a', from: { panel: 'video', port: 'frames' }, to: { panel: 'shader', port: 'frames' } }, { id: 'b', from: { panel: 'video', port: 'frames' }, to: { panel: 'shader-2', port: 'frames' } }]
  const one = S.liveTargets(wires, S.runningSet(wires, nodes), { panel: 'video', port: 'frames' }).map((w) => w.to.panel)
  const none = S.runningSet(wires, nodes.map((n) => n.id === 'shader-2' ? { ...n, dormant: true } : n))
  ok('gpu.4 a panel without a GPU slot rests like a dormant one: frames go only to the shader that draws, and with no shader drawing a scrolled-away video rests; the bus recomputes when the budget changes',
    rests && keyed && one.join() === 'shader-2' && !none.has('video'), JSON.stringify({ rests, keyed, one, none: [...none] }))
}

// isolate.1. Each kit's run is its own value: stepping one never changes another, and the
// host keeps one KitHost per panel, ticking each in its own try.
{
  const a = S.stepKit(S.stepKit(S.OFF, { e: 'enable' }, 0).run, { e: 'ready' }, 1).run
  const b = S.stepKit(S.stepKit(S.OFF, { e: 'enable' }, 0).run, { e: 'ready' }, 1).run
  const before = JSON.stringify(b)
  S.stepKit(a, { e: 'error', reason: 'boom' }, 10)
  const host = code('src/web/studio/app/kit-host.ts')
  const perPanel = /hosts\s*=\s*new Map/.test(host)
  ok('isolate.1 a crash step on one kit leaves another kit\'s run untouched, and the host keeps a separate host per panel',
    JSON.stringify(b) === before && b.state === 'running' && perPanel, JSON.stringify({ perPanel }))
}

// tc.1. The socket can turn a kit off and list it, but turning on and approving stay with the person.
{
  const on = S.parseStudioLine('kit on vision')
  const grant = S.parseStudioLine('kit grant vision camera')
  const approve = S.parseStudioLine('wire approve w10')
  const allow = S.parseStudioLine('allow')
  const off = S.parseStudioLine('kit off vision')
  ok('tc.1 tc kit on parses (the app answers it by opening the review sheet); kit grant and allow are refused as "Allow is yours to press", wire approve as approved on the canvas, by you',
    on.ok && on.req.verb === 'kit.on' && off.ok && [grant, allow].every((r) => !r.ok && /Allow is yours to press/.test(r.reason)) && !approve.ok && /on the canvas, by you/.test(approve.reason),
    JSON.stringify({ on, grant, approve, allow }))
}

// reach.1. The review sheet says what a kit can't do, network first.
{
  const r = S.parseKitManifest({ ...base(), asks: ['camera'] })
  const reach = r.ok ? S.reachOf(r.kit) : null
  ok('reach.1 the review sheet lists the camera ask in plain words and says the kit can\'t reach the network or press Allow',
    !!reach && reach.asks.length === 1 && /camera/i.test(reach.asks[0]) && reach.cant[0] === 'Reach the network' && reach.cant.some((c) => /press Allow/.test(c)), JSON.stringify(reach))
}

// docs.1. The kit docs and template say what the code does: the CSP word for word, the
// reserved spaces, the limits, and the supervision numbers. A fresh session builds from
// docs/kits.md alone, so a number that drifts there is a kit that fails for no reason it can see.
{
  const doc = read('docs/kits.md')
  const T = 'docs/kits/template'
  const tk = S.parseKitManifest(JSON.parse(read(`${T}/kit.json`)))
  const meta = `<meta http-equiv="Content-Security-Policy" content="${S.kitCsp()}">`
  const html = read(`${T}/panel.html`)
  const first = html.search(/<(script|link|style|img|video|iframe)\b/i)
  const n = (x) => x.toLocaleString('en-US')
  const L = S.VALUE_LIMITS
  const says = {
    csp: doc.includes('\n' + S.kitCsp() + '\n'),
    reserved: doc.includes(S.RESERVED_SPACES.join(', ') + '.'),
    types: S.PORT_TYPES.every((t) => doc.includes('| `' + t + '` |')),
    limits: doc.includes(`At most ${S.MAX_PORTS} of each`) && doc.includes(`Up to ${S.MAX_VERBS} commands`) && doc.includes(`from ${S.PANEL_MIN.join('×')} to ${S.PANEL_MAX.join('×')}`),
    values: [n(L.series), n(L.boxes) + ' boxes', n(L.track) + ' points', n(L.text) + ' characters', `${n(L.tableRows)} rows, ${L.tableCols} columns`].every((x) => doc.includes(x)),
    supervision: doc.includes(`At most ${S.SUPERVISION.maxStarting} frames start at once`) && doc.includes(`within ${S.SUPERVISION.startMs / 1000} s of its frame mounting`) &&
      doc.includes(`${['', 'One', 'Two', 'Three'][S.SUPERVISION.missedPings]} missed pings`) && doc.includes(`${S.SUPERVISION.maxRefused} refused values in a row`) &&
      doc.includes(S.SUPERVISION.backoffMs.map((ms) => `${ms / 1000} s`).join(', then ').replace(/, then (?=[^,]*$)/, ', then ')),
    gpu: doc.includes(`At most ${S.KIT_GPU_BUDGET} \`gpu-heavy\` panels draw at once`),
    template: tk.ok && tk.kit.verbs.length > 0 && Object.keys(tk.kit.inputs).length > 0 && Object.keys(tk.kit.outputs).length > 0,
    templateCsp: html.includes(meta) && !(first >= 0 && html.indexOf(meta) > first),
    templateNet: !/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|RTCPeerConnection)\b/.test(code(`${T}/panel.ts`))
  }
  const off = Object.entries(says).filter(([, v]) => !v).map(([k]) => k)
  ok('docs.1 docs/kits.md quotes the kit CSP, reserved spaces, port types, limits, supervision and GPU numbers as the code has them, and the template parses, carries the CSP first and names no network API', off.length === 0, off.join(', ') || 'all match')
}

// docs.2. Every `npm run` command the kit docs name is a real script. Five fresh sessions
// built kits from the docs and each one went looking for a build or typecheck command.
{
  const doc = read('docs/kits.md')
  const scripts = JSON.parse(read('package.json')).scripts ?? {}
  const named = [...new Set([...doc.matchAll(/npm run ([a-z][\w:-]*)/g)].map((m) => m[1]))]
  const missing = named.filter((s) => !(s in scripts))
  ok('docs.2 every `npm run` command docs/kits.md names is a script in package.json', named.length > 0 && missing.length === 0, missing.join(', ') || `${named.length} named: ${named.join(', ')}`)
}

// docs.3. The track axes in the docs are the ones log.track sends. A fresh session guessed
// z was altitude, and its kit drew the flight log side-on.
{
  const doc = read('docs/kits.md')
  const sends = /x: r\.east, y: r\.alt, z: -r\.north/.test(read('src/web/studio/app/panels.tsx'))
  ok('docs.3 docs/kits.md gives the track axes log.track sends (x east, y up, z south, in metres)', sends && doc.includes('position in metres with x east, y up (altitude) and z south'), sends ? 'match' : 'log.track no longer sends x east, y alt, z -north')
}

summary(results)
