'use strict'
/* M1101, M1102. What the floor says, and where the camera's levels are, in plain
   node: only what was recorded is said, the geometry comes back exactly, and no
   depth has nothing on it. The real window is verify-one-floor-zoom.cjs. */
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { buildSync } = require('esbuild')
const ROOT = join(__dirname, '..')
let failed = 0
const ok = (name, pass, detail = '') => { if (!pass) failed += 1; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass || !detail ? '' : ` — ${detail}`}`) }
const say = (x) => JSON.stringify(x)
const load = (entry) => {
  const { outputFiles } = buildSync({ entryPoints: [join(ROOT, entry)], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty' } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
  return mod.exports
}
const R = load('src/shared/rooms/index.ts'), F = load('src/renderer/one/floor/facts.ts'), L = load('src/renderer/one/camera/levels.ts'), G = load('src/renderer/one/camera/gestures.ts'), H = load('src/renderer/one/floor/index.tsx')
const { roomScene } = require('./one-floor-scene.cjs')

/* ── What the floor says ── */
{
  const ids = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8']
  const names = Object.fromEntries('Ada Bram Cleo Dov Edda Finn Gala Hugo'.split(' ').map((n, i) => [`p:${ids[i]}`, n]))
  const scene = roomScene(R, ids)
  const states = { a1: { word: 'asleep', tone: 'asleep' }, a2: { word: 'working', tone: 'working' }, a4: { word: 'working', tone: 'working' } }
  const source = (rooms, over = {}) => ({ nameOf: (id) => names[id], stateOf: (p) => states[p], titleOf: (id) => ({ w1: 'Export', p1: 'Refunds' })[id], roomNameOf: (id) => rooms.find((r) => r.id === id)?.name, factsOf: () => ({ requests: [], questions: [] }), ...over })
  const see = (rooms, over) => rooms.map((r) => F.floorRoom(r, source(rooms, over)))
  const [web, pay, api] = see(scene.now())
  const ada = web.agents[0]
  ok('one-floor.facts.1 an agent that holds a task and is asleep is said to do both: its state is its panel\'s, its work is the room\'s', ada.word === 'asleep' && ada.work === 'building “Export”' && ada.mark === 'idle', say(ada))
  ok('one-floor.facts.2 an agent with nothing open is not called idle', web.agents[2].word === 'no conversation open' && web.agents[2].work === undefined, say(web.agents[2]))
  ok('one-floor.facts.3 what waits for you comes before what happened last, and says why', pay.waiting.length === 1 && pay.line.text === '“Refunds” cannot go on. The test needs a clean database', say(pay.line))
  ok('one-floor.facts.4 with nothing waiting, the line is the newest thing recorded', web.line.who === 'Ada' && web.line.text === 'was given “Export”' && api.line.who === 'Lead:', say([web.line, api.line]))
  const [gone] = see(scene.now(), { nameOf: () => undefined, titleOf: () => undefined })
  ok('one-floor.facts.5 an agent or a task that is gone is said to be gone, never guessed', gone.agents[0].name === F.UNKNOWN_AGENT && gone.agents[0].work === `building ${F.UNKNOWN_TASK}`, say(gone.agents[0]))

  const before = structuredClone(scene.now())
  scene.move({ kind: 'lend', roomId: 'web', agentId: scene.agents.b, to: 'api' }, 'Search is short of hands')
  const [lender, , borrower] = see(scene.now())
  ok('one-floor.facts.6 a lent agent is said to be away in one room and on loan in the other', lender.agents[1].lentTo === 'Search API' && lender.agents[1].work === undefined && borrower.agents[2].from === 'Web app' && borrower.agents[2].name === 'Bram', say([lender.agents[1], borrower.agents[2]]))
  ok('one-floor.facts.7 it is counted once, where it is', F.roomSentence(lender).startsWith('Web app: 2 agents') && F.roomSentence(borrower).startsWith('Search API: 3 agents'), say([F.roomSentence(lender), F.roomSentence(borrower)]))
  const over = F.crossings(before, scene.now())
  ok('one-floor.facts.8 lending is seen as one agent crossing, and the first look at the rooms is not a move', over.length === 1 && over[0].fromRoom === 'web' && over[0].toRoom === 'api' && F.crossings(null, before).length === 0 && F.crossings(before, before).length === 0, say(over))
  const [, asks] = see(before, { stateOf: (p) => (p === 'a6' ? { word: 'needs you', tone: 'needs-you' } : states[p]) })
  const quiet = see(before, { stateOf: (p) => (p === 'a8' ? { word: 'needs you', tone: 'needs-you' } : undefined) })[2]
  ok('one-floor.facts.10 an agent whose own panel needs you counts, beside what the room recorded, and is the line when nothing else waits', asks.needs === 2 && asks.asking[0].name === 'Finn' && quiet.needs === 1 && quiet.line.who === 'Hugo' && quiet.line.text === 'needs you' && /1 thing waits for you/.test(F.roomSentence(quiet)), say([asks.needs, asks.asking, quiet.line]))
  const both = see(before, { stateOf: () => ({ word: 'needs you', tone: 'needs-you' }), factsOf: (r) => ({ requests: [], questions: r.id === 'api' ? [{ id: 'q1', agentId: 'p:a8' }] : [] }) })[2]
  ok('one-floor.facts.11 and one that asked through the room is one thing, not two', both.needs === both.agents.length && both.waiting.length === 1, say({ needs: both.needs, waiting: both.waiting }))
  const edit = { factsOf: (r) => ({ requests: r.id === 'web' ? [{ id: 'r1', agentId: 'p:a1', tool: 'Edit', input: { file_path: 'a.ts' } }] : [], questions: [] }), stateOf: () => ({ word: 'needs you', tone: 'needs-you' }) }
  const free = before.map((r) => ({ ...r, rule: 'go' }))
  const [auto] = free.map((r) => F.floorRoom(r, source(free, edit))), [mine] = free.map((r) => F.floorRoom(r, source(free, { ...edit, handsOn: () => true })))
  ok('one-floor.facts.14 a request the room answers by itself is not counted as yours, unless you have taken that agent over', auto.waiting.length === 0 && !auto.asking.some((a) => a.name === 'Ada') && auto.asking.length === 2 && mine.asking.some((a) => a.name === 'Ada'), say([auto.waiting, auto.asking.map((a) => a.name), mine.asking.map((a) => a.name)]))
  const busy = see(before, { stateOf: () => ({ word: 'working', tone: 'working' }) })[0].agents[0]
  ok('one-floor.facts.12 beside a face, only an agent at work is "building X"; an idle one says it is idle and has it', F.says(ada) === 'asleep, has “Export”' && F.says(ada, 'short') === 'asleep' && F.says(busy) === 'building “Export”' && F.says(busy, 'short') === 'building', say([F.says(ada), F.says(busy)]))
  const need = { word: 'needs you', tone: 'needs-you' }, work = { word: 'working', tone: 'working' }
  const out = F.outsideRooms(before, [{ panelId: 'a6', name: 'Finn' }, { panelId: 'z1', name: 'Iris' }, { panelId: 'z2', name: 'Kit' }], (p) => (p === 'z2' ? work : need))
  const calm = see(before, { stateOf: () => undefined }).map((r) => ({ ...r, waiting: [], needs: 0 }))
  const told = H.headline(calm, 9, out)
  ok('one-floor.facts.13 an agent in no room that needs you is counted once and named, with where it is', out.needs.length === 1 && out.needs[0] === 'Iris' && told.about === '1 thing needs you.' && told.sub.endsWith('. Iris needs you on the canvas, outside any room') && H.headline(calm, 9).about === 'Nothing needs you.', say([out, told]))
  const strange = structuredClone(scene.now())[0]
  strange.reviewed = false
  const alone = H.headline([{ ...calm[0], unread: true }, { ...calm[1], unread: true }], 9), both2 = H.headline([{ ...calm[0], unread: true }, { ...calm[1], needs: 1 }], 9)
  ok('one-floor.facts.15 a floor whose rooms nobody has looked over does not say that nothing needs you', alone.about === '2 rooms wait to be looked over.' && both2.about === '1 thing needs you.' && both2.sub.endsWith('. 1 room waits to be looked over'), say([alone, both2]))
  const N = load('src/renderer/one/floor/agent-name.ts')
  const at = (id, over) => ({ rect: { id, x: 0, y: 0, w: 1, h: 1 }, z: 0, kind: 'chat', chat: { cwd: '/w/shop' }, ...over })
  const from = { teammates: [{ id: 'm1', name: 'Ada' }], panels: [at('c1', {}), at('c2', { chat: { cwd: '/w/shop', backend: 'codex-app' } }), at('c3', { chat: { cwd: '/w/shop/', backend: 'codex' } }), at('c4', { title: 'The migration' }), at('c5', { chat: { cwd: '/w/shop', teammateId: 'm1' } }), at('c6', { chat: { cwd: '/x/c6', sandbox: true } }), at('t1', { kind: 'terminal', spec: { cwd: '/w/shop', agent: 'claude-code' } }), at('t2', { kind: 'terminal', spec: { cwd: '~' } })] }
  const called = from.panels.map((p) => N.panelAgentName(from, p.rect.id))
  ok('one-floor.names.1 an agent with no name is its program and its folder, and no two are the same', say(called) === say(['Claude in shop', 'Codex in shop', 'Codex in shop 2', 'The migration', 'Ada', 'Claude', 'Claude in shop 2', 'Terminal in home']) && N.agentName(from, 't:m1') === 'Ada' && N.agentName(from, 'p:c2') === 'Codex in shop' && N.panelAgentName(from, 'gone') === undefined, say(called))
  ok('one-floor.names.2 closing the first of two does not rename the second', N.panelAgentName({ ...from, panels: from.panels.filter((p) => p.rect.id !== 'c2') }, 'c3') === 'Codex in shop 2')
  ok('one-floor.facts.9 a room that came from outside says that nobody has looked it over', /nobody has looked it over yet/.test(F.roomSentence(F.floorRoom(strange, source([strange])))))
}

/* ── Where the levels are ── */
{
  const near = (a, b, e = 1e-6) => Math.abs(a - b) < e
  const stage = { width: 1440, height: 900 }, clear = { top: 186, bottom: 132 }
  let worst = 0
  for (const count of [1, 2, 3, 5, 6, 9, 20]) {
    for (const card of L.planFloor(count, stage, clear).cards) {
      const room = L.boxOver(card, stage), tile = L.boxOver({ x: 812.3, y: 301.7, w: 271, h: 170 }, stage, room)
      for (const box of [room, tile]) worst = Math.max(worst, L.drawnAt(box, L.homeOf(box)) === null ? 0 : 1)
    }
  }
  ok('one-floor.levels.1 over any card and any tile in it, the camera\'s home and the level\'s place cancel out exactly: it is drawn at its true size', worst === 0)
  const room = L.boxOver({ x: 453, y: 186, w: 381, h: 265 }, stage), tile = L.boxOver({ x: 800, y: 300, w: 300, h: 180 }, stage, room), chain = [L.WORLD, room, tile]
  let blank = 1, alone = 0
  for (let d = 0; d <= 2.0001; d += 0.005) { const s = [0, 1, 2].map((i) => L.shownAt(i, d)); blank = Math.min(blank, Math.max(...s)); if (Number.isInteger(+d.toFixed(3))) alone = Math.max(alone, ...s.filter((_, i) => i !== Math.round(d))) }
  ok('one-floor.levels.2 at every depth some level is solid, and at a level only that one shows', blank > 0.99 && alone === 0, say({ blank, alone }))
  ok('one-floor.levels.3 depth is 0, 1 and 2 at the three homes and grows evenly between', chain.every((b, i) => near(L.depthOf(1 / b.s, chain), i, 1e-9)) && near(L.depthOf(Math.sqrt(1 / room.s), chain), 0.5))
  const from = { x: 0, y: 0, scale: 1 }, to = L.homeOf(room), p = L.pivotOf(from, to)
  const at = (v) => ({ x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale })
  ok('one-floor.levels.4 a flight turns about the one point that does not move, so what you opened grows straight out of where it is', near(at(from).x, at(to).x, 1e-3) && near(at(from).y, at(to).y, 1e-3) && p.x > 453 && p.x < 453 + 381 && L.pivotOf(from, { x: 300, y: 0, scale: 1 }) === undefined, say(p))
  const rest = (began, scale, was) => L.restingLevel(was, began, { x: 0, y: 0, scale }, chain)
  const s1 = 1 / room.s, s2 = 1 / tile.s
  ok('one-floor.levels.5 a clear push goes on to the next level, a nudge goes back, and one push can go two', rest(1, 1.3, 0) === 1 && rest(1, 1.05, 0) === 0 && rest(s1, s1 / 1.3, 1) === 0 && rest(s1, s1 / 1.05, 1) === 1 && rest(1, s2, 0) === 2 && rest(s2, s2 * 1.2, 2) === 2 && rest(1, 0.8, 0) === 0)
  for (const count of [1, 4, 7, 12, 30]) {
    const f = L.planFloor(count, stage, clear), c = f.cards
    const apart = c.every((a, i) => c.every((b, j) => i === j || a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6))
    const inside = c.every((a) => a.x >= 0 && a.x + a.w <= stage.width && a.y >= clear.top && a.y + a.h <= f.height - clear.bottom + 1e-6)
    ok(`one-floor.plan.${count} ${count} rooms: no card over another, all clear of the headline and the prompt bar`, c.length === count && apart && inside, say(c.slice(0, 3)))
  }
  const tallF = L.planFloor(20, stage, clear), mid = tallF.cards[tallF.columns * 2]
  const to2 = (y) => L.floorTo(mid, { x: 0, y, scale: 1 }, tallF, stage, clear).y
  ok('one-floor.plan.scroll a card already in the clear is not moved, and one that is not is moved just enough', to2(-240) === -240 && near(to2(0), stage.height - clear.bottom - mid.y - mid.h) && near(to2(-900), clear.top - mid.y), say([mid, to2(-240), to2(0), to2(-900)]))
  const walk = (keys, i = 0) => keys.reduce((n, k) => L.stepFrom(n, k, 8, 3), i)
  ok('one-floor.keys.1 the arrows walk the cards as they lie, stop at the edges, and down from above a short row lands on its last card', walk(['ArrowRight', 'ArrowDown']) === 4 && walk(['ArrowLeft']) === 0 && walk(['ArrowUp']) === 0 && walk(['ArrowDown'], 5) === 7 && walk(['ArrowDown'], 7) === 7 && walk(['End']) === 7 && walk(['Home'], 5) === 0)
}

/* ── What a hand means ── */
{
  const w = (more, over = {}) => G.wheelMeans({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, ...more }, { scrolls: false, tall: false, ...over })
  ok('one-floor.hand.1 a pinch zooms even over something that scrolls, and a wheel there scrolls', w({ deltaY: -5, ctrlKey: true }, { scrolls: true }).factor > 1 && w({ deltaY: -5 }, { scrolls: true }).do === 'leave' && w({ deltaY: -5 }).factor > 1 && w({ deltaY: 5 }).factor < 1)
  ok('one-floor.hand.2 a mouse that counts in lines is not sixteen times slower', w({ deltaY: -3, deltaMode: 1 }).factor === w({ deltaY: -48 }).factor)
  ok('one-floor.hand.3 sideways slides, and a floor taller than the window scrolls instead of zooming', w({ deltaX: 40, deltaY: 3 }).do === 'pan' && w({ deltaY: 40 }, { tall: true }).dy === -40)
  const run = (...events) => { const drop = G.wheelRun(170); return events.map(([at, scrolls, place]) => drop(at, scrolls, place) ? 'x' : '-').join('') }
  ok('one-floor.hands.run a scroll that goes on in another place is dropped until a pause, and a zoom that goes on there is not',
    run([0, true, 'floor'], [16, true, 'floor'], [32, false, 'room'], [150, false, 'room'], [300, false, 'room'], [480, false, 'room']) === '--xxx-'
    && run([0, false, 'floor'], [16, false, 'room'], [32, true, 'room'], [48, false, 'room']) === '----')
  ok('one-floor.hands.run.2 in the place where the scroll began a swipe or a zoom straight after it is done, and goes on into the next place', run([0, true, 'room'], [16, false, 'room'], [32, false, 'room'], [48, false, 'next']) === '----')
  const lean = (...events) => { const held = G.wheelLeans(170); return events.map(([at, what, onList = false]) => { const more = held(at, what === 'list' ? { do: 'leave' } : what === 'zoom' ? { do: 'zoom', factor: 1 } : { do: 'pan', dx: -10, dy: 0 }, onList); return more === null ? 'x' : more === 0 ? '-' : String(more) }).join(' ') }
  ok('one-floor.hands.lean in the middle of a scroll one or two events that lean are part of it, three in a row are a swipe as long as it was made, and after a pause the first is',
    lean([0, 'list'], [16, 'side'], [32, 'list'], [48, 'side'], [64, 'side'], [80, 'list']) === '- x - x x -' && lean([0, 'list'], [16, 'side'], [32, 'side'], [48, 'side'], [64, 'side']) === '- x x -20 -' && lean([0, 'list'], [400, 'side']) === '- -' && lean([0, 'side'], [16, 'side']) === '- -')
  ok('one-floor.hands.lean.2 nor is a zoom meant in the middle of a scroll while the pointer is over the list, and over the ground it is',
    lean([0, 'list'], [16, 'zoom', true], [32, 'zoom', true], [48, 'zoom', true], [64, 'zoom', true]) === '- x x x x' && lean([0, 'list'], [16, 'zoom'], [32, 'side']) === '- - -' && lean([0, 'zoom', true]) === '-')
  const k = (key, more = {}, typing = false) => G.keyMeans({ key, metaKey: false, ctrlKey: false, altKey: false, ...more }, typing)
  ok('one-floor.hand.4 in a field + is text and ⌘+ is the camera; Escape always goes out', k('+') === 'in' && k('+', {}, true) === null && k('=', { metaKey: true }, true) === 'in' && k('Escape', {}, true) === 'out' && k('0') === null && k('0', { metaKey: true }) === 'floor' && k('+', { altKey: true }) === null)
}

/* ── How it is put together ── */
{
  const css = ['floor/floor.css', 'camera/camera.css', 'one.css'].map((f) => readFileSync(join(ROOT, 'src/renderer/one', f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
  const loose = [...css.matchAll(/(?:^|\})\s*([^{}@]+)\{/g)].map((m) => m[1].trim()).filter((s) => s !== '' && !s.split(/,(?![^(]*\))/).every((one) => one.trim().startsWith('[data-eight]')))
  ok('one-floor.css.1 every rule is under [data-eight], and no color is written by hand', loose.length === 0 && !/#[0-9a-f]{3,8}\b|\brgba?\(/i.test(css), say(loose))
}
console.log(failed === 0 ? 'one-floor: all checks passed' : `one-floor: ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
