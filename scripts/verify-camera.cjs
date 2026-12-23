/* M1021. THE CAMERA STORE on its own, in plain node with a clock it is handed:
   what a gesture, a flight and a reader may count on (src/renderer/canvas/camera.ts).
   That nothing in React renders for it is `scripts/verify-camera-app.cjs`, which
   needs the real window. Run with: npm run affected -- scripts/verify-camera.cjs */
'use strict'
const { build, buildSync } = require('esbuild')
const { readFileSync, readdirSync, statSync } = require('node:fs')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')
const OUT = join(ROOT, 'out', 'verify', 'camera.cjs')
buildSync({
  stdin: {
    contents: ['camera', 'camera-paint', 'viewport', 'held-scale'].map((f) => `export * from './src/renderer/canvas/${f}'`).join('\n'),
    resolveDir: ROOT, loader: 'ts'
  },
  outfile: OUT, bundle: true, platform: 'node', format: 'cjs',
  alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const C = require(OUT)
const { ok, results } = require('./lib/checks.cjs').createChecks()

/** Frames happen when the check says so. */
function fakeClock() {
  let at = 0, next = 1
  const waiting = new Map()
  return {
    request: (fn) => { waiting.set(next, fn); return next++ },
    cancel: (id) => { waiting.delete(id) },
    now: () => at,
    waiting: () => waiting.size,
    frame(ms = 16) { at += ms; const due = [...waiting.values()]; waiting.clear(); for (const fn of due) fn(at) }
  }
}
const START = { x: 0, y: 0, scale: 1 }
const make = (still = false) => {
  const clock = fakeClock()
  const camera = C.createCamera(START, { clock })
  camera.attach({ size: () => ({ width: 1000, height: 600 }), still: () => still })
  const heard = [], flights = []
  camera.onPaint((v) => heard.push(['paint', v]))
  const off = camera.subscribe((v) => heard.push(['read', v]))
  camera.onFlight((e) => flights.push(e))
  return { clock, camera, heard, flights, off }
}
const J = JSON.stringify
const near = (a, b) => Math.abs(a - b) < 1e-6

/* The reused panel elements (createPanelNodes), with every panel's component a name: nothing
   is mounted, so an element that comes back the same is one React would skip. The
   window's check counts renders and is greener the more this forgets to redraw. */
async function panels() {
  const file = join(ROOT, 'out', 'verify', 'camera-panels.cjs')
  await build({
    entryPoints: [join(ROOT, 'src/renderer/canvas/PanelNode.tsx')], outfile: file, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
    alias: { '@shared': join(ROOT, 'src/shared') },
    plugins: [{ name: 'names', setup(b) {
      b.onResolve({ filter: /^@renderer\// }, (a) => /\/[A-Z]\w*(Node|Panel)$/.test(a.path) ? { path: a.path, namespace: 'name' } : b.resolve('./' + a.path.slice(10), { kind: a.kind, resolveDir: join(ROOT, 'src/renderer') }))
      b.onLoad({ filter: /.*/, namespace: 'name' }, (a) => ({ contents: `export const ${a.path.split('/').pop()} = '${a.path.split('/').pop()}'; export const CARD_LINES = 6` }))
    } }]
  })
  const { createPanelNodes } = require(file)
  let tail = ['$ make'], status = 0, version = 0, account = 'started'
  const session = { id: 't1', tier: 'card', spawned: true, handle: { tail: () => tail } }
  const never = () => undefined
  const rect = (id) => ({ id, x: 0, y: 0, w: 400, h: 300 })
  const list = [
    { rect: rect('t1'), z: 1, spec: { command: 'sh', args: [], cwd: '/' } },
    { rect: rect('w1'), z: 2, kind: 'work', work: { itemId: 'i1' } },
    { rect: rect('r1'), z: 3, kind: 'review', subject: { workItemId: 'i1' } }
  ]
  const base = {
    registry: { get: (id) => (id === 't1' ? session : undefined), statusVersion: () => status, version: () => version },
    rimCovered: new Set(), firstTaskStrip: never, taskHandoffOf: never, taskContextFor: () => ({ account }), handoffsVersion: {},
    linkDraw: { state: null }, palette: { openPalette: never }, shared: { view: null }, selectedIds: new Set(), workItems: [{ id: 'i1', title: 'A task' }], panels: list,
    presetRows: [], templateRows: [], railRows: [], runs: [], teammates: [], retainedOutcomes: [], liveRunFacts: {}, radar: null, enteringPanelIds: new Set(), demotingPanelIds: new Set(), wakingPanelIds: new Set(),
    paletteActions: { answerApproval: never }, cardDetail: 'tail', terminalNameOf: new Map(), openingContexts: new Map(), credentialRows: [], imageReloads: {}, boardKeys: new Set(), skillSources: []
  }
  const draw = createPanelNodes()
  let ctx = { ...base }
  let before = draw(list, ctx)
  /** Which panels are drawn again after `change`. */
  const after = (change) => { ctx = { ...ctx, ...change }; const now = draw(list, ctx); const drawn = list.filter((_, i) => now[i] !== before[i]).map((p) => p.rect.id).join(); before = now; return drawn }
  const moved = { ...list[1], rect: { ...list[1].rect, x: 40 } }
  const all = 't1,w1,r1'
  const got = {
    nothing: after({}), rebuilt: after({ palette: { ...ctx.palette }, shared: { ...ctx.shared }, version: 9 }),
    handoff: after({ handoffsVersion: {} }), words: (account = 'done', after({})), tail: (tail = ['$ make', 'ok'], after({})),
    tier: (session.tier = 'live', after({})), status: (status = 1, after({})), rim: after({ rimCovered: new Set(['w1']) }), chosen: after({ selectedIds: new Set(['t1']) }),
    strip: after({ firstTaskStrip: (id) => (id === 'w1' ? 'the strip' : undefined) }), stripStays: after({}), stripGone: after({ firstTaskStrip: never }), stripWent: after({}), moved: (list[1] = moved, after({}))
  }
  ok('camera.panels.1 a render of Canvas draws no panel again when nothing changed, and the right ones for a new handoff, an agent\'s words, a terminal\'s last lines, its detail, a session\'s status, a rim, a selection, the first task\'s strip coming and going, a panel that moved',
    J(got) === J({ nothing: '', rebuilt: '', handoff: all, words: 'r1', tail: 't1', tier: 't1', status: all, rim: 'w1', chosen: all, strip: 'w1', stripStays: 'w1', stripGone: 'w1', stripWent: '', moved: 'w1' }), J(got))
}

async function main() {
  {
    const { clock, camera, heard, off } = make()
    for (let i = 0; i < 5; i++) camera.move((v) => ({ ...v, x: v.x + 10 }))
    const before = heard.length, live = camera.view().x, mirror = camera.ref.current.x
    clock.frame()
    ok('camera.move.1 five moves in one frame are read back at once and reach the page once, the page before any reader',
      before === 0 && live === 50 && mirror === 50 && J(heard.map((h) => [h[0], h[1].x])) === J([['paint', 50], ['read', 50]]), J(heard))
    camera.move((v) => ({ ...v }))
    ok('camera.move.2 a move to where it already is asks for no frame', clock.waiting() === 0)
    camera.move({ x: 60, y: 0, scale: 1 }); camera.place({ x: 70, y: 0, scale: 1 })
    const n = heard.length
    clock.frame()
    ok('camera.place.1 a placement reaches the page at once and takes the pending frame with it', n === 4 && heard.length === 4 && heard[3][1].x === 70, J(heard))
    off(); camera.place(START)
    ok('camera.subscribe.1 an unsubscribed reader hears nothing more and the page still does', heard.length === 5 && heard[4][0] === 'paint')
  }
  {
    const { clock, camera, heard, flights } = make()
    const target = { x: -400, y: -200, scale: 2 }
    const flown = camera.flyTo(target, { ms: 100 })
    const began = camera.flying()
    let frames = 0
    while (camera.flying() && frames < 50) { clock.frame(); frames++ }
    ok('camera.fly.1 a flight begins, moves every frame, lands exactly on its target and says it arrived',
      began && await flown === true && J(camera.view()) === J(target) && frames === 7 && heard.filter((h) => h[0] === 'paint').length === 7 && J(flights) === J([{ flying: true }, { flying: false, landed: true }]), J({ frames, flights }))
  }
  {
    const { clock, camera, flights } = make()
    const flown = camera.flyTo({ x: -400, y: 0, scale: 1 }, { ms: 100 })
    clock.frame(); clock.frame()
    const mid = camera.view()
    camera.move((v) => ({ ...v, y: v.y + 5 }))
    clock.frame(); clock.frame()
    ok('camera.interrupt.1 a gesture takes the camera from where the flight had got to, and the flight never writes again',
      await flown === false && mid.x < 0 && mid.x > -400 && J(camera.view()) === J({ ...mid, y: mid.y + 5 }) && J(flights) === J([{ flying: true }, { flying: false, landed: false }]) && clock.waiting() === 0, J({ mid, now: camera.view(), flights }))
    ok('camera.interrupt.2 interrupt says whether there was a flight to stop', camera.interrupt() === false && (void camera.flyTo(START, { ms: 50 }), camera.interrupt() === true) && !camera.flying())
  }
  {
    const { clock, camera, flights } = make()
    const first = camera.flyTo({ x: -400, y: 0, scale: 1 }, { ms: 100 })
    clock.frame()
    const from = camera.view()
    const second = camera.flyTo({ x: 300, y: 0, scale: 1 }, { ms: 100 })
    const unmoved = J(camera.view()) === J(from)
    for (let i = 0; i < 10; i++) clock.frame()
    ok('camera.supersede.1 a second flight starts from where the first had got to, and only the second settles',
      await first === false && await second === true && unmoved && camera.view().x === 300 && J(flights) === J([{ flying: true }, { flying: true }, { flying: false, landed: true }]), J(flights))
  }
  {
    // A reader that takes the camera from inside a flight's own frame.
    const { clock, camera } = make()
    let took = false
    camera.subscribe(() => { if (!took) { took = true; camera.move({ x: 7, y: 7, scale: 1 }) } })
    const flown = camera.flyTo({ x: -400, y: 0, scale: 1 }, { ms: 100 })
    for (let i = 0; i < 10; i++) clock.frame()
    ok('camera.interrupt.3 a reader may take the camera from inside a flight\'s frame', await flown === false && camera.view().x === 7 && !camera.flying(), J(camera.view()))
  }
  {
    const { clock, camera, heard } = make(true)
    const flown = camera.flyTo({ x: -400, y: 0, scale: 1 })
    ok('camera.still.1 with Reduce Motion a flight lands at once, in one write', !camera.flying() && camera.view().x === -400 && clock.waiting() === 0 && heard.length === 2 && await flown === true)
  }
  {
    const { camera } = make(true)
    const rect = { id: 'r', x: 2000, y: 1000, w: 400, h: 300 }
    await camera.flyToRect(rect)
    const v = camera.view()
    const box = { l: rect.x * v.scale + v.x, t: rect.y * v.scale + v.y, r: (rect.x + rect.w) * v.scale + v.x, b: (rect.y + rect.h) * v.scale + v.y }
    ok('camera.rect.1 a rectangle is framed whole and centred', box.l >= 0 && box.t >= 0 && box.r <= 1000 && box.b <= 600 && near(box.l + box.r, 1000) && near(box.t + box.b, 600), J({ v, box }))
    // A drawer down the right half: the frame has to end up beside it, and `framing` names the place without going.
    const drawer = { x: 500, y: 0, w: 500, h: 600 }
    const planned = camera.framing(rect, { clearOf: [drawer] })
    const stayed = J(camera.view()) === J(v)
    await camera.flyToRect(rect, { clearOf: [drawer] })
    const c = camera.view()
    ok('camera.rect.3 a rectangle is framed clear of what floats over the canvas, and framing answers the same place without moving',
      stayed && J(c) === J(planned) && rect.x * c.scale + c.x >= 0 && (rect.x + rect.w) * c.scale + c.x <= 500, J({ planned, c }))
    await camera.flyToRect(rect, { maxScale: 0.5 })
    const w = camera.view()
    ok('camera.rect.2 a closest zoom is kept, and the rectangle is still centred', w.scale === 0.5 && near((rect.x + rect.w / 2) * 0.5 + w.x, 500) && near((rect.y + rect.h / 2) * 0.5 + w.y, 300), J(w))
  }
  {
    const s = C.cameraStyle({ x: 12, y: -8, scale: 0.5 }, 0.52)
    const far = C.cameraStyle({ x: 0, y: 0, scale: 0.1 }, 0.1), near1 = C.cameraStyle({ x: 0, y: 0, scale: 2 }, 2)
    ok('camera.paint.1 the world takes the live zoom and the counter-scales take the held one, the chrome\'s kept between 1 and 2.5',
      s.world === 'translate(12px, -8px) scale(0.5)' && s.chromeScale === String(1 / 0.52) && s.farScale === String(1 / 0.52) && far.chromeScale === '2.5' && far.farScale === '10' && near1.chromeScale === '1' && near1.farScale === '0.5', J({ s, far, near1 }))
  }
  {
    // Two worlds: own limits, own page, own flight.
    const a = make(true), b = C.createCamera(START, { clock: fakeClock(), limits: { min: 0.02, max: 1 } })
    b.attach({ size: () => ({ width: 1000, height: 600 }), still: () => true })
    const big = { id: 'r', x: 0, y: 0, w: 20000, h: 9000 }
    await a.camera.flyToRect(big); await b.flyToRect(big)
    const far = b.view().scale
    await b.flyTo({ x: 0, y: 0, scale: 5 })
    const c = b.view()
    ok('camera.limits.1 two cameras share nothing: each frames within its own limits, and a flight past them stops at the limit about the same middle',
      a.camera.view().scale === 0.1 && far > 0.02 && far < 0.1 && c.scale === 1 && near((500 - c.x) / c.scale, 100) && near((300 - c.y) / c.scale, 60), J({ a: a.camera.view(), far, c }))
  }
  {
    // keepCamera: at most one save a period, the last place always, none while held, and what is owed when it stops.
    const { camera } = make()
    const saved = []
    let held = false
    const stop = C.keepCamera(camera, () => saved.push(camera.view().x), 30, () => held)
    for (const x of [1, 2, 3]) camera.place({ x, y: 0, scale: 1 })
    const atOnce = saved.length
    await new Promise((r) => setTimeout(r, 60))
    const once = saved.join()
    held = true; camera.place({ x: 4, y: 0, scale: 1 })
    await new Promise((r) => setTimeout(r, 80))
    const during = saved.join()
    held = false
    await new Promise((r) => setTimeout(r, 60))
    const after = saved.join()
    camera.place({ x: 5, y: 0, scale: 1 }); stop()
    const jump = make(), jumps = []
    const stopJump = C.keepCamera(jump.camera, () => jumps.push(jump.camera.view().x), 60_000)
    jump.camera.flyTo({ x: 300, y: 0, scale: 1 }, { ms: 48 })
    for (let i = 0; i < 5; i++) jump.clock.frame()
    const landed = [jumps.length, jumps.at(-1)]
    stopJump()
    ok('camera.keep.1 a moving camera is saved as it starts and once a period with its last place, a flight the moment it lands, not while held, then once released, and what is owed when it stops',
      atOnce === 1 && once === '1,3' && during === '1,3' && after === '1,3,4' && saved.join() === '1,3,4,5' && J(landed) === '[2,300]', J({ atOnce, once, during, after, saved, landed }))
  }
  {
    // A reader that throws on the last frame: whoever waits on the flight is still told.
    const { clock, camera, flights } = make()
    let answer = 'waiting', threw = false
    camera.flyTo({ x: 300, y: 0, scale: 1 }, { ms: 100 }).then((v) => { answer = v })
    camera.subscribe((v) => { if (v.x === 300) throw new Error('a reader') })
    for (let i = 0; i < 20 && !threw; i++) { try { clock.frame() } catch { threw = true } }
    await Promise.resolve(); await Promise.resolve()
    ok('camera.throw.1 a flight settles though a reader throws on its last frame', threw && answer === true && camera.flying() === false && J(flights.at(-1)) === J({ flying: false, landed: true }), J({ threw, answer, flights }))
  }
  {
    // No frame ever comes (a covered window): the page still hears of it. The real clock, with a dead requestAnimationFrame.
    globalThis.requestAnimationFrame = () => 1
    globalThis.cancelAnimationFrame = () => {}
    const camera = C.createCamera(START)
    camera.attach({ size: () => ({ width: 1000, height: 600 }) })
    let painted = null
    camera.onPaint((v) => { painted = v.x })
    camera.move({ x: 10, y: 0, scale: 1 })
    await new Promise((r) => setTimeout(r, 120))
    const moved = painted
    const landed = await Promise.race([camera.flyTo({ x: 200, y: 0, scale: 1 }, { ms: 80 }), new Promise((r) => setTimeout(() => r('never'), 1500))])
    ok('camera.late.1 in a window that is given no frames a move reaches the page and a flight lands', moved === 10 && landed === true && painted === 200, J({ moved, landed, painted }))
  }
  {
    // The painter on two plain objects: held while the zoom moves, exact once it rests.
    const { clock, camera } = make()
    const el = () => { const props = {}; return { props, style: { transform: '', setProperty: (k, v) => { (props[k] ??= []).push(v) } } } }
    const world = el(), aura = el()
    const stop = C.paintCamera(camera, () => world, () => aura)
    camera.move({ x: 10, y: 0, scale: 0.95 }); clock.frame()
    const during = world.props['--far-scale'].length
    await new Promise((r) => setTimeout(r, C.SETTLE_MS + 60))
    const rested = world.props['--far-scale'].at(-1)
    stop(); camera.place({ x: 99, y: 0, scale: 1 })
    ok('camera.paint.2 the transform follows every frame, the counter-scales wait for the zoom to rest and are then exact, and a stopped painter writes nothing',
      during === 1 && rested === String(1 / 0.95) && world.style.transform === 'translate(10px, 0px) scale(0.95)' && aura.style.transform !== '', J({ during, rested, world: world.style.transform }))
  }
  {
    // React may render between two moves of one frame and read a place the camera then leaves.
    const { clock, camera } = make()
    let answer = null
    camera.subscribe((v) => { answer = v.x })
    camera.move({ x: 10, y: 0, scale: 1 }); answer = camera.view().x
    camera.move({ x: 0, y: 0, scale: 1 }); clock.frame()
    ok('camera.move.3 a camera that comes back within one frame still tells its readers', answer === 0, J({ answer }))
  }
  await panels()
  {
    // The one rule nothing at run time can see until the canvas is slow again.
    const DIR = join(ROOT, 'src/renderer')
    const files = []
    const walk = (dir) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p) } }
    walk(DIR)
    const text = (p) => readFileSync(p, 'utf8')
    const paints = files.filter((p) => /\.onPaint\(/.test(text(p))).map((p) => p.slice(DIR.length + 1))
    const whole = files.filter((p) => /useCamera\(\s*\w+,\s*\(?(\w+)\)?\s*=>\s*\1\s*[,)]/.test(text(p))).map((p) => p.slice(DIR.length + 1))
    const state = files.filter((p) => /useState<Viewport\b|useState\(\s*(?:\(\)\s*=>\s*)?(?:INITIAL_VIEWPORT|INITIAL|initialViewport|camera\.view\(\)|camera\.ref\.current)\b/.test(text(p))).map((p) => p.slice(DIR.length + 1))
    ok('camera.door.1 one module writes the camera to the page, the viewport is no component\'s state, and no hook asks for the whole viewport by an inline selector',
      J(paints) === J(['canvas/camera-paint.ts']) && whole.length === 0 && state.length === 0, J({ paints, whole, state }))
  }
  {
    // The palette's verbs were rebuilt on every render until M1021, which hid any verb its memo did not name.
    const text = readFileSync(join(ROOT, 'src/renderer/canvas/usePaletteActions.ts'), 'utf8')
    const types = readFileSync(join(ROOT, 'src/renderer/canvas/palette-actions/types.ts'), 'utf8')
    const from = types.indexOf('interface PaletteActionsDeps')
    const members = [...types.slice(from, types.indexOf('\n}', from)).matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1])
    const named = new Set(text.slice(text.indexOf('  }, [recheckEnvironment')).split('])')[0].match(/[A-Za-z_]\w*/g))
    // By hand: each was read, and is a setter or a callback over refs and setters. Give one a dependency that
    // changes and it must leave this list for the memo's.
    const fixed = ['reloadTemplates', 'selectOnly', 'openToolboxPanel', 'openMemoryPanel', 'openWorkflowPanel', 'openGithubPanel', 'openReviewAcross', 'beginWatcher', 'instantiateTemplate', 'setPanels', 'setGroups', 'setBroadcastInput']
    const loose = members.filter((n) => !n.endsWith('Ref') && !named.has(n) && !fixed.includes(n))
    ok('camera.door.2 every value the palette\'s verbs read is in their memo\'s list, or is named here by hand as one that never changes', members.length > 60 && named.size > 40 && loose.length === 0, J({ members: members.length, named: named.size, loose }))
  }
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  if (failed.length) { console.log('FAILED: ' + failed.map((f) => f.n).join(', ')); process.exit(1) }
}
main().catch((error) => { console.error(error); process.exit(1) })
