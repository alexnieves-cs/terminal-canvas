/* Verifies M703's wires, Stage 1 prototype: type checks, the order panels
   compute in, undo, dormant panels pausing, and that a wire leaving the
   canvas carries nothing until the person allows it.
   Run with: npm run verify:wires

   Plain node over the pure graph in src/shared/studio/wires.ts, plus a few
   reads of the studio's own files to check the UI uses that graph and not a
   copy of the rules. */
const { loadStudio, code, summary } = require('./lib/studio-load.cjs')
const S = loadStudio('wires')
const { ok, results } = require('./lib/checks.cjs').createChecks()

// The demo's own graph: a video feeding Vision and a Shader, Vision feeding a
// Chart and the Shader's uniform, and a file export that leaves the canvas.
const NODES = [
  { id: 'video', title: 'Video', inputs: {}, outputs: { frames: 'frames', time: 'time' } },
  { id: 'vision', title: 'Vision', inputs: { frames: 'frames' }, outputs: { boxes: 'boxes', count: 'number' } },
  { id: 'chart', title: 'Chart', inputs: { values: 'series' }, outputs: {} },
  { id: 'shader', title: 'Shader', inputs: { frames: 'frames', uCount: 'number' }, outputs: { image: 'frames' } },
  { id: 'export', title: 'CSV export', inputs: { values: 'series' }, outputs: {}, outward: { what: 'writes a file outside the canvas' } }
]
const P = (panel, port) => ({ panel, port })
let n = 0
const add = (wires, from, to, opts = {}, nodes = NODES) => S.addWire(wires, nodes, from, to, { id: `w${++n}`, ...opts })
const chain = (...pairs) => pairs.reduce((ws, [a, b]) => { const r = add(ws, a, b); if (!r.ok) throw new Error(r.reason); return r.wires }, [])
const BASE = chain(
  [P('video', 'frames'), P('vision', 'frames')],
  [P('video', 'frames'), P('shader', 'frames')],
  [P('vision', 'count'), P('chart', 'values')],
  [P('vision', 'count'), P('shader', 'uCount')]
)
const dormant = (...ids) => NODES.map((x) => ({ ...x, dormant: ids.includes(x.id) }))
const set = (s) => [...s].sort().join(',')
const canon = (ws) => JSON.stringify([...ws].map((w) => JSON.stringify(w)).sort())

