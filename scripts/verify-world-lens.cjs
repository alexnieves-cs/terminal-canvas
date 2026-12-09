/* The World's lenses and moments (M706–M713): the pure rules under the room's
   Web, City, River and Hall, the morph clock both the CPU and the GPU keep, the
   idle rule, the moments the Studio draws, and the doors of the files that draw
   them. Run with: npm run verify:world-lens

   Plain node. Everything here is a pure module bundled with esbuild, and the
   scene files are read as text: what this cannot see is a frame — the look of
   each lens is judged by the screenshots in docs/build-log/m706-m713-world-lenses.md
   and by the hand-run verify:visual. */
'use strict'
const { buildSync } = require('esbuild')
const { mkdirSync, readFileSync, readdirSync } = require('node:fs')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const root = join(__dirname, '..')
mkdirSync(join(root, 'out/verify'), { recursive: true })
buildSync({
  stdin: {
    contents: [
      'module.exports = {',
      "  lens: require('./src/renderer/world/world-lens.ts'),",
      "  layout: require('./src/renderer/world/world-lens-layout.ts'),",
      "  idle: require('./src/renderer/world/world-idle.ts'),",
      "  moments: require('./src/renderer/world/world-moments.ts'),",
      "  director: require('./src/renderer/world/world-director.ts'),",
      "  sets: require('./src/renderer/world/world-sets.ts'),",
      "  sound: require('./src/renderer/world/world-sound.ts'),",
      "  shaders: require('./src/renderer/world/world-shaders.ts'),",
      "  palette: require('./src/shared/state-palette.ts'),",
      "  keys: require('./src/shared/shortcuts.ts'),",
      "  shape: require('./src/shared/repo-shape.ts'),",
      "  inspect: require('./src/renderer/world/world-lens-inspect.ts')",
      '}'
    ].join('\n'),
    resolveDir: root, loader: 'js'
  },
  outfile: join(root, 'out/verify/world-lens.cjs'),
  bundle: true, platform: 'node', format: 'cjs', logLevel: 'error', external: ['react', 'electron'],
  alias: { '@shared': join(root, 'src/shared'), '@renderer': join(root, 'src/renderer') }
})
const { lens: L, layout: Y, idle: I, moments: M, director: D, sets: S, sound: SO, shaders: SH, palette: P, keys: K, shape: RS, inspect: IN } = require('../out/verify/world-lens.cjs')
const src = (p) => readFileSync(join(root, p), 'utf8')
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

// ── the lenses and the morph clock ──────────────────────────────────────────
{
  const ids = L.LENSES.map((l) => l.id)
  ok('wl.lens.1 five lenses, Studio first, each with a word and a question; L cycles forward through all five and Shift+L back',
    ids.join() === 'studio,web,city,river,hall' && L.LENSES.every((l) => l.label && l.question.endsWith('?')) &&
      ids.every((id, i) => L.stepLens(id, 1) === ids[(i + 1) % 5] && L.stepLens(ids[(i + 1) % 5], -1) === id) &&
      L.isLens('city') && !L.isLens('town') && !L.isLens(3))

  const a = L.morphProgress(0, 0, false), b = L.morphProgress(L.MORPH_MS, L.MORPH_STAGGER_MS, false), c = L.morphProgress(L.MORPH_MS, 9999, false)
  ok('wl.morph.1 a token waits its delay and lands by MORPH_MS whatever the delay (the widest delay is clamped to the stagger); reduced motion is a jump',
    a === 0 && b === 1 && c === 1 && L.morphProgress(100, 0, true) === 1 && L.morphProgress(L.MORPH_STAGGER_MS, L.MORPH_STAGGER_MS, false) === 0,
    JSON.stringify({ a, b, c }))

  const d = L.staggerDelays([{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 10, z: 0 }], { x: 0, z: 0 })
  ok('wl.morph.2 the ripple runs out from the pivot: the nearest token starts at once, the farthest at the stagger; reduced motion has no ripple',
    d[0] === 0 && d[2] === L.MORPH_STAGGER_MS && d[1] === L.MORPH_STAGGER_MS / 2 &&
      L.staggerDelays([{ x: 5, z: 5 }], { x: 0, z: 0 }, true).every((v) => v === 0) && L.staggerDelays([{ x: 0, z: 0 }], { x: 0, z: 0 })[0] === 0)

  const v = SH.MORPH_VERTEX
  const lenses = code('src/renderer/world/WorldLenses.tsx')
  ok('wl.morph.glsl.1 the GPU morph is the CPU morph: the same ease-in-out cubic, the delay clamped to uStagger, and the scene feeds uFly = MORPH_MS − MORPH_STAGGER_MS (labels follow the CPU twin, so a drift between them puts a name beside the wrong token)',
    /x < 0\.5 \? 4\.0 \* x \* x \* x : 1\.0 - pow\(-2\.0 \* x \+ 2\.0, 3\.0\) \/ 2\.0/.test(v) && /\(uElapsed - min\(aDelay, uStagger\)\) \/ uFly/.test(v) &&
      /uFly: \{ value: MORPH_MS - MORPH_STAGGER_MS \}/.test(lenses) && /u\['uFly'\]!\.value = reduced \? 1 : MORPH_MS - MORPH_STAGGER_MS/.test(lenses) &&
      L.easeInOutCubic(0.25) === 4 * 0.25 ** 3 && Math.abs(L.easeInOutCubic(0.75) - (1 - (0.5 ** 3) / 2)) < 1e-12)

  L.resetLens()
  const seen = []
  const off = L.subscribeLens(() => seen.push(L.getLens()))
  L.setLens('web', 100); L.setLens('web', 200); L.setLens('city', 300)
  const sw = L.lensSwitch()
  L.resetLens()
  off()
  ok('wl.store.1 setLens notifies once per real change and records the lens it left and when; resetLens returns to the Studio with no morph clock',
    seen.join() === 'web,city,studio' && sw.from === 'web' && sw.to === 'city' && sw.at === 300 && L.getLens() === 'studio' && L.lensSwitch().at === -Infinity)

  const poses = ['web', 'city', 'river', 'hall'].map((id) => L.lensPose(id, 10))
  ok('wl.pose.1 every lens frames itself by its own span, and the River and Hall name the side they are seen from (upstream from now; from the newest crystal)',
    poses.every((p) => p.distance > 10 && p.pitch > 0 && p.pitch < Math.PI / 2) && L.lensPose('river', 10).azimuth === 0 && L.lensPose('hall', 10).azimuth === 0 &&
      L.lensPose('web', 10).azimuth === null && L.lensPose('city', 20).distance > L.lensPose('city', 10).distance)
}

