/* M1275. How long the app takes to open to a floor with ten rooms, after its window is there to be seen.

     npm run build && node scripts/bench-one-open.cjs [--runs 5] [--limit 1000]

   One launch of the built app makes ten rooms and thirty panels and is quit the way a person quits it. Then it is
   opened again and again. `window` is the page's first paint, which is when main shows the window; `floor` is the
   frame after the cards were first put in (the mark `one:floor`, floor/index.tsx). The number that counts is the time
   between them, and the brief says under a second. After a normal
   quit the terminals are asleep, as they are for a person, so nothing here says what starting them costs. */
'use strict'
const { buildSync } = require('esbuild')
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const R = require('./lib/real-app.cjs')
const W = require('./lib/first-run-walk.cjs')

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : Number(process.argv[i + 1]) }
const RUNS = arg('runs', 5), LIMIT = arg('limit', 1000), ROOMS = 10, EACH = 3
const model = (() => {
  const { outputFiles } = buildSync({ entryPoints: [join(R.ROOT, 'src/shared/rooms/index.ts')], bundle: true, write: false, platform: 'node', format: 'cjs', alias: { '@shared': join(R.ROOT, 'src/shared') } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
  return mod.exports
})()

;(async () => {
  if (!existsSync(join(R.ROOT, 'out/main/index.js'))) throw new Error('no build: run npm run build first')
  const machine = W.cleanMachine('one-open'), { userData, repo } = machine
  const launch = () => R.launchApp({ userData, socket: `one-open-${'x'.repeat(120)}`, env: W.walkEnv(machine, { TC_FULL: '1' }) })
  let app = launch(), code = 0
  try {
    await app.ready()
    await R.waitUntil(() => app.js(`!!document.querySelector('[data-onboard-skip]')`), 6000, 100)
    await app.js(`document.querySelector('[data-onboard-skip]')?.click(), true`)
    const ids = await R.openPanels(app, ROOMS * EACH, 15000, Array(ROOMS * EACH).fill(repo))
    const workspace = await app.js(`window.canvas.workspace.list().then((l) => l.find((w) => w.active).id)`)
    let list = [], at = Date.now() - 1e6
    const move = (m, i) => { const r = model.makeMove(list, m, { id: i, at: at += 1000, by: 'lead', why: 'The work needs somebody' }); if (!r.ok) throw new Error(r.reason); list = r.value }
    for (let i = 0; i < ROOMS; i += 1) {
      const made = model.newRoom({ id: `r${i}`, name: `Room ${i + 1}`, goal: 'One thing, done well', at })
      if (!made.ok) throw new Error(made.reason)
      list = [...list, made.value]
      for (let j = 0; j < EACH; j += 1) { const id = ids[i * EACH + j]; move({ kind: 'hire', roomId: `r${i}`, agentId: `p:${id}`, panelId: id }, `m${i}-${j}`) }
    }
    const saved = await app.js(`window.canvas.room.save(${JSON.stringify(workspace)}, { rooms: ${JSON.stringify(list.map((r) => ({ ...r, rev: 0 })))} })`)
    if (saved.kind !== 'saved') throw new Error(`the rooms were not kept: ${saved.reason ?? saved.kind}`)
    await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
    await R.sleep(1500)
    await app.quit()
    const all = []
    for (let i = 0; i < RUNS; i += 1) {
      app = launch()
      await app.ready()
      // The startup splash is over everything until it has gone: what a person sees. Looked for every 16 ms from here.
      const gone = app.js(`new Promise((r) => { const look = () => document.querySelector('.startup-splash, .rd-splash') === null && performance.getEntriesByName('one:floor').length > 0 ? r(performance.now()) : setTimeout(look, 16); look() })`)
      if (!(await R.waitUntil(() => app.js(`performance.getEntriesByName('one:floor').length > 0`), 30000, 100))) throw new Error('the floor never showed its rooms')
      const t = await app.js(`(() => { const p = performance.getEntriesByName('first-paint')[0]?.startTime ?? null, f = performance.getEntriesByName('one:floor')[0].startTime; return { window: p, floor: f, cards: document.querySelectorAll('.one-floor__card').length, panels: document.querySelectorAll('.panel').length } })()`)
      if (t.window === null || t.cards !== ROOMS) throw new Error(`nothing to measure: ${JSON.stringify(t)}`)
      const seen = await gone
      all.push(t.floor - t.window)
      if (process.argv.includes('--why')) console.log(JSON.stringify(await app.js(`[...performance.getEntriesByType('resource').map((r) => r.name.split('/').pop().slice(0, 28) + ' ' + Math.round(r.startTime) + '-' + Math.round(r.responseEnd)), ...performance.getEntriesByType('mark').map((m) => 'mark ' + m.name + ' ' + Math.round(m.startTime))]`), null, 1))
      console.log(`open ${i + 1}: window ${Math.round(t.window)} ms, floor ${Math.round(t.floor)} ms, so ${Math.round(t.floor - t.window)} ms after it, and seen at ${Math.round(seen)} (${t.cards} rooms, ${t.panels} panels)`)
      await app.quit()
    }
    const middle = [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]
    console.log(`\nTO THE FLOOR: ${Math.round(middle)} ms in the middle of ${RUNS}, longest ${Math.round(Math.max(...all))} (limit ${LIMIT})`)
    if (middle > LIMIT) code = 1
  } finally { await app.kill().catch(() => {}); R.cleanup(userData, app.socket) }
  process.exit(code)
})().catch((e) => { console.error(e); process.exit(2) })