// type.1. Equal types join; a number widens into a series; nothing narrows.
{
  const r = add([], P('vision', 'boxes'), P('chart', 'values'))
  ok('type.1 number feeds series, series does not feed number, and boxes into a series input is refused with both types named',
    S.canFeed('number', 'series') && !S.canFeed('series', 'number') && !r.ok &&
    /^Boxes on a frame can't feed a series of numbers: boxes sends boxes, values takes series$/.test(r.reason), JSON.stringify(r))
}

// type.2. Every pair of port types follows that one rule.
{
  const bad = []
  for (const a of S.PORT_TYPES) for (const b of S.PORT_TYPES) if (S.canFeed(a, b) !== (a === b || (a === 'number' && b === 'series'))) bad.push(`${a}->${b}`)
  ok(`type.2 all ${S.PORT_TYPES.length ** 2} port type pairs follow the one widening rule`, bad.length === 0, bad.join(', '))
}

// dir.1. Direction, self, missing ports and duplicates are refused in words.
{
  const rs = {
    fromInput: add([], P('vision', 'frames'), P('shader', 'frames')),
    toOutput: add([], P('video', 'frames'), P('vision', 'boxes')),
    self: add([], P('shader', 'image'), P('shader', 'frames')),
    missing: add([], P('video', 'audio'), P('vision', 'frames')),
    gone: add([], P('nope', 'x'), P('vision', 'frames')),
    dup: add(BASE, P('video', 'frames'), P('vision', 'frames'))
  }
  const want = { fromInput: /is an input; start a wire from an output/, toOutput: /is an output; end a wire on an input/, self: /can't feed itself/, missing: /has no output called audio/, gone: /panel is gone/, dup: /already wired/ }
  const miss = Object.keys(want).filter((k) => rs[k].ok || !want[k].test(rs[k].reason))
  ok('dir.1 a wire from an input, into an output, into its own panel, from a missing port or panel, or a second copy of a wire is refused with the reason', miss.length === 0, miss.map((k) => `${k}: ${rs[k].reason}`).join(' | '))
}

// busy.1. An input takes one wire: a second refuses unless the caller replaces, which swaps, never stacks.
{
  const nodes = [...NODES, { id: 'n1', title: 'Num', inputs: {}, outputs: { v: 'number' } }]
  const refused = add(BASE, P('n1', 'v'), P('chart', 'values'), {}, nodes)
  const rep = add(BASE, P('n1', 'v'), P('chart', 'values'), { replace: true }, nodes)
  const into = rep.ok ? rep.wires.filter((w) => w.to.panel === 'chart') : []
  ok('busy.1 a second wire into a busy input is refused with "replace it instead"; with replace it swaps the old one out and reports which',
    !refused.ok && /Chart already has a wire; replace it instead/.test(refused.reason) && rep.ok && into.length === 1 && into[0].from.panel === 'n1' && rep.replaced?.from.panel === 'vision',
    JSON.stringify({ refused: refused.reason, replaced: rep.replaced }))
}

// loop.1. A wire that would close a cycle is refused and names the cycle.
{
  const nodes = [...NODES, { id: 'mix', title: 'Mixer', inputs: { a: 'frames' }, outputs: { out: 'frames' } }]
  const ws = add(BASE, P('shader', 'image'), P('mix', 'a'), {}, nodes).wires
  const loop = add(ws, P('mix', 'out'), P('vision', 'frames'), { replace: true }, nodes)
  ok('loop.1 Mixer back into Vision is refused (even as a replace), naming every panel on the loop',
    !loop.ok && loop.reason === 'That would make a loop: Vision to Shader to Mixer to Vision', loop.reason)
}

// order.1. Every panel computes after the panels that feed it, the same way every run.
{
  const order = S.computeOrder(BASE, NODES)
  const at = (id) => order.indexOf(id)
  const shuffled = S.computeOrder([...BASE].reverse(), [...NODES].reverse())
  ok('order.1 every source computes before what it feeds, all five panels are ordered, and shuffling the lists changes nothing',
    BASE.every((w) => at(w.from.panel) < at(w.to.panel)) && order.length === NODES.length && JSON.stringify(order) === JSON.stringify(shuffled), order.join(' > '))
}

// undo.1. Add, replace, approve and remove each undo and redo exactly, in order.
{
  const nodes = [...NODES, { id: 'n1', title: 'Num', inputs: {}, outputs: { v: 'number' } }]
  let wires = []
  let h = S.EMPTY_HISTORY
  const states = [canon(wires)]
  const commit = (op, next) => { wires = next; h = S.record(h, op); states.push(canon(wires)) }
  const doAdd = (from, to, id, replace) => { const r = S.addWire(wires, nodes, from, to, { id, replace }); if (!r.ok) throw new Error(r.reason); commit({ op: 'add', wire: r.wire, ...(r.replaced ? { replaced: r.replaced } : {}) }, r.wires) }
  doAdd(P('video', 'frames'), P('vision', 'frames'), 'u1')
  doAdd(P('vision', 'count'), P('chart', 'values'), 'u2')
  doAdd(P('n1', 'v'), P('chart', 'values'), 'u3', true)
  doAdd(P('vision', 'count'), P('export', 'values'), 'u4')
  commit({ op: 'approve', wire: wires.find((w) => w.id === 'u4') }, S.approveWire(wires, 'u4'))
  commit({ op: 'remove', wire: wires.find((w) => w.id === 'u1') }, S.removeWire(wires, 'u1'))
  const back = []
  for (let i = states.length - 2; i >= 0; i--) { const r = S.undo(wires, h); wires = r.wires; h = r.history; back.push(canon(wires) === states[i]) }
  const none = S.undo(wires, h)
  const fwd = []
  for (let i = 1; i < states.length; i++) { const r = S.redo(wires, h); wires = r.wires; h = r.history; fwd.push(canon(wires) === states[i]) }
  ok('undo.1 six changes (three adds, one a replace, an approve and a remove) undo step by step to empty and redo to the same wires',
    back.length === 6 && back.every(Boolean) && none === null && fwd.every(Boolean) && canon(wires) === states[6], JSON.stringify({ back, fwd }))
}

// undo.2. The UI keeps one history: connect, disconnect and approve all commit through it.
{
  const model = code('src/web/studio/app/model.ts')
  const commits = (model.match(/commit\(\{ op: '(add|remove|approve)'/g) || []).length
  const own = /function undoWire\(\)[\s\S]*?undo\(s\.wires, s\.history\)/.test(model) && /function redoWire\(\)[\s\S]*?redo\(s\.wires, s\.history\)/.test(model)
  ok('undo.2 the studio commits add, remove and approve through the shared ops and undoes them with the shared undo and redo', commits === 3 && own, JSON.stringify({ commits, own }))
}

// dormant.1. A dormant panel works only while something live downstream needs it.
{
  const noUniform = BASE.filter((w) => w.to.port !== 'uCount')
  const shaderOnly = S.runningSet(noUniform, dormant('video', 'vision', 'chart'))
  const shaderUniform = S.runningSet(BASE, dormant('video', 'vision', 'chart'))
  const allAway = S.runningSet(BASE, dormant('video', 'vision', 'chart', 'shader'))
  const chartLive = S.runningSet(BASE, dormant('video', 'vision', 'shader'))
  ok('dormant.1 with the chart scrolled away, a live shader keeps the video running and Vision rests, unless Vision feeds the shader\'s uCount; with everything away nothing runs; a live chart wakes Vision and the video',
    set(shaderOnly) === 'export,shader,video' && set(shaderUniform) === 'export,shader,video,vision' && set(allAway) === 'export' && set(chartLive) === 'chart,export,video,vision',
    JSON.stringify({ shaderOnly: set(shaderOnly), shaderUniform: set(shaderUniform), allAway: set(allAway), chartLive: set(chartLive) }))
}

// dormant.2. A resting panel gets nothing, and the kit inside is told it paused.
{
  const host = code('src/web/studio/app/kit-host.ts')
  const rt = code('src/web/studio/kits/_runtime/tc-kit.ts')
  const panels = code('src/web/studio/app/panels.tsx')
  // The host may also pause a kit waiting for a GPU slot (kit-gpu.ts); it must still pause every kit outside the running set.
  const subPause = /studio\.sub\(\(\) => \{\s*(?:const paused = studio\.get\(\)\.gpu\.paused\s*)?for \(const h of hosts\.values\(\)\) h\.pause\(!isRunning\(h\.panel\)(?: \|\| paused\.includes\(h\.panel\))?\)/.test(host)
  const drops = /if \(!this\.port \|\| this\.paused\) \{[^}]*close/.test(host)
  const tells = /m\.t === 'pause'[^\n]*for \(const f of pause\) f\(/.test(rt)
  const video = /if \(!live && !el\.paused\) el\.pause\(\)/.test(panels)
  ok('dormant.2 the host pauses every kit that is not in the running set, drops (and closes) values sent to a paused kit, the kit runtime calls tc.onPause, and the video element pauses when nothing live needs it',
    subPause && drops && tells && video, JSON.stringify({ subPause, drops, tells, video }))
}

// out.1. A wire into a node that leaves the canvas starts pending and carries nothing.
{
  const r = add(BASE, P('vision', 'count'), P('export', 'values'))
  const w = r.ok ? r.wire : null
  const nodes = dormant('video', 'vision', 'chart', 'shader')
  const run = r.ok ? S.runningSet(r.wires, nodes) : new Set()
  const targets = r.ok ? S.liveTargets(r.wires, new Set(['export', 'chart', 'shader']), P('vision', 'count')) : []
  ok('out.1 a wire into the CSV export is pending, does not flow, is left out of the live targets, and does not wake Vision or the video',
    !!w && w.pending === true && !S.flows(w) && !targets.some((t) => t.id === w.id) && set(run) === 'export', JSON.stringify({ w, run: set(run), targets: targets.map((t) => t.id) }))
}

// out.2. Only approval clears pending, and only on that wire.
{
  const r = add(BASE, P('vision', 'count'), P('export', 'values'))
  const approved = S.approveWire(r.wires, r.wire.id)
  const w = approved.find((x) => x.id === r.wire.id)
  const others = approved.filter((x) => x.id !== r.wire.id)
  const run = S.runningSet(approved, dormant('video', 'vision', 'chart', 'shader'))
  const replay = S.applyOp(r.wires, { op: 'add', wire: r.wire })
  ok('out.2 approving the export wire clears pending on it alone and wakes its sources; re-adding it through an op keeps it pending',
    !w.pending && S.flows(w) && JSON.stringify(others) === JSON.stringify(BASE) && set(run) === 'export,video,vision' && replay.find((x) => x.id === r.wire.id).pending === true,
    JSON.stringify({ run: set(run) }))
}

// out.3. The only way to approve is the person's press on the canvas.
{
  const files = ['App.tsx', 'Canvas.tsx', 'Console.tsx', 'Command.tsx', 'Sheets.tsx', 'panels.tsx', 'agents.ts', 'bus.ts', 'kit-host.ts']
  const approveWireCallers = [...files, 'model.ts'].filter((f) => /\bapproveWire\(/.test(code(`src/web/studio/app/${f}`)))
  const approveCallers = files.filter((f) => /\bapprove\(/.test(code(`src/web/studio/app/${f}`)))
  const button = /<button className="btn p sm" onClick=\{\(\) => approve\(wire\.id\)\}>Allow writes<\/button>/.test(code('src/web/studio/app/panels.tsx'))
  const socket = S.parseStudioLine('wire approve w4')
  ok('out.3 approveWire is called only by model.approve, which only the "Allow writes" button calls; tc wire approve is refused',
    approveWireCallers.join() === 'model.ts' && approveCallers.join() === 'panels.tsx' && button && !socket.ok && /approved on the canvas, by you/.test(socket.reason),
    JSON.stringify({ approveWireCallers, approveCallers, button, socket }))
}

// bus.1. The bus checks every value against its output's type and sends only along live wires.
{
  const bus = code('src/web/studio/app/bus.ts')
  const checks = /if \(!type \|\| !checkValue\(type, v\)\) \{ counts\.refused\+\+; return false \}/.test(bus)
  const live = (bus.match(/liveTargets\(studio\.get\(\)\.wires, live, from\)/g) || []).length >= 2
  ok('bus.1 emit refuses (and counts) a value its output type does not allow, and both emit paths send only to live targets', checks && live, JSON.stringify({ checks, live }))
}

// value.1. checkValue holds each type to its shape and its limit.
{
  const L = S.VALUE_LIMITS
  const cases = [
    ['number', 3, true], ['number', NaN, false], ['number', '3', false],
    ['time', 1.5, true], ['time', -1, false],
    ['series', [1, 2, 3], true], ['series', new Array(L.series + 1).fill(0), false], ['series', [1, Infinity], false],
    ['text', 'hi', true], ['text', 'x'.repeat(L.text + 1), false],
    ['boxes', [{ x: 0.1, y: 0.2, w: 0.3, h: 0.3, label: 'car' }], true], ['boxes', [{ x: 2, y: 0, w: 0.1, h: 0.1 }], false], ['boxes', [{ x: 0, y: 0, w: 0.1, h: 0.1, label: 'x'.repeat(41) }], false],
    ['track', [{ t: 0, x: 1, y: 2, z: 3 }], true], ['track', [{ t: 0, x: 1, y: 2 }], false],
    ['table', [[1, 'a']], true], ['table', [new Array(L.tableCols + 1).fill(0)], false],
    ['frames', { width: 640, height: 360 }, true], ['frames', {}, false],
    ['pcm', { length: 1024, sampleRate: 48000 }, true], ['pcm', null, false],
    ['event', 'tick', true], ['event', null, false]
  ]
  const bad = cases.filter(([t, v, want]) => S.checkValue(t, v) !== want).map(([t, , want]) => `${t} expected ${want}`)
  ok(`value.1 ${cases.length} values across all ten types pass or fail their shape and size limits as expected`, bad.length === 0, bad.join(', '))
}

summary(results)