// ── the token facts and the four layouts ────────────────────────────────────
const call = (agentId, at, tool, path, status = 'started') => ({ at, event: { agentId, seq: at, ts: at, type: 'tool_call', payload: { tool, summary: path ?? tool, status, path } } })
const NOW = 10 * 60 * 60_000
const agents = [{ id: 'a', name: 'Ada', status: 'working', taskId: 't1' }, { id: 'b', name: 'Bo', status: 'waiting_approval', taskId: 't1' }, { id: 'c', name: 'Cy', status: 'idle', taskId: null }]
const journal = [
  call('a', NOW - 50 * 60_000, 'Read', 'src/app/main.ts'),
  call('a', NOW - 40 * 60_000, 'Edit', 'src/app/main.ts'),
  call('b', NOW - 30 * 60_000, 'Edit', 'src/app/main.ts'),
  call('b', NOW - 20 * 60_000, 'Edit', 'docs/guide.md'),
  call('c', NOW - 5 * 60_000, 'Grep', 'scripts/x.cjs'),
  call('z', NOW - 5 * 60_000, 'Edit', 'ghost.ts'),
  { at: NOW - 15 * 60_000, event: { agentId: 'b', seq: 1, ts: 1, type: 'status', payload: 'waiting_approval' } },
  { at: NOW - 10 * 60_000, event: { agentId: 'b', seq: 2, ts: 2, type: 'status', payload: 'working' } },
  { at: NOW - 2 * 60_000, event: { agentId: 'b', seq: 3, ts: 3, type: 'status', payload: 'waiting_approval' } }
]
const tasks = [{ id: 't1', title: 'Ship it', state: 'done', members: ['a', 'b'] }, { id: 't2', title: 'Later', state: 'todo', members: ['c'] }]
const facts = Y.lensFacts({ agents, journal, tasks, handoffs: [{ from: 'a', to: 'b', firedAt: NOW - 1000 }], now: NOW })
{
  const main = facts.files.find((f) => f.path === 'src/app/main.ts')
  ok('wl.facts.1 files come from the journal\'s tool calls with a path, by agents in the room only; two writers make a conflict; a file\'s district is its top folder',
    facts.files.length === 3 && !facts.files.some((f) => f.path === 'ghost.ts') && main.conflict && main.district === 'src' && main.name === 'main.ts' &&
      !facts.files.find((f) => f.path === 'scripts/x.cjs').conflict && facts.files.find((f) => f.path === 'docs/guide.md').touches.length === 1,
    JSON.stringify(facts.files.map((f) => [f.path, f.conflict])))
  ok('wl.facts.2 a wait is a gate from waiting_approval to the next status, and one still open has no end; only the board\'s finished tasks are crystals, sized by their members\' writes',
    facts.gates.length === 2 && facts.gates.some((g) => g.to === null && g.from === NOW - 2 * 60_000) && facts.gates.some((g) => g.from === NOW - 15 * 60_000 && g.to === NOW - 10 * 60_000) &&
      facts.done.length === 1 && facts.done[0].id === 't1' && facts.done[0].files === 2 && facts.done[0].edits === 3,
    JSON.stringify({ gates: facts.gates, done: facts.done }))
  const many = []
  for (let i = 0; i < Y.FILE_TOKENS_MAX + 40; i++) many.push(call('a', NOW - i * 1000, 'Read', `f/${String(i).padStart(4, '0')}.ts`))
  many.push(call('a', NOW - 9e6, 'Edit', 'zz/clash.ts'), call('b', NOW - 9e6, 'Edit', 'zz/clash.ts'))
  const capped = Y.lensFacts({ agents, journal: many, tasks: [], handoffs: [], now: NOW })
  ok('wl.facts.3 the file tokens are capped at FILE_TOKENS_MAX, a conflict always kept, and come back in path order (a token\'s slot is its identity across lenses)',
    capped.files.length === Y.FILE_TOKENS_MAX && capped.files.some((f) => f.path === 'zz/clash.ts') &&
      capped.files.every((f, i, a) => i === 0 || a[i - 1].path.localeCompare(f.path) < 0))
}
{
  const w1 = Y.webLayout(facts), w2 = Y.webLayout(facts)
  const edges = Y.webEdges(facts)
  const fin = (p) => [p.x, p.y, p.z].every(Number.isFinite)
  const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
  ok('wl.web.1 the Web is seeded: the same facts give the same picture, every place finite and above the floor, one place per token',
    JSON.stringify(w1) === JSON.stringify(w2) && w1.agents.length === 3 && w1.files.length === 3 && w1.done.every((p) => p.s === 0) &&
      [...w1.agents, ...w1.files].every((p) => fin(p) && p.y >= 0.6))
  const mainIdx = facts.files.findIndex((f) => f.path === 'src/app/main.ts')
  ok('wl.web.2 an edge per agent per file, its direction the last action (a write flows to the file) and its weight decaying with a 10-minute half-life; a touched file sits nearer its agent than an agent it never met',
    edges.length === 4 && edges.filter((e) => e.file === mainIdx).length === 2 && edges.find((e) => e.agent === 2).write === false &&
      edges.every((e) => e.weight > 0 && e.weight <= 1) && d(w1.agents[2], w1.files[facts.files.findIndex((f) => f.path === 'scripts/x.cjs')]) < d(w1.agents[2], w1.files[mainIdx]) + 0.001,
    JSON.stringify(edges))
  const warm = Y.webLayout(facts, Y.webMemory(facts, w1), 10)
  ok('wl.web.3 a refresh warm-starts from the last places, so the cloud drifts and never jumps',
    warm.agents.every((p, i) => d(p, w1.agents[i]) < 2.5))
}
{
  const R = { x: 0, z: 0, w: 6, d: 4 }
  const rects = Y.squarify([6, 6, 4, 3, 2, 2, 1, 0], R)
  const area = (r) => r.w * r.d
  const inside = rects.every((r) => r.x >= -1e-9 && r.z >= -1e-9 && r.x + r.w <= 6 + 1e-9 && r.z + r.d <= 4 + 1e-9)
  const overlap = rects.some((a, i) => rects.some((b, j) => i < j && area(a) > 0 && area(b) > 0 && a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.z < b.z + b.d - 1e-9 && b.z < a.z + a.d - 1e-9))
  ok('wl.city.1 squarify fills the rect exactly, each cell\'s area in proportion to its weight, no two cells overlapping, a zero weight empty',
    inside && !overlap && Math.abs(rects.reduce((s, r) => s + area(r), 0) - 24) < 1e-9 && Math.abs(area(rects[0]) - 6) < 1e-9 && Math.abs(area(rects[6]) - 1) < 1e-9 && area(rects[7]) === 0,
    JSON.stringify(rects.map(area)))
  const repo = [{ path: 'src/app/main.ts', lines: 400 }, { path: 'src/app/other.ts', lines: 20 }, { path: 'docs/guide.md', lines: 90 }, { path: 'README.md', lines: 10 }]
  const city = Y.cityLayout(facts, repo)
  const again = Y.cityLayout(facts, repo)
  const main = city.layout.files[facts.files.findIndex((f) => f.path === 'src/app/main.ts')]
  const district = city.districts.find((x) => x.name === 'src').rect
  ok('wl.city.2 the City is the repo\'s shape: districts are top folders, every touched file a building on its own district\'s plate, untouched files footprints; the same repo is the same city',
    JSON.stringify(city) === JSON.stringify(again) && city.districts.map((x) => x.name).sort().join() === '(root),docs,scripts,src' && city.footprints.length === 2 &&
      main.x > district.x && main.x < district.x + district.w && main.z > district.z && main.z < district.z + district.d && Math.abs(main.y - main.s * main.t / 2) < 1e-9)
  ok('wl.city.3 a building is as tall as its change: lines when the repo shape knows them, else edits, never below a low block nor above six metres',
    Y.buildingHeight({ lines: 400, touches: [] }) > Y.buildingHeight({ lines: 10, touches: [] }) && Y.buildingHeight({ lines: null, touches: [] }) === 0.35 &&
      Y.buildingHeight({ lines: 1e12, touches: [] }) === 6 && Y.buildingHeight({ lines: null, touches: [{ write: true }, { write: true }] }) > Y.buildingHeight({ lines: null, touches: [{ write: false }] }))
  const trail = Y.cityTrail(facts, city, 'b')
  ok('wl.city.4 a drone flies over the file it touched last, and its route is the lots it touched in order with repeats folded',
    trail.length === 2 && Math.abs(city.layout.agents[1].x - city.layout.files[facts.files.findIndex((f) => f.path === 'docs/guide.md')].x) < 1e-9)
}
{
  const z = [0, 60_000, 15 * 60_000, 30 * 60_000, 60 * 60_000].map(Y.riverZ)
  ok('wl.river.1 the River runs upstream: a metre a minute for the last 15 minutes, then log-compressed, always further back for older moments',
    z[0] === 0 && Math.abs(z[1] + 1) < 1e-9 && Math.abs(z[2] + 15) < 1e-9 && z.every((v, i) => i === 0 || v < z[i - 1]) && (z[3] - z[4]) < (z[2] - z[3]) * 2 && Y.riverZ(-5) === 0, JSON.stringify(z))
  const glyphs = Y.riverGlyphs(facts), gates = Y.riverGates(facts), river = Y.riverLayout(facts)
  ok('wl.river.2 one lane per agent, glyphs bucketed per agent and kind, each wait a gate across its lane; agents stand at the mouth, finished things on the banks',
    river.agents.map((p) => p.x).join() === [-1.5, 0, 1.5].join() && glyphs.every((g) => g.z <= 0) && glyphs.length === 5 &&
      gates.length === 2 && gates.some((g) => g.open) && river.done.every((p) => Math.abs(p.x) > 1.5),
    JSON.stringify({ glyphs: glyphs.length, gates }))
}
{
  const hall = Y.hallLayout(facts)
  const done2 = { ...facts, done: [...facts.done, { id: 'old', title: 'Old', members: [], files: 0, edits: 0, at: 1 }] }
  const h2 = Y.hallLayout(done2)
  ok('wl.hall.1 a crystal per finished thing, the newest nearest the front of the spiral, its height the change and its width the files; files fold into the crystal they made',
    hall.done.length === 1 && h2.done[0].z > h2.done[1].z - 1e-9 && Y.crystalOf({ id: 'x', edits: 40, files: 2 }).height > Y.crystalOf({ id: 'x', edits: 1, files: 2 }).height &&
      Y.crystalOf({ id: 'x', edits: 1, files: 9 }).radius > Y.crystalOf({ id: 'x', edits: 1, files: 1 }).radius &&
      hall.files.filter((p) => p.s > 0.01).length === 0 && Y.crystalOf({ id: 'q', edits: 3, files: 3 }).seed === Y.crystalOf({ id: 'q', edits: 9, files: 1 }).seed)
}

