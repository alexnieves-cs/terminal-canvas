// suite: electron
/* M1276. What each part of the One zoom window COSTS, as work and not as time, so that the answer is the same on
   every machine and in every run. Ten rooms; in the first stand twelve agents, ten of whom write without a pause: each
   beat is one word in each of six chats and one line in each of four terminals.

     writes      how often a part changes the page while the agents write and nobody touches anything, in a second
     calls       how often the new window's own functions are called in that second, and how often anything is rendered
     restyled    how many things a movement has to restyle, and how many it has to lay out

   A part over its limit is red, with the lane it belongs to. The limits are about twice what it cost when they were
   set (M1276): raise one only if you can say what the person gets for it. What is not seen here: one call that takes
   long, and what the graphics card does. How long a frame takes is scripts/bench-one.cjs, on a Mac.
   Run with: npm run build, then this file under Electron. TC_COST=1 prints everything it counted. */
let runPanelsSuite
try { ({ runPanelsSuite } = require('./panels-harness.cjs')) } catch (error) { console.error('FAIL  harness failed to load:', error); process.exit(1) }
const { ipcMain } = require('electron')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { buildSync } = require('esbuild')

const ROOT = join(__dirname, '..')
const model = (() => {
  const { outputFiles } = buildSync({ entryPoints: [join(ROOT, 'src/shared/rooms/index.ts')], bundle: true, write: false, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared') } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
  return mod.exports
})()

/* The first that holds the changed thing owns it. */
const PARTS = [
  ['the lead and the prompt bar (YA)', '.lead, [class^="lead-"]'],
  ['the level bar and the frame (YS)', '.one-bar, .one__said'],
  ['the floor (YS)', '.one-layer[data-one-level="floor"]'],
  ['a screen (YB)', '.one-layer[data-one-level="screen"], .room__screen'],
  ['a room (YM)', '.one-layer[data-one-level="room"]'],
  ['the camera (YS)', '.one-stage'],
  ['the parts at every level (the lane named in extras.tsx)', '.one'],
  ['the covered app', '.app'],
  ['anything else on the page', 'html']
]
/* In a second. Where nothing is named for a part it may write REST times. */
const WRITES = { 'the lead and the prompt bar (YA)': 40, 'a screen (YB)': 100 }, REST = 20
const CALLS = { floor: 42_000, room: 52_000, chat: 58_000, 'floor again': 42_000, terminal: 54_000 }
const RENDERS = { floor: 400, room: 980, chat: 1150, 'floor again': 400, terminal: 940 }
/* In one whole movement. */
const MOVES = { pinch: { restyled: 12_000, layouts: 52, laidOut: 1500 }, flight: { restyled: 16_000, layouts: 66, laidOut: 2200 } }
const BEATS = 40, BEAT_MS = 50

runPanelsSuite('speedcost', 120000, async (ctx) => {
  const { IPC_EVENTS, attachPtyLifecycle, ok, ptyManager, settle, sleep, waitUntil, wc, win } = ctx
  attachPtyLifecycle(win, () => ptyManager.detachAll())
  win.showInactive()
  wc.setBackgroundThrottling(false)
  const js = (code) => wc.executeJavaScript(code)
  const say = (x) => JSON.stringify(x)

  /* ── Ten rooms and twelve agents ── */
  const terminals = [], chats = []
  for (let i = 0; i < 6; i += 1) {
    const had = await js(`window.__m4aSessions().map((s) => s.id)`)
    wc.send(IPC_EVENTS.PRESET_SPAWN, { command: '/bin/cat', cwd: tmpdir(), args: [], title: `T${i}`, focus: false })
    terminals.push(await waitUntil(async () => (await js(`window.__m4aSessions().map((s) => s.id)`)).find((id) => !had.includes(id)) ?? null, 8000))
  }
  for (let i = 0; i < 6; i += 1) {
    await js(`window.__m73Chat(${say(tmpdir())})`)
    chats.push(await waitUntil(async () => (await js(`[...document.querySelectorAll('.panel[data-panel-kind="chat"]')].map((p) => p.dataset.panelId)`)).find((id) => !chats.includes(id)) ?? null, 8000))
  }
  let list = [], at = Date.now() - 1e6
  const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }
  for (let i = 0; i < 10; i += 1) list = [...list, must(model.newRoom({ id: `r${i}`, name: `Room ${i + 1}`, goal: 'One thing, done well', at: at += 1000 }))]
  ;[...terminals, ...chats].forEach((id, i) => { list = must(model.makeMove(list, { kind: 'hire', roomId: 'r0', agentId: `p:${id}`, panelId: id }, { id: `m${i}`, at: at += 1000, by: 'lead', why: 'The work needs somebody' })) })
  for (const c of ['room:list', 'room:save']) ipcMain.removeHandler(c)
  let stored = list
  ipcMain.handle('room:list', () => stored)
  ipcMain.handle('room:save', (_e, _w, save) => { const r = model.saveRooms(stored, save); if (r.kind === 'saved') stored = r.rooms; return r })
  if (!wc.debugger.isAttached()) wc.debugger.attach('1.3') // on a Mac the harness has
  // As in a window somebody is using: the keyboard goes back to the card you came out of, and a card with the keyboard has its room made ready.
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
  await js(`window.canvas.settings.set('labs.oneZoom', true)`)
  wc.send(IPC_EVENTS.SETTINGS_CHANGED, 'labs.oneZoom')
  const cards = await waitUntil(async () => (await js(`document.querySelectorAll('.one-floor__card').length`)) === 10, 8000)
  ok('one-speed.cost.1 ten rooms are on the floor, and twelve agents in the first', cards && terminals.length === 6 && chats.every(Boolean), say({ cards, terminals, chats }))

  /* ── Agents at work ── */
  const turn = (id, event) => wc.send(IPC_EVENTS.AGENT_EVENT, { id, ...event })
  for (const id of chats) {
    turn(id, { type: 'status', status: 'streaming' })
    turn(id, { type: 'message-start', messageId: 'm' })
    turn(id, { type: 'block-start', index: 0, block: { type: 'text', text: '' } })
  }
  for (const id of terminals) wc.send(IPC_EVENTS.AGENT_STATE, { panelId: id, state: 'busy' })
  // The last ones opened are still attached to their panels, and here, with no graphics card, xterm then makes rows nobody sees.
  const printing = terminals.slice(0, 4)
  let n = 0
  const beat = () => {
    n += 1
    for (const id of chats) turn(id, { type: 'block-delta', index: 0, text: `word${n} ` })
    for (const id of printing) wc.send('pty:data', { panelId: id, data: `line ${n} of what it prints\r\n` })
  }

  /* ── In the page ── */
  await js(`window.__cost = (() => {
    const q = (s) => document.querySelector(s), raf = () => new Promise(requestAnimationFrame), sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const parts = ${say(PARTS)}
    const level = () => q('.one-layer[data-here]')?.dataset.oneLevel
    const rest = async (want) => { const end = performance.now() + 8000; while (!(level() === want && !q('.one-stage').hasAttribute('data-moving'))) { if (performance.now() > end) throw new Error('never came to rest at ' + want + ', at ' + level()); await sleep(16) } }
    const push = async (el, k) => { const r = el.getBoundingClientRect(), at = { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }; for (let i = 0; i < 24; i += 1) { el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: k, ...at })); await raf() } }
    const counts = {}, who = {}
    const watch = new MutationObserver((list) => { for (const m of list) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement
      if (el === null || el === undefined || !el.isConnected) continue
      // What a terminal draws is its program's.
      if (el.closest('.xterm') !== null) continue
      const part = parts.find(([, s]) => el.closest(s) !== null)?.[0] ?? 'gone'
      counts[part] = (counts[part] ?? 0) + 1
      const what = part + ': ' + m.type + (m.attributeName ? ' ' + m.attributeName : '') + ' on ' + el.tagName.toLowerCase() + '.' + String(el.getAttribute('class') ?? '').split(' ')[0]
      who[what] = (who[what] ?? 0) + 1
    } })
    return {
      rest,
      watch: () => { for (const o of [counts, who]) for (const k of Object.keys(o)) delete o[k]; watch.observe(document, { subtree: true, childList: true, characterData: true, attributes: true }) },
      stop: () => { watch.takeRecords(); watch.disconnect(); return { counts, who: Object.entries(who).sort((a, b) => b[1] - a[1]).slice(0, 6) } },
      to: async (where, id) => {
        if (where === 'floor') { q('.one-stage').focus(); if (level() !== 'floor') document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '0', metaKey: true, bubbles: true, cancelable: true })); return rest('floor') }
        if (level() === 'floor') { q('[data-room-card="r0"] .one-floor__card').click(); await rest('room') }
        if (where === 'room') return
        q('.one-layer[data-one-level="room"] [data-screen-of="' + id + '"] .room__screen').click(); return rest('screen')
      },
      fly: async (id) => { await window.__cost.to('screen', id); await sleep(200); await window.__cost.to('floor') },
      pinch: async () => { await push(q('[data-room-card="r0"] .one-floor__card'), -12); await rest('room'); await sleep(200); await push(q('.one-stage'), 12); await rest('floor') }
    }
  })(); 0`)

  /* ── At rest ── */
  await wc.debugger.sendCommand('Profiler.enable')
  await wc.debugger.sendCommand('Profiler.startPreciseCoverage', { callCount: true, detailed: false })
  /** How often a function of the new window's own code was called, and how often anything was rendered, in a second: work that changes nothing on the page shows here alone. */
  const calls = ({ result }, s) => {
    const of = (chunk) => result.filter((x) => x.url.includes(`/assets/${chunk}-`)).flatMap((x) => x.functions)
    const mine = of('OneZoom').map((f) => [`${f.functionName || 'no name'}:${f.ranges[0].startOffset}`, f.ranges[0].count])
    // React is in whichever file the build put it.
    const renders = result.filter((x) => x.url.includes('/assets/')).flatMap((x) => x.functions).find((f) => f.functionName === 'renderWithHooks')?.ranges[0].count ?? 0
    return { all: Math.round(mine.reduce((a, [, n]) => a + n, 0) / s), renders: Math.round(renders / s), most: mine.sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${Math.round(n / s)} ${k}`) }
  }
  const all = {}
  const counted = async (beats) => {
    await js(`window.__cost.watch()`)
    await wc.debugger.sendCommand('Profiler.takePreciseCoverage') // and start from nothing
    const t0 = Date.now()
    for (let i = 0; i < beats; i += 1) { beat(); await sleep(BEAT_MS) }
    const s = (Date.now() - t0) / 1000
    const work = calls(await wc.debugger.sendCommand('Profiler.takePreciseCoverage'), s), r = await js(`window.__cost.stop()`)
    return { ...work, writes: Object.fromEntries(Object.entries(r.counts).map(([k, v]) => [k, Math.round(v / s)])), who: r.who.map(([k, v]) => `${Math.round(v / s)} ${k}`) }
  }
  const over = (writes) => Object.entries(writes).filter(([part, n]) => n > (WRITES[part] ?? REST)).map(([part, n]) => `${part} writes ${n} times a second, and may ${WRITES[part] ?? REST}`)
  for (const [where, to, id] of [['floor', 'floor'], ['room', 'room'], ['chat', 'screen', chats[0]], ['floor again', 'floor'], ['terminal', 'screen', terminals[0]]]) {
    await js(`window.__cost.to(${say(to)}, ${say(id ?? null)})`)
    if (where === 'floor again') {
      const rooms = () => js(`document.querySelectorAll('.one-layer:not([data-one-level="floor"])').length`)
      // It is made ready a moment after you are back, so first it has to be seen there.
      const there = await waitUntil(async () => (await rooms()) > 0, 3000).catch(() => false)
      const gone = await waitUntil(async () => (await rooms()) === 0, 9000).catch(() => false)
      ok('one-speed.cost.ready a room that was only made ready is let go of, and nobody in it is drawn any more', there === true && gone === true, `it was there: ${there}, and now ${await rooms()} levels besides the floor`)
    }
    for (let i = 0; i < 20; i += 1) { beat(); await sleep(BEAT_MS) }
    const r = all[where] = await counted(BEATS)
    if (process.env.TC_COST) console.log(`COST ${where}: ${r.all} calls, ${r.renders} renders, writes ${say(r.writes)}\n     ${[...r.who, ...r.most].join('\n     ')}`)
  }
  for (const [where, r] of Object.entries(all)) {
    const name = where.replace(' ', '-')
    ok(`one-speed.cost.writes.${name} while twelve agents write, no part changes the page more than it may`, over(r.writes).length === 0, `${over(r.writes).join('. ')}. ${say(r.who)}`)
    ok(`one-speed.cost.calls.${name} and the new window works no more than it may`, r.all > 0 && r.renders > 0 && r.all <= CALLS[where] && r.renders <= RENDERS[where], `${r.all} calls a second of ${CALLS[where]}, ${r.renders} renders of ${RENDERS[where]}. Called most: ${say(r.most)}`)
  }
  // A check that cannot go red says nothing.
  await js(`window.__cost.to('floor')`)
  await js(`window.__plant = setInterval(() => { document.querySelector('.one-floor__card').dataset.planted = Math.random() }, 10), 0`)
  const planted = over((await counted(20)).writes)
  await js(`clearInterval(window.__plant), delete document.querySelector('.one-floor__card').dataset.planted`)
  ok('one-speed.cost.seen a part that starts to change the page all the time is found, by name', planted.length === 1 && planted[0].startsWith('the floor (YS)'), say(planted))

  /* ── In movement ── */
  await wc.debugger.sendCommand('Profiler.stopPreciseCoverage')
  await js(`window.__cost.to('floor')`)
  const moved = async (what, run) => {
    const traceEvents = []
    let all
    const whole = new Promise((r) => { all = r })
    const hear = (_e, method, params) => { if (method === 'Tracing.dataCollected') traceEvents.push(...params.value); if (method === 'Tracing.tracingComplete') all() }
    wc.debugger.on('message', hear)
    await wc.debugger.sendCommand('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline'], excludedCategories: ['*'] } })
    await js(run)
    await wc.debugger.sendCommand('Tracing.end'); await whole
    wc.debugger.off('message', hear)
    const of = (name) => traceEvents.filter((e) => e.name === name && e.ph === 'X' && (e.args?.elementCount ?? e.args?.beginData) !== undefined)
    const sum = (l, f) => l.reduce((a, e) => a + f(e), 0), frames = traceEvents.filter((e) => e.name === 'FireAnimationFrame').length
    const styled = of('UpdateLayoutTree'), laid = of('Layout')
    const r = { frames, styles: styled.length, restyled: sum(styled, (e) => e.args.elementCount ?? 0), layouts: laid.length, laidOut: sum(laid, (e) => e.args.beginData?.dirtyObjects ?? 0), largest: Math.max(0, ...styled.map((e) => e.args.elementCount ?? 0)) }
    if (process.env.TC_COST) console.log(`COST ${what} ${say(r)}`)
    return r
  }
  for (const [what, run] of [['pinch', 'pinch()'], ['flight', `fly(${say(chats[0])})`]]) {
    await js(`window.__cost.${run}`) // once outside the numbers
    // A build machine can stand still for a whole movement, and then nothing was measured.
    const r = await moved(what, `window.__cost.${run}`).then((x) => (x.frames > 20 ? x : moved(what, `window.__cost.${run}`))), most = MOVES[what]
    ok(`one-speed.cost.moves.${what} in and out again restyles and lays out no more than it may`, r.frames > 20 && r.restyled > 0 && Object.entries(most).every(([k, n]) => r[k] <= n), `${say(r)}, and it may ${say(most)}`)
  }
  await settle()
})
