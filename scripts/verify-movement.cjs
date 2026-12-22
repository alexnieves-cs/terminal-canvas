/* Run with: node scripts/verify-movement.cjs
   M920–M922. The watch movement on the back of the window. Three things here
   fail with nothing red on screen: a plate whose gears overlap, a part that
   states a fact nobody recorded, and a style left on the live window after it
   has turned back. Plain node: the rules, the solved plates and the turn's
   matrix are pure, and the rest is read from the source. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { readFileSync, readdirSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const load = (entry, name) => {
  const outfile = join(ROOT, 'out/verify', name)
  buildSync({ entryPoints: [join(ROOT, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias: { '@shared': join(ROOT, 'src/shared') } })
  return require(outfile)
}
const L = load('src/shared/movement/layout.ts', 'movement-layout.cjs')
const { LAYOUTS } = load('src/shared/movement/layouts.ts', 'movement-layouts.cjs')
const S = load('src/shared/movement/state.ts', 'movement-state.cjs')
const T = load('src/renderer/movement/turn.ts', 'movement-turn.cjs')
const src = (f) => readFileSync(join(ROOT, 'src/renderer', f), 'utf8')
const say = (x) => JSON.stringify(x)
const agent = (o = {}) => ({ id: 'a', name: 'A', tool: 'Claude', tone: 'working', word: 'working', recent: 0, ...o })

// ── the plates ──────────────────────────────────────────────────────────────
{
  const bad = LAYOUTS.flatMap((l) => L.clashes(l).map((c) => `${l.n}: ${typeof c === 'string' ? c : say(c)}`))
  ok('movement.layout.1 no solved plate has two parts through each other, a gear off the plate, or a train that does not mesh', bad.length === 0, bad.slice(0, 5).join('; '))
  const short = Array.from({ length: L.MAX_SEATS }, (_, i) => i + 1).filter((n) => { const l = L.layoutFor(n); return l.n < n || l.seats.length < n })
  ok('movement.layout.2 every crew from 1 to 24 has a plate with a seat each, and a bigger one gets the biggest plate', L.MAX_SEATS === 24 && short.length === 0 && L.layoutFor(40).n === 24, say(short))
  const ids = Array.from({ length: 6 }, (_, i) => `c${i + 1}`)
  const plate = L.layoutFor(8)
  const once = L.seatAgents('w', ids, plate)
  const grown = L.seatAgents('w', [...ids, 'c7'], plate)
  ok('movement.seat.1 the same crew always sits the same way, one agent to a seat, and a newcomer moves nobody', say([...once]) === say([...L.seatAgents('w', ids, plate)]) && new Set(grown.values()).size === 7 && ids.every((id) => once.get(id) === grown.get(id)), say([[...once], [...grown]]))
  ok('movement.seat.2 another workspace is another watch', say([...once.values()]) !== say([...L.seatAgents('v', ids, plate).values()]))
}

// ── a part with no recorded source is left out ──────────────────────────────
{
  const bare = S.driveOf(agent())
  ok('movement.part.1 with no plan, context, check or accepted task on record, no wheel is gilded, there is no mainspring and no lamp, and nothing meets the great wheel', bare.gilded === null && bare.barrel === null && bare.lamps.length === 0 && !bare.engaged && !bare.stopped, say(bare))
  const steps = [[0, 6], [1, 6], [3, 6], [5, 6], [6, 6]].map(([done, total]) => S.driveOf(agent({ steps: { done, total } })).gilded)
  ok('movement.part.2 all three wheels are gilded only when EVERY step is done, and the first as soon as one is', say(steps) === '[0,1,2,2,3]', say(steps))
  ok('movement.part.3 the balance swings only for an agent at work, quicker with more on record, and never past four beats', S.driveOf(agent({ recent: 5 })).rate > S.driveOf(agent()).rate && S.driveOf(agent({ recent: 900 })).rate === S.QUICK_BEAT && ['idle', 'needs-you', 'exited', 'none', 'asleep', 'done'].every((tone) => !S.driveOf(agent({ tone })).running))
  const lamps = S.driveOf(agent({ checks: [...Array(7).fill({ label: 'x', state: 'passed' }), { label: 'y', state: 'failed' }] })).lamps
  ok('movement.part.4 a failed check is never the lamp that did not fit', lamps.length === S.MAX_LAMPS && lamps[0] === 'failed', say(lamps))
  const merged = { accepted: { into: 'main', at: 1 } }
  ok('movement.part.5 a pinion rests on the great wheel only after its task was accepted, and lifts when the agent works or asks again', S.driveOf(agent({ tone: 'idle', ...merged })).engaged && !S.driveOf(agent(merged)).engaged && !S.driveOf(agent({ tone: 'needs-you', ...merged })).engaged)
  const crew = [agent({ id: 'a', tone: 'idle' }), agent({ id: 'b', tone: 'needs-you' }), agent({ id: 'c' }), agent({ id: 'd', tone: 'idle' })]
  const held = S.holdsOf(crew, [{ id: 'a', on: 'b' }, { id: 'c', on: 'b' }, { id: 'd', on: 'c' }, { id: 'a', on: 'a' }])
  ok('movement.hold.1 the blue lever is one agent stopped behind another that is asking: not a working one, nor one waiting on work that is going on', say([...held]) === '[["a","b"]]', say([...held]))
  ok('movement.wheel.1 the great wheel counts tasks in the main branch, as of the moment shown', S.acceptedTasks([{ id: '1', merged: { at: 5 } }, { id: '2', merged: { at: 9 } }, { id: '3' }]) === 2 && S.acceptedTasks([{ id: '1', merged: { at: 5 } }, { id: '2', merged: { at: 9 } }], 6) === 1)
  const then = S.pastAgent(agent({ steps: { done: 1, total: 2 }, contextLeft: 0.4, checks: [{ label: 'x', state: 'passed' }], heldBy: 'b', accepted: { into: 'main', at: 50 } }), { tone: 'idle', word: 'idle', recent: 0 }, 20)
  ok('movement.past.1 wound back, an agent shows nothing that keeps no history, and no acceptance from later', !['steps', 'contextLeft', 'checks', 'heldBy', 'accepted'].some((k) => k in then), say(then))
  const twin = (id, name, tool) => ({ id, name, tool })
  const cut = S.plateTexts([twin('a', 'Claude \u2014 search', 'claude'), twin('b', 'Codex \u2014 search', 'codex'), twin('c', 'Codex \u2014 Search', 'codex'), twin('d', 'Claude \u2014 infra', 'claude')])
  ok('movement.name.2 two plates never read the same: a shared name carries its tool, a shared tool a number, and a name of its own stays alone',
    cut.get('a').under === 'Claude' && cut.get('b').under === 'Codex 1' && cut.get('c').under === 'Codex 2' && cut.get('d').under === undefined, say([...cut]))
  ok('movement.name.1 the plate drops the tool from a name only when it IS the tool', S.plateName('Claude \u2014 recipe export', 'Claude Code') === 'recipe export' && S.plateName('Fix: login', 'Claude') === 'Fix: login' && S.plateName('Claude', 'Claude') === 'Claude')
  const line = S.movementLine(agent({ tone: 'idle', word: 'idle', heldBy: 'b', steps: { done: 1, total: 2 }, contextLeft: 0.42, checks: [{ label: 'x', state: 'failed' }], accepted: { into: 'main', at: 1 } }), () => 'Bo')
  ok('movement.list.1 the plain list says every fact the parts show', ['idle', 'waiting on Bo', '1 of 2 steps', '42% of its context', '1 check failed', 'accepted into main'].every((w) => line.includes(w)), line)
  const order = S.readingOrder([agent({ id: 'w' }), agent({ id: 'i', tone: 'idle' }), agent({ id: 'n', tone: 'needs-you' }), agent({ id: 'x', tone: 'exited' })]).map((a) => a.id).join('')
  ok('movement.list.2 whoever needs a person is read first', order === 'nxwi', order)
}

// ── the turn ────────────────────────────────────────────────────────────────
{
  const { PerspectiveCamera, Matrix4 } = require('three')
  const pose = (vw, vh, yaw, back = 0) => {
    const { w, h } = T.caseSize(vw, vh)
    const cam = new PerspectiveCamera(T.FOV, vw / vh, 1, 200)
    cam.position.z = T.flushDistance(h) + back
    cam.updateMatrixWorld()
    const m = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(new Matrix4().makeRotationY(yaw))
    return T.faceTransform(m.elements, vw, vh, w, h)
  }
  const off = [[1440, 900], [900, 1200], [2560, 1080]].map(([w, h]) => { const { m } = pose(w, h, 0); const at = (x, y) => { const q = m[3] * x + m[7] * y + 1; return [(m[0] * x + m[4] * y + m[12]) / q, (m[1] * x + m[5] * y + m[13]) / q] }; const [a, b] = [at(0, 0), at(w, h)]; return Math.max(Math.abs(a[0]), Math.abs(a[1]), Math.abs(b[0] - w), Math.abs(b[1] - h)) })
  ok('movement.turn.1 a turn starts and ends with the live window on its own pixels, whatever its shape', off.every((d) => d < 0.01), say(off))
  ok('movement.turn.2 the live window is drawn while it faces you and never mirrored once it does not', pose(1440, 900, 0.8, 6).facing && !pose(1440, 900, Math.PI - 0.8, 6).facing && !pose(1440, 900, Math.PI, 6).facing)
  ok('movement.turn.3 let go of part way, it falls to one side or the other and never stands on edge', [0, 0.4, 1.4, 1.8, 3, 4.6, -1.7].every((y) => Math.abs(T.restOf(y) / Math.PI % 1) < 1e-9) && T.isBack(T.restOf(1.8)) && !T.isBack(T.restOf(1.4)) && T.isBack(T.restOf(1.4, 9)))
}

// ── the front stays alive ───────────────────────────────────────────────────
{
  const stage = src('movement/MovementStage.tsx')
  const view = src('movement/MovementView.tsx')
  const scene = src('movement/movement-scene.ts')
  const cleared = [...stage.matchAll(/for \(const name of \[([^\]]+)\]/g)].flatMap((m) => m[1].match(/[a-z-]+/g))
  const kebab = (n) => n.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
  const wrote = [...new Set([...view.matchAll(/\bst\.(\w+) =/g), ...stage.matchAll(/shell\.style\.(\w+) =/g)].map((m) => kebab(m[1])))]
  ok('movement.face.1 every style the turn writes on the live window is in the one list that takes them off', wrote.length >= 6 && wrote.every((n) => cleared.includes(n)), say({ wrote, cleared }))
  ok('movement.size.1 none of them is a size: a window that changed size would send every agent a resize', !wrote.some((n) => /width|height|inset|display|zoom|padding|margin|font|contain/.test(n)) && !/display: ?'?none/.test((stage + view).replace(/\/\*[\s\S]*?\*\//g, '')), say(wrote))
  const update = scene.slice(scene.indexOf('private update('), scene.indexOf('private readonly frame'))
  ok('movement.face.2 coming to rest is told AFTER the last face is written, or that face stays on the window', update.lastIndexOf('this.on.onRest(') > update.lastIndexOf('this.on.onFace(') && update.split('this.on.onRest(').length === 2)
  ok('movement.inert.1 the front is inert only while the back is on, and blurred by hand first', /shell\.inert = true/.test(stage) && /return \(\) => \{\s+shell\.inert = false/.test(stage) && stage.indexOf('.blur()') < stage.indexOf('shell.inert = true'))
}

// ── three.js stays out of the first chunk ───────────────────────────────────
{
  const files = readdirSync(join(ROOT, 'src/renderer/movement'))
  const three = files.filter((f) => /from 'three/.test(src(`movement/${f}`))).sort()
  ok('movement.door.1 only the scene and its parts import three.js', three.join() === 'movement-scene.ts,parts.ts', three.join())
  const users = (what) => files.filter((f) => new RegExp(`^import (?!type).*from '\\./${what}'`, 'm').test(src(`movement/${f}`))).join()
  const stage = src('movement/MovementStage.tsx')
  ok('movement.door.2 the scene is reached through one lazy() in the stage, and nothing else pulls it in', users('movement-scene') === 'MovementView.tsx' && users('MovementView') === '' && /\/\* @__PURE__ \*\/ lazy\(\(\) => import\('\.\/MovementView'\)/.test(stage), say([users('movement-scene'), users('MovementView')]))
  ok('movement.door.3 the flat back needs no three.js, so a computer with no WebGL still gets the whole crew', !/three|movement-scene|MovementView'/.test([...src('movement/MovementBack.tsx').matchAll(/^import .*$/gm)].join('\n')) && /setFlat\(!webglAvailable\(\)\)/.test(stage))
  ok('movement.sound.1 sound is off until it is asked for', /const \[sound, setSound\] = useState\(false\)/.test(src('movement/MovementView.tsx')) && !/localStorage/.test(src('movement/sound.ts') + src('movement/MovementView.tsx')))
  ok('movement.verb.1 the back answers and accepts through Decisions\' own components and adds no bridge call of its own', /import \{ Asks, TaskDecision, type AskDoors \} from '@renderer\/decisions\/DecisionDetail'/.test(src('movement/MovementBack.tsx')) && !files.some((f) => /window\.canvas\./.test(src(`movement/${f}`))))
}

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
