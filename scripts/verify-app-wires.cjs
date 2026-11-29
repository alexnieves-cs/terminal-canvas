/* Verifies M703 in the app: wires between panels. A wire is plain data on
   the panel that receives it; it saves, loads, pastes and undoes with the
   panels; a wire whose panel or port is gone is dropped with a count; the
   rules (type, one wire per input, no loops) are wires.ts's, with its
   words; a value is checked on both sides and never reaches a kit that is
   paused; terminal text leaves escape-free through the outward gate; the
   agents table carries no money or tokens; and `tc wire` parses, refuses
   bad lines, and tags an agent's wire with who made it.
   Run with: npm run verify:app-wires

   Plain node. Everything here is pure or node-safe: the wire layer's judge
   and bus, the sources, kit-bus, and kit-host with a fake frame port (no
   iframe, no window). What only a running app can show (a value arriving
   inside a real kit's frame, undo from the palette) is
   scripts/app-wires-live.cjs (npm run app-wires:live). */
'use strict'
const { buildSync } = require('esbuild')
const { mkdirSync, readFileSync } = require('node:fs')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')
const OUT_DIR = join(ROOT, 'out', 'verify')
mkdirSync(OUT_DIR, { recursive: true })
const OUT = join(OUT_DIR, 'app-wires.cjs')
buildSync({
  entryPoints: [join(__dirname, 'app-wires-entry.cjs')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'error',
  external: ['electron', 'node-pty'],
  alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
})
// kit-host reads document.hidden for its pause and the window's size for
// its GPU budget; a node tier has neither, so the smallest stand-ins.
// It also mounts its frame on creation: a fake element takes the attributes.
const fakeElement = () => { const attrs = {}; return { className: '', src: '', setAttribute(k, v) { attrs[k] = String(v) }, getAttribute(k) { return attrs[k] ?? null }, addEventListener() {}, remove() {} } }
globalThis.document = globalThis.document ?? { hidden: false, addEventListener() {}, createElement: fakeElement }
globalThis.window = globalThis.window ?? { innerWidth: 1600, innerHeight: 1000, addEventListener() {}, setInterval, clearInterval }
const M = require(OUT)
const { ok, results } = require('./lib/checks.cjs').createChecks()

const read = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8') } catch { return '' } }
/* Code without comments, so a sentence explaining a rule does not satisfy it. */
const code = (rel) => read(rel).replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1')
const clone = (v) => JSON.parse(JSON.stringify(v))
const attempt = (fn) => { try { return { value: fn() } } catch (error) { return { threw: String(error && error.message || error) } } }

/* ── Fixtures ─────────────────────────────────────────────────────────── */

const manifest = (name, title, inputs, outputs) => ({ name, title, version: '0.1.0', panel: { entry: 'panel.html', size: [420, 260] }, inputs, outputs, asks: [], verbs: [] })
const MANIFESTS = {
  chart: manifest('chart', 'Chart', { a: 'series', b: 'series' }, {}),
  relay: manifest('relay', 'Relay', { x: 'number' }, { y: 'number' }),
  grid: manifest('grid', 'Grid', { rows: 'table' }, {})
}
const kitsWith = (m) => ({ loaded: true, manifest: (n) => m[n] })
const KITS = kitsWith(MANIFESTS)
const C = { x: 0, y: 0 }
const P = M.panels
const note = (id, text = '3 1 4 1 5') => P.makeNotePanel(id, C, 1, 'sticky', text)
const kit = (id, name) => P.makeKitPanel(id, C, 2, name, MANIFESTS[name].title, [420, 260])
const claude = (id) => P.makePanel(id, C, 3, { cwd: '/work/proj', command: 'claude', args: [], agent: 'claude' })
const shell = (id) => P.makePanel(id, C, 4, { cwd: '/work/proj', command: '/bin/sh', args: [] })
const ref = (panel, port) => ({ panel, port })
let wireSeq = 0
/* The canvas's tryAdd without React: judge on the panels, then write the graph back onto them. */
function addOn(panels, from, to, opts = {}, kits = KITS) {
  const r = M.judge.judgeAdd(panels, kits, from, to, { id: opts.id ?? `wr${++wireSeq}`, ...opts })
  return r.ok ? { ok: true, panels: M.panelWires.applyGraph(panels, r.wires), result: r } : { ok: false, reason: r.reason }
}
const graph = (panels) => M.panelWires.graphOf(panels)

/* ── The model: parse, round trip ────────────────────────────────────── */

{
  let panels = [note('nt1'), kit('k1', 'chart')]
  panels = addOn(panels, ref('nt1', 'numbers'), ref('k1', 'a'), { by: 'Claude' }).panels
  const persisted = M.adapt.fromPanels(panels)
  const file = JSON.stringify({ version: 1, activeWorkspaceId: 'w1', workspaces: [{ id: 'w1', name: 'Canvas', panels: persisted }] })
  const { snapshot, warnings } = M.parseLayout(file)
  const back = M.adapt.toPanels(snapshot.workspaces[0].panels)
  const k1 = back.find((p) => p.rect.id === 'k1')
  const warn = []
  const byLong = M.panelWires.parseWires([{ id: 'wa', port: 'a', from: { panel: 'nt1', port: 'numbers' }, by: `  ${'x'.repeat(200)}  `, pending: true }], warn, 'k1')
  const pendingBad = M.panelWires.parseWires([{ id: 'wb', port: 'a', from: { panel: 'nt1', port: 'numbers' }, pending: 'yes' }], warn, 'k1')
  const emptyList = M.parsePanel({ ...clone(persisted.find((p) => p.id === 'k1')), wires: [] }, new Set(), [])
  ok('appwire.parse.1 a wire saves and loads with its panel: fromPanels, the layout parser and toPanels give back the same wire (id, port, source, by); by is trimmed and capped, pending takes only true, and an empty list is no list',
    !warnings.some((w) => /wire/.test(w)) && JSON.stringify(k1?.wires) === JSON.stringify(panels.find((p) => p.rect.id === 'k1').wires) &&
      k1.wires[0].by === 'Claude' && k1.wires[0].from.panel === 'nt1' &&
      byLong?.[0]?.by.length === M.panelWires.WIRE_BY_MAX && byLong[0].pending === true && pendingBad?.[0]?.pending === undefined &&
      emptyList !== null && emptyList.wires === undefined,
    JSON.stringify({ warnings, wires: k1?.wires, by: byLong?.[0]?.by.length, pendingBad, emptyWires: emptyList?.wires }))
}

{
  const warnings = []
  const raw = [
    { id: 'good', port: 'a', from: { panel: 'nt1', port: 'numbers' } },
    { port: 'b', from: { panel: 'nt1', port: 'numbers' } },
    { id: 'w2', port: 'Not A Port', from: { panel: 'nt1', port: 'numbers' } },
    { id: 'w3', port: 'b' },
    { id: 'w4', port: 'b', from: { panel: 'k1', port: 'y' } },
    { id: 'w5', port: 'a', from: { panel: 'nt2', port: 'numbers' } },
    { id: 'good', port: 'b', from: { panel: 'nt2', port: 'numbers' } },
    'a string',
    null
  ]
  const got = attempt(() => M.panelWires.parseWires(raw, warnings, 'k1'))
  const notList = []
  const gotNotList = attempt(() => M.panelWires.parseWires({ id: 'x' }, notList, 'k1'))
  const panel = attempt(() => M.parsePanel({ id: 'k1', x: 0, y: 0, w: 420, h: 260, z: 1, kind: 'kit', kitName: 'chart', title: 'Chart', wires: raw }, new Set(), []))
  ok('appwire.parse.2 a malformed wire is dropped with a warning naming why (no id, a bad port, no source, its own panel, a second wire into one input, a repeated id, not a record) and never throws; a wires field that is not a list is dropped whole',
    !got.threw && got.value?.length === 1 && got.value[0].id === 'good' &&
      ['no usable id', 'names no input port', 'names no source', 'feeds its own panel', 'a second wire into a', 'a second wire good', 'not a record'].every((w) => warnings.some((x) => x.includes(w))) &&
      !gotNotList.threw && gotNotList.value === undefined && notList.some((w) => /not a list/.test(w)) &&
      !panel.threw && panel.value?.wires?.length === 1,
    JSON.stringify({ got, warnings, notList, panelWires: panel.value?.wires }))
}

/* ── Load: a wire whose panel or port is gone ────────────────────────── */

{
  let panels = [note('nt1'), kit('k1', 'chart'), kit('k2', 'chart')]
  panels = addOn(panels, ref('nt1', 'numbers'), ref('k1', 'a'), { id: 'wa' }).panels
  const persisted = clone(M.adapt.fromPanels(panels))
  const k1 = persisted.find((p) => p.id === 'k1')
  k1.wires = [...(k1.wires ?? []), { id: 'wb', port: 'b', from: { panel: 'gone1', port: 'numbers' } }]
  const k2 = persisted.find((p) => p.id === 'k2')
  k2.wires = [{ id: 'wc', port: 'a', from: { panel: 'gone2', port: 'numbers' } }, { id: 'wa', port: 'b', from: { panel: 'nt1', port: 'numbers' } }]
  const file = JSON.stringify({ version: 1, activeWorkspaceId: 'w1', workspaces: [{ id: 'w1', name: 'Canvas', panels: persisted }] })
  const parsed = attempt(() => M.parseLayout(file))
  const back = parsed.value?.snapshot.workspaces[0].panels ?? []
  const w = parsed.value?.warnings ?? []
  ok('appwire.load.1 on load, a wire whose source panel is not in the file is dropped, only it, with a count ("dropped 1 wire(s) on panel k1: no such panel"); a wire id another panel already holds is dropped by name; the file still loads',
    !parsed.threw && back.length === 3 &&
      JSON.stringify(back.find((p) => p.id === 'k1')?.wires?.map((x) => x.id)) === '["wa"]' && back.find((p) => p.id === 'k2')?.wires === undefined &&
      w.some((x) => x === 'dropped 1 wire(s) on panel k1: no such panel') && w.some((x) => x === 'dropped 1 wire(s) on panel k2: no such panel') &&
      w.some((x) => /dropped wire wa on panel k2: another panel already holds that id/.test(x)),
    JSON.stringify({ threw: parsed.threw, warnings: w, k1: back.find((p) => p.id === 'k1')?.wires, k2: back.find((p) => p.id === 'k2')?.wires }))
}

{
  let panels = [note('nt1'), kit('k1', 'chart'), kit('r1', 'relay'), kit('r2', 'relay')]
  panels = addOn(panels, ref('nt1', 'numbers'), ref('k1', 'a'), { id: 'wa' }).panels
  panels = addOn(panels, ref('nt1', 'numbers'), ref('k1', 'b'), { id: 'wb' }).panels
  panels = addOn(panels, ref('r1', 'y'), ref('r2', 'x'), { id: 'wr' }).panels
  // The chart kit lost its b input, and the relay kit its y output, since the wires were saved.
  const shrunk = kitsWith({ ...MANIFESTS, chart: manifest('chart', 'Chart', { a: 'series' }, {}), relay: manifest('relay', 'Relay', { x: 'number' }, {}) })
  const pruned = attempt(() => M.panelWires.pruneDeadWires(panels, M.judge.portsIn(panels, shrunk)))
  const same = M.panelWires.pruneDeadWires(panels, M.judge.portsIn(panels, KITS))
  // A hand-edited file can close a loop addWire would refuse: the closing wire goes.
  const looped = M.panelWires.applyGraph(panels, [...graph(panels), { id: 'wl', from: ref('r2', 'y'), to: ref('r1', 'x') }])
  const loopPruned = M.panelWires.pruneDeadWires(looped, M.judge.portsIn(looped, KITS))
  const uw = code('src/renderer/wires/useWires.ts')
  ok('appwire.load.2 once the kits say their ports, a wire into an input or from an output that is gone is dropped with why (no input b, no output r1.y) and the rest kept; nothing gone returns the same panels; a loop in the file loses its closing wire; the canvas logs the count',
    !pruned.threw && pruned.value.dropped.length === 2 &&
      pruned.value.dropped.some((d) => d.wire === 'wb' && d.why === 'no input b') && pruned.value.dropped.some((d) => d.wire === 'wr' && d.why === 'no output r1.y') &&
      JSON.stringify(graph(pruned.value.panels).map((x) => x.id)) === '["wa"]' &&
      same.panels === panels && same.dropped.length === 0 &&
      loopPruned.dropped.length === 1 && loopPruned.dropped[0].why === 'it closes a loop' &&
      /console\.warn\(`\[wires\] dropped \$\{dropped\.length\} wire\(s\) on load/.test(uw),
    JSON.stringify({ dropped: pruned.value?.dropped, kept: pruned.value && graph(pruned.value.panels).map((x) => x.id), loop: loopPruned.dropped }))
}

/* ── History: delete prunes in one step, undo restores both ───────────── */

{
  const H = M.history
  let panels = [note('nt1'), kit('k1', 'chart'), kit('r1', 'relay'), kit('r2', 'relay')]
  panels = addOn(panels, ref('nt1', 'numbers'), ref('k1', 'a'), { id: 'wa' }).panels
  panels = addOn(panels, ref('r1', 'y'), ref('r2', 'x'), { id: 'wr' }).panels
  let h = H.createHistory(panels)
  const closed = P.removePanel(h.present, 'nt1')
  h = H.pushHistory(h, closed)
  const pastAfterClose = h.past.length
  const k1Closed = h.present.find((p) => p.rect.id === 'k1')
  h = H.undoHistory(h)
  const restored = h.present
  // Closing the RECEIVING panel takes the wires it held with it.
  const closedTarget = P.removePanel(panels, 'r2')
  ok('appwire.history.1 closing a panel drops the wires it fed in the same history step (one entry, the receiving panel keeps its other wires), and one undo brings back both the panel and its wire; closing a receiver takes its own wires with it',
    pastAfterClose === 1 && !h.present.some((p) => p === undefined) && k1Closed?.wires === undefined &&
      restored.some((p) => p.rect.id === 'nt1') && JSON.stringify(graph(restored).map((w) => w.id).sort()) === '["wa","wr"]' &&
      JSON.stringify(graph(closed).map((w) => w.id)) === '["wr"]' && graph(closedTarget).length === 1 && graph(closedTarget)[0].id === 'wa',
    JSON.stringify({ pastAfterClose, k1Closed: k1Closed?.wires, restored: graph(restored), afterClose: graph(closed), closedTarget: graph(closedTarget) }))
}

{
  const H = M.history
  const base = [note('nt1'), kit('k1', 'chart')]
  let h = H.createHistory(base)
  const added = addOn(h.present, ref('nt1', 'numbers'), ref('k1', 'a'), { id: 'wa', by: 'Claude' })
  h = H.pushHistory(h, added.panels)
  const one = h.past.length
  h = H.undoHistory(h)
  const undone = graph(h.present).length
  h = H.redoHistory(h)
  const redone = graph(h.present)
  // Copy: a wire between two copied panels goes with them under new ids; one from outside the copy does not.
  const canCopy = typeof read('src/renderer/flowchart/object-clipboard.ts') === 'string' && /pruneWiresFrom|wires/.test(code('src/renderer/flowchart/object-clipboard.ts'))
  ok('appwire.history.2 a new wire is one history step: undo removes it and redo puts the same wire back (its id and its tag); the clipboard carries wires',
    added.ok && one === 1 && undone === 0 && redone.length === 1 && redone[0].id === 'wa' && redone[0].by === 'Claude' && canCopy,
    JSON.stringify({ one, undone, redone, canCopy }))
}

/* ── The rules, with wires.ts's words ────────────────────────────────── */

{
  const panels = [note('nt1'), kit('k1', 'chart'), kit('r1', 'relay')]
  const textIntoSeries = addOn(panels, ref('nt1', 'text'), ref('k1', 'a'))
  const seriesOk = addOn(panels, ref('nt1', 'numbers'), ref('k1', 'a'))
  const numberIntoSeries = addOn(panels, ref('r1', 'y'), ref('k1', 'b'))
  const seriesIntoNumber = addOn(panels, ref('nt1', 'numbers'), ref('r1', 'x'))
  ok('appwire.rule.1 a type mismatch is refused in wires.ts\'s words (text sends text, a takes series), number feeds series (canFeed\'s one widening), series does not feed number',
    textIntoSeries.ok === false && /: text sends text, a takes series$/.test(textIntoSeries.reason) &&
      seriesOk.ok === true && numberIntoSeries.ok === true &&
      seriesIntoNumber.ok === false && /numbers sends series, x takes number$/.test(seriesIntoNumber.reason),
    JSON.stringify({ textIntoSeries, seriesOk: seriesOk.ok, numberIntoSeries: numberIntoSeries.ok, seriesIntoNumber }))
}

{
  let panels = [note('nt1'), note('nt2'), kit('k1', 'chart')]
  panels = addOn(panels, ref('nt1', 'numbers'), ref('k1', 'a'), { id: 'wa' }).panels
  const second = addOn(panels, ref('nt2', 'numbers'), ref('k1', 'a'))
  const again = addOn(panels, ref('nt1', 'numbers'), ref('k1', 'a'))
  const replaced = addOn(panels, ref('nt2', 'numbers'), ref('k1', 'a'), { id: 'wn', replace: true })
  ok('appwire.rule.2 one wire per input: a second wire into a taken input is refused ("a on Chart already has a wire; replace it instead"), the same wire twice is refused, and replace swaps it in one step',
    second.ok === false && second.reason === 'a on Chart already has a wire; replace it instead' &&
      again.ok === false && again.reason === 'Those two ports are already wired' &&
      replaced.ok === true && replaced.result.replaced?.id === 'wa' && JSON.stringify(graph(replaced.panels).map((w) => `${w.id}:${w.from.panel}`)) === '["wn:nt2"]',
    JSON.stringify({ second, again, replaced: replaced.ok && graph(replaced.panels) }))
}

{
  let panels = [kit('r1', 'relay'), kit('r2', 'relay'), kit('r3', 'relay'), note('nt1')]
  panels = addOn(panels, ref('r1', 'y'), ref('r2', 'x')).panels
  panels = addOn(panels, ref('r2', 'y'), ref('r3', 'x')).panels
  const loop = addOn(panels, ref('r3', 'y'), ref('r1', 'x'))
  const self = addOn(panels, ref('r1', 'y'), ref('r1', 'x'))
  const fromInput = addOn(panels, ref('r1', 'x'), ref('r3', 'x'))
  const intoOutput = addOn(panels, ref('nt1', 'numbers'), ref('r1', 'y'))
  const gone = addOn(panels, ref('nope', 'y'), ref('r1', 'x'))
  ok('appwire.rule.3 a loop is refused and named ("That would make a loop: Relay to Relay to Relay to Relay"), and so are a panel feeding itself, a wire from an input, a wire into an output, and a wire from a panel that is gone',
    loop.ok === false && /^That would make a loop: Relay to Relay to Relay to Relay$/.test(loop.reason) &&
      self.ok === false && self.reason === "A panel can't feed itself" &&
      fromInput.ok === false && /is an input; start a wire from an output$/.test(fromInput.reason) &&
      intoOutput.ok === false && /is an output; end a wire on an input$/.test(intoOutput.reason) &&
      gone.ok === false && gone.reason === 'That panel is gone',
    JSON.stringify({ loop, self, fromInput, intoOutput, gone }))
}

/* ── Values: checked on both sides; a paused kit gets nothing ─────────── */

/* A kit panel as the host makes it, with a fake frame port in place of the iframe's. */
function hostFor(panel, name) {
  const posted = []
  const box = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 420, bottom: 260, width: 420, height: 260, x: 0, y: 0 }), replaceChildren() {} }
  const host = new M.kitHost.KitHost(panel, MANIFESTS[name], box)
  host.port = { postMessage: (m) => posted.push(m), close() {} }
  M.kitStore.kitsStore.set((s) => ({ ...s, runs: { ...s.runs, [panel]: { state: 'running', since: 0, restarts: 0 } } }))
  return { host, posted }
}

{
  const { posted } = hostFor('k1', 'chart')
  const panels = addOn([note('nt1'), kit('k1', 'chart')], ref('nt1', 'numbers'), ref('k1', 'a')).panels
  const g = graph(panels)
  const running = new Set(['nt1', 'k1'])
  // Count what the bus hands on, so the output-side check is proven on its own,
  // not only by the kit's input check behind it.
  const handed = []
  const deliver = (p, port, v) => { handed.push(v); return M.wireKits.deliverToRunningKit(p, port, v) }
  const wrongOut = M.bus.sendAlong(g, running, ref('nt1', 'numbers'), 'series', 'not numbers', deliver)
  const tooLong = M.bus.sendAlong(g, running, ref('nt1', 'numbers'), 'series', new Array(M.portTypes.VALUE_LIMITS.series + 1).fill(1), deliver)
  const postedAfterBad = posted.length
  const handedAfterBad = handed.length
  const wrongIn = M.kitBus.deliverToKit('k1', 'a', { not: 'a series' })
  const noPort = M.kitBus.deliverToKit('k1', 'zz', [1])
  const postedAfterIn = posted.length
  const good = M.bus.sendAlong(g, running, ref('nt1', 'numbers'), 'series', [3, 1, 4], deliver)
  const one = M.kitBus.deliverToKit('k1', 'b', 7)
  ok('appwire.value.1 a wrong-type value never reaches a kit: the bus stops it at the output\'s type (and at VALUE_LIMITS), deliverToKit stops it at the input\'s, nothing is posted to the frame; a good series and a single number into a series input arrive',
    wrongOut.sent.length === 0 && wrongOut.refused.length === 1 && tooLong.sent.length === 0 && tooLong.refused.length === 1 && handedAfterBad === 0 && postedAfterBad === 0 &&
      wrongIn === 'refused' && noPort === 'no such input' && postedAfterIn === 0 &&
      good.sent.length === 1 && one === 'sent' && posted.length === 2 && JSON.stringify(posted[0]) === '{"t":"in","port":"a","v":[3,1,4]}',
    JSON.stringify({ wrongOut, tooLong: tooLong.refused, handedAfterBad, wrongIn, noPort, good, one, posted }))
}

{
  const { host, posted } = hostFor('k2', 'chart')
  const deliver = M.wireKits.deliverToRunningKit
  const before = deliver('k2', 'a', [1, 2])
  host.pause(true)
  const paused = deliver('k2', 'a', [3, 4])
  const pausedDirect = M.kitBus.deliverToKit('k2', 'a', [5])
  host.pause(false)
  M.kitStore.kitsStore.set((s) => ({ ...s, runs: { ...s.runs, k2: { state: 'ready', since: 0, restarts: 0 } } }))
  const notYet = deliver('k2', 'a', [6])
  M.kitStore.kitsStore.set((s) => ({ ...s, runs: { ...s.runs, k2: { state: 'running', since: 0, restarts: 0 } } }))
  // Off screen with nothing running downstream: dormant, so the bus sends it nothing at all.
  const panels = addOn([note('nt9'), kit('k2', 'chart')], ref('nt9', 'numbers'), ref('k2', 'a')).panels
  const asleep = M.judge.runningIn(panels, graph(panels), KITS, (id) => id === 'k2')
  const calls = []
  const spy = (p, port, v) => { calls.push(p); return deliver(p, port, v) }
  const toAsleep = M.bus.sendAlong(graph(panels), asleep, ref('nt9', 'numbers'), 'series', [9], spy)
  const awake = M.judge.runningIn(panels, graph(panels), KITS, () => false)
  ok('appwire.pause.1 a paused kit panel gets nothing (the wire door says not running and the host\'s own sink refuses too), nor one still starting; a kit that is dormant on its own is out of the running set, so the bus never calls it; awake, the note and the kit both run',
    before === 'sent' && paused === 'not running' && pausedDirect === 'not running' && notYet === 'not running' &&
      posted.filter((m) => m.t === 'in').length === 1 && !asleep.has('k2') && !asleep.has('nt9') && toAsleep.sent.length === 0 && calls.length === 0 &&
      awake.has('k2') && awake.has('nt9'),
    JSON.stringify({ before, paused, pausedDirect, notYet, posted, asleep: [...asleep], toAsleep, awake: [...awake] }))
}

/* ── Sources ──────────────────────────────────────────────────────────── */

{
  const ESC = '\x1b'
  const gate = new M.sources.LineGate('panel t1', 250)
  gate.push(`${ESC}[1;32mPASS${ESC}[0m build\r\n`)
  gate.push(`${ESC}]133;A${ESC}\\$ make${ESC}]133;B\x07\n`)
  gate.push(`${ESC}]8;;https://example.test${ESC}\\link${ESC}]8;;${ESC}\\ text\n`)
  gate.push(`progress 10%\rprogress 50%\rprogress 100%\n`)
  gate.push(`${ESC}(B${ESC}=bell\x07 tab\there${ESC}[2K${ESC}[1G done\n`)
  gate.push(`token ghp_${'A1b2C3d4E5'.repeat(4)} end\n`)
  gate.push('partial with no newline')
  const first = gate.take(1000)
  const soon = gate.take(1100)
  gate.push(' finished\n')
  const later = gate.take(1300)
  const lines = (first ?? '').split('\n')
  ok('appwire.term.1 a terminal\'s output reaches a wire as clean text: colour, OSC 133 marks, OSC 8 links, charset and keypad escapes, line erases and bells gone (a tab stays), a carriage return keeps only the last state, a secret is redacted by the outward gate, a partial line waits for its newline, and a second batch inside 250 ms waits',
    lines[0] === 'PASS build' && lines[1] === '$ make' && lines[2] === 'link text' && lines[3] === 'progress 100%' &&
      lines[4] === 'bell tab\there done' && !/ghp_/.test(lines[5] ?? '') && /^token .+ end$/.test(lines[5] ?? '') && lines.length === 6 &&
      !/[\x00-\x08\x0b-\x1f\x7f]/.test(first ?? '\x00') && soon === null && later === 'partial with no newline finished',
    JSON.stringify({ first, soon, later }))
}

{
  const cards = [
    { agent: 'claude', task: 'Fix the login', folder: 'proj', state: 'wants-you', since: 1000, cost: 4.2, costUsd: 4.2, tokens: 12000, usage: { input: 5 } },
    { agent: 'codex', task: 'Write tests', folder: 'api', state: 'busy', since: 5000, spend: 1 },
    { agent: 'shell', task: '', folder: 'proj', state: 'idle', since: 0 }
  ]
  const rows = M.sources.agentsTable(cards, 11_000)
  const table = M.portTypes.checkValue('table', rows)
  const live = M.agentsSource.readAgentsTable([claude('t1'), shell('t2'), note('nt1')], [{ panelId: 't1', title: 'Ship wires' }], 50_000)
  const srcs = ['src/renderer/wires/wire-sources.ts', 'src/renderer/wires/agents-source.ts', 'src/renderer/wires/AgentsNode.tsx']
  const money = srcs.filter((f) => /\b(cost|costUsd|tokens?|usage|spend|price|usd|dollars?)\b|\$\{?\s*\d|'\$'/i.test(code(f).replace(/import[^\n]*\n/g, '')))
  ok('appwire.agents.1 the agents table is one row per agent (a shell is not one) with exactly kind, task, folder, state and how long, and no money or token field even when the cards carry them; its rows pass the table type; its source code reads no cost, tokens, usage or spend',
    JSON.stringify(M.sources.AGENTS_COLUMNS) === '["kind","task","folder","state","waited"]' &&
      rows.length === 2 && rows.every((r) => r.length === 5) && JSON.stringify(rows[0]) === '["claude","Fix the login","proj","wants-you",10]' &&
      !/4\.2|12000|cost|token|usage|spend/i.test(JSON.stringify(rows)) && table &&
      live.length === 1 && live[0][0] === 'claude' && live[0][1] === 'Ship wires' && live[0][2] === 'proj' && money.length === 0,
    JSON.stringify({ rows, live, money }))
}

{
  const agents = P.makeAgentsPanel('agents', C, 1)
  const ports = M.ports.portsOfPanel(agents, KITS)
  const wired = addOn([agents, kit('g1', 'grid')], ref('agents', 'table'), ref('g1', 'rows'))
  const persisted = M.adapt.fromPanels([agents])
  const parsed = M.parsePanel(clone(persisted[0]), new Set(), [])
  const back = M.adapt.toPanels([parsed])[0]
  const t = M.ports.portsOfPanel(claude('t1'), KITS)
  const n = M.ports.portsOfPanel(note('nt1'), KITS)
  const notLoaded = M.ports.portsOfPanel(kit('k1', 'chart'), { loaded: false, manifest: () => undefined })
  ok('appwire.kind.1 the agents source is its own kind: not a terminal, saved and loaded as kind agents, with one table output a wire can carry to a table input; a terminal offers lines (text), a note text (text) and numbers (series); a kit\'s ports wait for its manifest',
    P.isAgentsPanel(agents) && !P.isTerminalPanel(agents) && parsed?.kind === 'agents' && back && P.isAgentsPanel(back) &&
      JSON.stringify(ports) === '{"inputs":{},"outputs":{"table":"table"}}' && wired.ok === true &&
      JSON.stringify(t) === '{"inputs":{},"outputs":{"lines":"text"}}' && JSON.stringify(n) === '{"inputs":{},"outputs":{"text":"text","numbers":"series"}}' &&
      notLoaded === null,
    JSON.stringify({ ports, wired: wired.ok || wired.reason, parsed, t, n, notLoaded }))
}

/* ── tc wire: the CLI, the socket, the canvas's answer ───────────────── */

{
  const env = { TC_PANEL_TOKEN: 'tok-1', TC_PANEL_ID: 't1' }
  const line = (argv) => { const r = M.cli.buildRequest(argv, env); return r.kind === 'ok' ? JSON.parse(r.line) : r }
  const parse = (argv) => { const r = M.cli.buildRequest(argv, env); return r.kind === 'ok' ? M.protocol.parseControlLine(r.line) : r }
  const add = parse(['wire', 'add', 'nt1.numbers', 'chart.a'])
  const addReplace = parse(['wire', 'add', 'nt1.numbers', 'chart.a', '--replace'])
  const rm = parse(['wire', 'rm', 'wr4'])
  const remove = parse(['wire', 'remove', 'wr4'])
  const list = parse(['wire', 'list'])
  const listPanel = parse(['wire', 'list', '--panel', 'chart'])
  const sent = line(['wire', 'add', 'nt1.numbers', 'chart.a'])
  ok('appwire.cli.1 tc wire add, rm (or remove) and list parse with tc-studio\'s grammar and reach the socket as wire requests; add and rm carry the panel\'s token, never its claimed id',
    add.kind === 'ok' && JSON.stringify(add.req) === '{"verb":"wire","op":"add","from":{"panel":"nt1","port":"numbers"},"to":{"panel":"chart","port":"a"},"token":"tok-1"}' &&
      addReplace.kind === 'ok' && addReplace.req.replace === true &&
      rm.kind === 'ok' && JSON.stringify(rm.req) === '{"verb":"wire","op":"rm","id":"wr4","token":"tok-1"}' &&
      remove.kind === 'ok' && remove.req.id === 'wr4' &&
      list.kind === 'ok' && JSON.stringify(list.req) === '{"verb":"wire","op":"list"}' && listPanel.kind === 'ok' && listPanel.req.panel === 'chart' &&
      sent.panelId === undefined && sent.token === 'tok-1',
    JSON.stringify({ add, addReplace, rm, remove, list, listPanel, sent }))
}

{
  const env = {}
  const usage = (argv) => M.cli.buildRequest(argv, env)
  const bad = [
    ['wire'], ['wire', 'add'], ['wire', 'add', 'nt1.numbers'], ['wire', 'add', 'nt1.numbers', 'chart.a', 'extra.port'],
    ['wire', 'add', 'nt1.Numbers', 'chart.a'], ['wire', 'add', 'nt1', 'chart.a'], ['wire', 'add', 'n 1.text', 'chart.a'],
    ['wire', 'add', 'nt1.numbers', 'chart.a', '--force'], ['wire', 'rm'], ['wire', 'rm', 'a', 'b'], ['wire', 'rm', 'bad id!'],
    ['wire', 'list', '--panel'], ['wire', 'list', 'extra'], ['wire', 'approve', 'wr1'], ['wire', 'zap']
  ].map((argv) => [argv.join(' '), usage(argv)])
  const socket = [
    { verb: 'wire', op: 'add', from: 'nt1', to: 'chart.a' },
    { verb: 'wire', op: 'add', from: 'nt1.numbers', to: 'chart.A' },
    { verb: 'wire', op: 'add', from: 'nt1.numbers', to: 'chart.a', replace: 'yes' },
    { verb: 'wire', op: 'rm', id: '' },
    { verb: 'wire', op: 'list', panel: 'a b' },
    { verb: 'wire', op: 'zap' },
    { verb: 'wire', op: 'add', from: 'nt1.numbers', to: 'chart.a', token: '' },
    { verb: 'wire', op: 'add', from: 'nt1.numbers', to: 'chart.a', args: [] }
  ].map((f) => M.protocol.parseControlLine(JSON.stringify(f)))
  ok('appwire.cli.2 bad tc wire lines are refused with usage, never sent: a missing or extra word, a port name out of the grammar, a space, an unknown flag, approve (yours to press), an unknown op; the socket refuses the same shapes on its own',
    bad.every(([, r]) => r.kind === 'usage' && typeof r.error === 'string' && r.error.length > 0) &&
      bad.find(([l]) => l === 'wire approve wr1')[1].error === 'A wire that leaves the canvas is approved on the canvas, by you' &&
      socket.every((r) => r.kind === 'bad'),
    JSON.stringify({ bad: bad.filter(([, r]) => r.kind !== 'usage'), socket: socket.filter((r) => r.kind !== 'bad') }))
}

(async () => {
  {
    const asks = []
    const canvas = { ask: async (req) => { asks.push(req); return { kind: 'ok', id: 'wr9', said: 'ok' } } }
    const h = M.handler.createControlHandler({ panelOfToken: (t) => (t === 'tok-1' ? 't1' : undefined), wires: canvas })
    const withToken = await h({ verb: 'wire', op: 'add', from: ref('nt1', 'numbers'), to: ref('k1', 'a'), token: 'tok-1' })
    const forged = await h({ verb: 'wire', op: 'add', from: ref('nt1', 'numbers'), to: ref('k1', 'a'), token: 'not-minted' })
    const noToken = await h({ verb: 'wire', op: 'rm', id: 'wr9' })
    const none = await M.handler.createControlHandler({ wires: { ask: async () => null } })({ verb: 'wire', op: 'list' })
    const absent = await M.handler.createControlHandler({})({ verb: 'wire', op: 'list' })

    // The canvas's own answer: the same judge, tagged from the caller panel.
    let panels = [note('nt1'), kit('k1', 'chart'), claude('t1'), shell('t2')]
    const ctx = () => ({
      panels,
      portsOf: M.judge.portsIn(panels, KITS),
      titleOf: (id) => M.judge.titleIn(panels, id, KITS),
      tryAdd: (from, to, opts) => { const r = M.judge.judgeAdd(panels, KITS, from, to, { id: `wr${++wireSeq}`, ...opts }); if (r.ok) panels = M.panelWires.applyGraph(panels, r.wires); return r },
      remove: (id) => { const g = graph(panels); if (!g.some((w) => w.id === id)) return false; panels = M.panelWires.applyGraph(panels, M.wires.removeWire(g, id)); return true },
      takes: () => true,
      by: M.answer.wiredBy
    })
    const byClaude = M.answer.answerWire({ op: 'add', from: ref('nt1', 'numbers'), to: ref('k1', 'a'), caller: 't1' }, ctx())
    const tag = graph(panels)[0]?.by
    const refused = M.answer.answerWire({ op: 'add', from: ref('nt1', 'text'), to: ref('k1', 'b'), caller: 't1' }, ctx())
    const listed = M.answer.answerWire({ op: 'list' }, ctx())
    const byShell = M.answer.wiredBy(shell('t2'))
    const byNobody = M.answer.wiredBy(undefined)
    const rmBad = M.answer.answerWire({ op: 'rm', id: 'nope' }, ctx())
    const rmOk = M.answer.answerWire({ op: 'rm', id: byClaude.id }, ctx())
    ok('appwire.cli.3 the socket names the caller from its token (a token this window never minted is refused) and asks the canvas; the canvas tags a wire made from a claude panel "Claude wired numbers on the note to a on Chart", a plain shell or no panel "A script", lists the wire, refuses a bad one in wires.ts\'s words, and removes by id',
      withToken.ok === true && asks[0]?.caller === 't1' && forged.ok === false && /not one this window minted/.test(forged.error) &&
        noToken.ok === true && asks[1]?.caller === undefined && none.ok === false && /no canvas answered/.test(none.error) && absent.ok === false &&
        byClaude.kind === 'ok' && /^Claude wired numbers on the note to a on Chart \(wr\d+\)$/.test(byClaude.said) && tag === 'Claude' &&
        refused.kind === 'refused' && /text sends text, b takes series$/.test(refused.reason) &&
        listed.kind === 'ok' && listed.wires.length === 1 && listed.wires[0].from === 'nt1.numbers' && listed.wires[0].to === 'k1.a' && listed.wires[0].type === 'series' && listed.wires[0].by === 'Claude' &&
        byShell === 'A script' && byNobody === 'A script' && rmBad.kind === 'refused' && rmOk.kind === 'ok' && graph(panels).length === 0,
      JSON.stringify({ withToken, asks, forged, none, byClaude, tag, refused, listed, byShell, rmBad, rmOk }))
  }

  require('./lib/studio-load.cjs').summary(results)
})()