// ── idle ────────────────────────────────────────────────────────────────────
{
  const base = { hidden: false, lastChangeAt: 0, interacting: false, animating: false }
  ok('wl.idle.1 a hidden room pauses; a moving or touched room runs full; a still one drops to IDLE_FPS after IDLE_AFTER_MS',
    I.idleMode({ ...base, hidden: true, interacting: true, now: 0 }) === 'paused' && I.idleMode({ ...base, now: I.IDLE_AFTER_MS - 1 }) === 'full' &&
      I.idleMode({ ...base, now: I.IDLE_AFTER_MS }) === 'idle' && I.idleMode({ ...base, animating: true, now: 1e9 }) === 'full' &&
      I.idleFrameDue(0, 1000 / I.IDLE_FPS) && !I.idleFrameDue(0, 20))
  const view = code('src/renderer/world/WorldView.tsx')
  ok('wl.idle.2 the room\'s idle governor switches the loop to demand when still and invalidates at IDLE_FPS (frameloop "always" stays the default the header argues for)',
    /function IdleGovernor\(/.test(view) && /setFrameloop\(/.test(view) && /idleFrameDue\(/.test(view) && /<IdleGovernor /.test(view))
}

// ── moments ─────────────────────────────────────────────────────────────────
{
  const ev = (seq, type, payload) => ({ agentId: 'a', seq, ts: 1000 + seq, type, payload })
  const rec = (status, events) => ({ agentId: 'a', name: 'Ada', status, events, lastSeq: events.length, lastTs: 1000 + events.length })
  const editing = rec('working', [ev(1, 'tool_call', { tool: 'Edit', summary: 'src/app/main.ts', status: 'started', path: 'src/app/main.ts' })])
  const m = M.agentMoments({ record: editing, now: 1100 })
  ok('wl.moments.1 a working robot wears a hologram of its verb and its file; a waiting one a beacon and no hologram (its last call is history)',
    m.hologram !== null && m.hologram.line === 'main.ts' && !m.beacon &&
      M.agentMoments({ record: rec('waiting_approval', editing.events), now: 1100 }).beacon === true && M.agentMoments({ record: rec('waiting_approval', editing.events), now: 1100 }).hologram === null,
    JSON.stringify(m.hologram))
  const tests = rec('working', [
    ev(1, 'tool_call', { tool: 'Bash', summary: 'npm test', status: 'started', callId: 'x' }),
    ev(2, 'tool_call', { tool: 'Bash', summary: 'npm test', status: 'done', callId: 'x' }),
    ev(3, 'tool_call', { tool: 'Bash', summary: 'npm test', status: 'started', callId: 'y' }),
    ev(4, 'tool_call', { tool: 'Bash', summary: 'npm test', status: 'failed', callId: 'y' })
  ])
  const ticks = M.testTicks(tests.events, 2000)
  ok('wl.moments.2 the test ring keeps a tick per finished test run, pass and fail told apart, at most TEST_TICKS',
    ticks.length === 2 && ticks.some((t) => t.ok) && ticks.some((t) => !t.ok) && M.TEST_TICKS === 12, JSON.stringify(ticks))
  const arrive = M.agentMoments({ record: editing, now: 1100, firstSeenAt: 1000 })
  const handoff = M.agentMoments({ record: editing, now: 1100, handoffs: [{ from: 'a', to: 'b', firedAt: 1000 }] })
  ok('wl.moments.3 an arrival plays for ARRIVE_MS from first sight, a handoff sends a packet from the giver, and a moment\'s progress runs 0 → 1 and then is over',
    arrive.playing.some((p) => p.kind === 'arrive') && handoff.playing.some((p) => p.kind === 'packet-out' && p.peer === 'b') &&
      M.momentProgress({ kind: 'arrive', at: 1000, ms: 800 }, 1400) === 0.5 && M.momentProgress({ kind: 'arrive', at: 1000, ms: 800 }, 1900) === null)
  ok('wl.moments.4 a waiting robot is said aloud in a sentence; nothing playing says nothing',
    typeof M.momentSentence('Ada', { beacon: true, playing: [] }) === 'string' && M.momentSentence('Ada', { beacon: false, playing: [] }) === null)
}

// ── the Director (M711) ─────────────────────────────────────────────────────
{
  const beats = D.beatsFrom({ facts, now: NOW })
  const top = D.pickShot(beats, null, NOW)
  ok('wl.director.1 every beat has a score from the table (a wait above a conflict above a stop above a finish …) that halves every 30 seconds',
    D.BEAT_SCORE.wait === 100 && D.BEAT_SCORE.conflict === 90 && D.BEAT_SCORE.stuck === 80 && D.BEAT_SCORE.done === 70 && D.BEAT_SCORE.handoff === 60 && D.BEAT_SCORE.test === 50 && D.BEAT_SCORE.arrive === 40 && D.BEAT_SCORE.edit === 20 &&
      Math.abs(D.beatScore({ kind: 'wait', at: 0 }, D.HALF_LIFE_MS) - 50) < 1e-9 && beats.length > 0 && top !== null && top.beat.kind === 'wait',
    JSON.stringify(beats.slice(0, 4)))
  const held = D.pickShot(beats, { beat: { kind: 'edit', at: NOW, subject: 'c' }, since: NOW - 1000 }, NOW)
  const tired = D.pickShot(beats, { beat: { kind: 'wait', at: NOW, subject: 'b' }, since: NOW - D.SHOT_MAX_MS }, NOW)
  ok('wl.director.2 a shot is held at least SHOT_MIN_MS even when a better beat lands, and is cut by SHOT_MAX_MS even when nothing better has',
    held.beat.kind === 'edit' && tired !== null && tired.since === NOW && D.SHOT_MIN_MS === 4000 && D.SHOT_MAX_MS === 12000)
  ok('wl.director.3 the lower third names the subject and what is happening in a sentence with no state word spelled',
    typeof D.caption(top.beat, 'Bo') === 'string' && D.caption(top.beat, 'Bo').startsWith('Bo'))
}

// ── set pieces (M712) ───────────────────────────────────────────────────────
{
  const sky = S.skyNight(new Date(2026, 11, 8, 23, 0).getTime())
  const day = S.skyNight(new Date(2026, 11, 8, 13, 0).getTime())
  ok('wl.sets.1 the sky is night from dusk to dawn by the person\'s clock, a smooth step between, never a jump',
    sky === 1 && day === 0 && S.skyNight(new Date(2026, 11, 8, 19, 0).getTime()) > 0 && S.skyNight(new Date(2026, 11, 8, 19, 0).getTime()) < 1)
  const arena = S.arenaLayout([{ id: 'e1', status: 'running' }, { id: 'e2', status: 'passed' }, { id: 'e3', status: 'failed' }])
  ok('wl.sets.2 a tournament is an arena: one podium per entrant on a ring, the passing raised, the failed sunk',
    arena.length === 3 && arena[1].y > arena[0].y && arena[2].y < arena[0].y)
  const dock = S.dockLayout(4, 10)
  ok('wl.sets.3 cloud lanes dock as a ring of ships above the room, one per lane; an entrant\'s state reads as running, passed or failed',
    dock.length === 4 && dock.every((p) => p.y >= 7 && Math.abs(Math.hypot(p.x, p.z) - 10) < 1e-9) && S.standingOf('claimed') === 'passed' && S.standingOf('over-time') === 'failed' && S.standingOf('queued') === 'running')
}

// ── sound (M713) ────────────────────────────────────────────────────────────
{
  ok('wl.sound.1 sound is off unless the person turned it on, and a cue is never louder than the cap',
    SO.soundDefault() === false && SO.cueFor('wait').gain <= SO.GAIN_CAP && SO.cueFor('done').gain <= SO.GAIN_CAP && SO.cueFor('nope') === null)
}

// ── repo shape (P3) ─────────────────────────────────────────────────────────
{
  const files = RS.parseLsFiles('src/a.ts\nsrc/b.ts\n\nREADME.md\n')
  const lines = RS.parseNumstat('3\t1\tsrc/a.ts\n-\t-\tlogo.png\n10\t0\tREADME.md\n')
  const shape = RS.repoShape(files, lines, 2)
  ok('wl.shape.1 the repo shape is paths and changed-line counts only, never contents; binaries count zero; capped',
    files.length === 3 && lines.get('src/a.ts') === 4 && lines.get('logo.png') === 0 && shape.files.length === 2 && shape.truncated === true &&
      shape.files.every((f) => Object.keys(f).sort().join() === 'lines,path') && RS.REPO_SHAPE_MAX === 20000)
}

// ── the doors ───────────────────────────────────────────────────────────────
{
  const STATE = new Set(Object.values(P.STATE_PALETTE).flatMap((t) => Object.values(t)).map((h) => String(h).toLowerCase()))
  const drawn = ['WorldMoments.tsx', 'WorldLenses.tsx', 'WorldLensInspector.tsx', 'world-lens-inspect.ts', 'WorldSets.tsx', 'WorldDirectorBar.tsx', 'world-shaders.ts', 'world-lens-layout.ts', 'world-director.ts', 'world-sets.ts']
  const leaks = drawn.flatMap((f) => (src(`src/renderer/world/${f}`).toLowerCase().match(/#[0-9a-f]{6}\b/g) ?? []).filter((h) => STATE.has(h)).map((h) => `${f}:${h}`))
  ok('wl.tone.1 no lens, moment or set piece spells a state colour: each comes through toneHex(tone), the frozen palette (a literal drifts from the theme silently)',
    leaks.length === 0 && /toneHex\('needs-you'\)/.test(src('src/renderer/world/WorldMoments.tsx')), leaks.join())

  const dir = join(root, 'src/renderer/world')
  const pure = ['world-lens.ts', 'world-lens-layout.ts', 'world-idle.ts', 'world-moments.ts', 'world-shaders.ts', 'world-director.ts', 'world-sets.ts', 'world-sound.ts', 'WorldLensBar.tsx', 'WorldDirectorBar.tsx', 'world-lens-inspect.ts', 'WorldLensInspector.tsx']
  const THREE_DOOR = /from '(?:three|@react-three\/fiber|@react-three\/drei)(?:\/[^']*)?'/
  ok('wl.door.1 the pure lens, moment, director, set and sound modules and the DOM bars import no three.js; the scene files that do are on world.door.1\'s list',
    pure.every((f) => !THREE_DOOR.test(src(`src/renderer/world/${f}`))) &&
      ['WorldMoments.tsx', 'WorldLenses.tsx', 'WorldSets.tsx'].every((f) => src('scripts/verify-world.cjs').includes(`'${f}'`) && src('scripts/verify-orchestration.cjs').includes(f)))

  const lenses = code('src/renderer/world/WorldLenses.tsx'), moments = code('src/renderer/world/WorldMoments.tsx')
  ok('wl.dispose.1 every token mesh, the beacons and each lens\'s scenery are disposed (scenery before its replacement is built); the hologram atlas is ONE texture, disposed with the moments',
    /useEffect\(\(\) => \(\) => \{[\s\S]*?s\.mesh\.geometry\.dispose\(\)[\s\S]*?kit\.beacons\.geometry\.dispose\(\)[\s\S]*?sceneryRef\.current\?\.dispose\(\)/.test(lenses) &&
      /if \(sceneryRef\.current\) \{ g\.remove\(sceneryRef\.current\.group\); sceneryRef\.current\.dispose\(\)/.test(lenses) &&
      (moments.match(/new THREE\.CanvasTexture\(/g) ?? []).length === 1 && /atlas\.dispose\(\)/.test(moments))
  ok('wl.door.2 labels are DOM spans placed by projection in one layer, never drei Html (a React root per label per refresh)',
    !/@react-three\/drei/.test(lenses) && /document\.createElement\('span'\)/.test(lenses) && /className="world-lenses__labels"/.test(src('src/renderer/world/WorldView.tsx')))

  const defs = K.SHORTCUTS ?? K.SHORTCUT_DEFS ?? []
  const byId = (id) => K.shortcutById(id)
  ok('wl.keys.1 L and Shift+L step the lens, bound to no other shortcut; the bar is a radio group whose question is said politely',
    byId('world-lens')?.chord === 'L' && byId('world-lens-prev')?.chord === '⇧L' && K.duplicateChords(defs.length ? defs : []).length === 0 &&
      /role="radiogroup"/.test(src('src/renderer/world/WorldLensBar.tsx')) && /aria-live="polite"/.test(src('src/renderer/world/WorldLensBar.tsx')))
}

// ── inspect, find and read (M714) ───────────────────────────────────────────
{
  const T = 1_000_000
  const facts = {
    agents: [{ id: 'a', name: 'Ada', status: 'working', taskId: 't1' }, { id: 'b', name: 'Bo', status: 'idle', taskId: null }, { id: 'c', name: 'Cy', status: 'idle', taskId: null }],
    files: [
      { path: 'src/x.ts', name: 'x.ts', district: 'src', touches: [{ agentId: 'a', at: T - 60_000, write: true }, { agentId: 'b', at: T - 30_000, write: false }], conflict: false, lines: 12 },
      { path: 'docs/y.md', name: 'y.md', district: 'docs', touches: [{ agentId: 'b', at: T - 1_200_000, write: true }], conflict: false, lines: null },
      { path: 'src/z.ts', name: 'z.ts', district: 'src', touches: [{ agentId: 'c', at: T - 5_000, write: false }], conflict: false, lines: 3 }
    ],
    done: [{ id: 'd1', title: 'Ship export', members: ['a'], files: 1, edits: 1, at: T - 90_000 }],
    events: [{ agentId: 'a', at: T - 60_000, activity: 'edit' }, { agentId: 'c', at: T - 5_000, activity: 'read' }],
    gates: [], handoffs: [{ from: 'a', to: 'c', firedAt: T - 1000 }], now: T
  }
  const agentPick = IN.related(facts, { kind: 'agent', key: 'a' })
  const filePick = IN.related(facts, { kind: 'file', key: 'src/x.ts' })
  const donePick = IN.related(facts, { kind: 'done', key: 'd1' })
  ok('wl.inspect.1 a picked agent lights the files it touched, what it finished and who it handed to; a picked file lights its agents; a finished thing its members and the files they wrote — and nothing else',
    [...agentPick].sort().join() === 'agent:a,agent:c,done:d1,file:src/x.ts' &&
      [...filePick].sort().join() === 'agent:a,agent:b,file:src/x.ts' &&
      [...donePick].sort().join() === 'agent:a,done:d1,file:src/x.ts',
    JSON.stringify({ agentPick: [...agentPick], filePick: [...filePick], donePick: [...donePick] }))

  const none = IN.litKeys(facts, null, '  ')
  const found = IN.litKeys(facts, null, 'SRC')
  const both = IN.litKeys(facts, { kind: 'file', key: 'docs/y.md' }, 'src')
  ok('wl.inspect.2 nothing asked lights everything (null); a find matches names, paths and titles, case ignored; a pick wins over a find; levels are 0 dimmed, 1 lit, 2 the pick',
    none === null && [...found].sort().join() === 'file:src/x.ts,file:src/z.ts' && [...both].sort().join() === 'agent:b,file:docs/y.md' &&
      IN.findMatches(facts, 'ship').has('done:d1') && IN.findMatches(facts, 'zzz').size === 0 &&
      IN.litLevel(null, null, 'file', 'x') === 1 && IN.litLevel(found, null, 'file', 'docs/y.md') === 0 &&
      IN.litLevel(found, { kind: 'file', key: 'src/x.ts' }, 'file', 'src/x.ts') === 2)

  ok('wl.inspect.3 a file\'s heat is 1 at its last write and halves every HEAT_HALF_MS; a file only read is cold; an agent\'s heat follows its last action',
    IN.heatOf({ touches: [{ agentId: 'a', at: T, write: true }] }, T) === 1 &&
      Math.abs(IN.heatOf({ touches: [{ agentId: 'a', at: T - IN.HEAT_HALF_MS, write: true }, { agentId: 'b', at: T, write: false }] }, T) - 0.5) < 1e-9 &&
      IN.heatOf({ touches: [{ agentId: 'a', at: T, write: false }] }, T) === 0 &&
      IN.agentHeat(facts, 'c', T) > IN.agentHeat(facts, 'a', T) && IN.agentHeat(facts, 'b', T) === 0)

  const tokens = [{ kind: 'agent', key: 'a', x: 100, y: 100, r: 20 }, { kind: 'file', key: 'f', x: 130, y: 100, r: 4 }]
  ok('wl.inspect.4 a click picks the token whose screen disc holds it, the nearest edge winning; a tiny token still takes a click within 8px plus slack; empty space picks nothing',
    IN.pickNearest(tokens, 105, 100)?.key === 'a' && IN.pickNearest(tokens, 131, 101)?.key === 'f' &&
      IN.pickNearest([{ kind: 'file', key: 'g', x: 0, y: 0, r: 1 }], 12, 0)?.key === 'g' && IN.pickNearest(tokens, 400, 400) === null)

  const look = (p) => IN.inspect({ facts, word: (id) => (id === 'a' ? 'busy-word' : 'rest-word'), more: { a: { model: 'opus', spentUsd: 1.5, capUsd: 5, contextPct: 40 } }, tasks: new Map([['t1', 'Recipe export']]) }, p)
  const ia = look({ kind: 'agent', key: 'a' }), ifl = look({ kind: 'file', key: 'src/x.ts' }), idn = look({ kind: 'done', key: 'd1' })
  const row = (x, label) => x.rows.find((r) => r.label === label)?.value
  ok('wl.inspect.5 the card says what the pick is: an agent\'s task, model, spend against its cap, context and the files it wrote as links; a file\'s lines, touches, last writer and each agent as a link; a finished thing\'s work and members; a pick gone from the facts is no card',
    ia.title === 'Ada' && ia.subtitle === 'busy-word' && row(ia, 'Task') === 'Recipe export' && row(ia, 'Spent') === '$1.50 of $5.00' &&
      row(ia, 'Context') === '40% used' && ia.rows.some((r) => r.link?.kind === 'file' && r.link.key === 'src/x.ts') &&
      ifl.subtitle === 'src/x.ts' && row(ifl, 'Changed') === '12 lines since the last commit' && row(ifl, 'Touches') === '1 write, 1 read' &&
      ifl.rows.filter((r) => r.link?.kind === 'agent').length === 2 &&
      row(idn, 'Work') === '1 file, 1 edit' && idn.rows.some((r) => r.link?.key === 'a') &&
      look({ kind: 'file', key: 'gone' }) === null,
    JSON.stringify({ ia, ifl, idn }))

  ok('wl.inspect.6 every lens past the Studio has a key; the Studio has none (the room explains itself); a district label counts its touched files and their lines',
    ['web', 'city', 'river', 'hall'].every((l) => IN.lensLegend(l).length >= 3) && IN.lensLegend('studio').length === 0 &&
      IN.districtLabel('src', facts.files) === 'src · 2 files · 15 lines' && IN.districtLabel('docs', facts.files) === 'docs · 1 file' && IN.districtLabel('lib', facts.files) === 'lib')

  const af = Y.activeFrame([{ x: -2, y: 0, z: 0, s: 1 }, { x: 4, y: 0, z: 2, s: 1 }, { x: 99, y: 0, z: 99, s: 0 }])
  ok('wl.inspect.7 the City frames where the work is — hidden tokens excluded — and a dormant block grows with its changed lines but stays below a building\'s floor',
    af.x === 1 && af.z === 1 && af.span === 6 && Y.activeFrame([{ x: 0, y: 0, z: 0, s: 0 }]) === null &&
      Y.dormantHeight(0) === 0.1 && Y.dormantHeight(100) > Y.dormantHeight(10) && Y.dormantHeight(1e9) <= 0.6, JSON.stringify(af))

  const frag = SH.MORPH_FRAGMENT, lenses = code('src/renderer/world/WorldLenses.tsx'), insp = code('src/renderer/world/WorldLensInspector.tsx')
  ok('wl.inspect.8 the shader dims by the lit level and rims the pick, draws windows on buildings by heat and a glint on crystals; each token set compiles with its KIND; the grid is a ShaderMaterial disposed with the kit',
    /attribute vec2 aState/.test(SH.MORPH_VERTEX) && /#if KIND == 1/.test(frag) && /#elif KIND == 2/.test(frag) && /mix\(0\.22, 1\.0, lit\)/.test(frag) &&
      /defines: \{ KIND \}/.test(lenses) && /kit\.grid\.geometry\.dispose\(\)/.test(lenses) && /fwidth/.test(SH.GRID_FRAGMENT))
  ok('wl.inspect.9 a click is a press that did not travel (a drag orbits, never picks), resolved in screen space; the pick is brought into view once, never on a refresh; Escape lets the pick go before it can leave the room',
    /Math\.hypot\(p\.x - pointer\.current\.downX, p\.y - pointer\.current\.downY\) < 5/.test(lenses) && /pickNearest\(tokens\(\)/.test(lenses) &&
      /framedAt === inspectVersion\(\)/.test(lenses) && /stopImmediatePropagation\(\)/.test(insp) && /addEventListener\('keydown', onKey, true\)/.test(insp) &&
      /resetInspect\(\)/.test(src('src/renderer/world/WorldLensBar.tsx')))
}

const failures = results.filter((r) => !r.pass)
console.log(`\n${results.length - failures.length}/${results.length} checks passed`)
process.exitCode = failures.length ? 1 : 0
