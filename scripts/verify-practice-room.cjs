'use strict'
/* Run with: node scripts/verify-practice-room.cjs
   M1004. The practice room (src/web/try). Its agents know what they are asked
   by the words of the runner's own orders, so those orders are built here by
   the app's code and carried out for every story. What goes wrong silently: an
   order is reworded, and the practice agent answers "I have read that" for ever. */
const { buildSync } = require('esbuild')
const { readdirSync, readFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/practice-room.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export { createPractice } from './src/web/try/practice'
    export { GOALS, IDEAS, goalFor } from './src/web/try/stories'
    export { historyOf, typedBy } from './src/renderer/one/proof/history'
    export { readQuestion } from './src/shared/answers'
    export * from './src/renderer/one/room/words'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const M = require(out)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const said = (turns) => turns.filter((t) => t.role === 'assistant').flatMap((t) => t.blocks.filter((b) => b.type === 'text').map((b) => b.text)).pop() ?? ''

function world() {
  let clock = 1_800_000_000_000
  const p = M.createPractice({ home: '/practice', pace: 0.0005, now: () => (clock += 40) }), d = p.doors
  const ends = new Map()
  d.agentSession.onEvent((e) => { if (e.type === 'result') ends.set(e.id, (ends.get(e.id) ?? 0) + 1) })
  const until = async (f, what) => { for (let i = 0; i < 2000; i += 1) { if (await f()) return; await sleep(2) } throw new Error(`never: ${what}`) }
  /** Tell one agent one order, and wait for the end of its turn. Every permission is given. */
  const tell = async (panel, cwd, text) => {
    await d.agentSession.create({ id: panel, cwd, backend: 'claude' })
    const before = ends.get(panel) ?? 0
    let asked = 0
    await d.agentSession.send(panel, text)
    await until(async () => {
      const s = (await d.agentSession.list()).find((x) => x.id === panel)
      if (s.pending.length > 0 && await d.agentSession.answer({ id: panel, requestId: s.pending[0].requestId, answer: { allow: true } })) asked += 1
      return (ends.get(panel) ?? 0) > before
    }, `the end of a turn told "${text.slice(0, 40)}"`)
    await sleep(1)
    return { asked, words: said((await d.agentSession.transcript(panel)).turns) }
  }
  const check = async (id, cwd) => {
    await d.watcher.create({ id, cwd })
    await d.watcher.run(id)
    let r
    await until(async () => { r = (await d.watcher.list()).find((x) => x.id === id); return r.status !== 'running' }, 'the end of a check')
    return r
  }
  return { d, tell, check, until, canvas: p.canvas }
}

/** The slider on the proof: what was typed leads to what each commit holds, with nothing in between that nobody recorded. */
async function playedBack(d, lane, agents, holds) {
  const h = await d.lane.history({ base: 'c0ffee0', lane, edited: [] }), typed = []
  for (const p of agents) for (const t of (await d.agentSession.transcript(p)).turns) for (const b of t.blocks) if (b.type === 'tool_use') for (const e of M.typedBy(b.name, b.input, '')) typed.push({ at: t.at, ...e })
  const played = h.kind === 'read' ? M.historyOf(h, typed.sort((x, y) => x.at - y.at), (p) => p.slice(lane.length + 1)) : null, last = (played?.moments.length ?? 0) - 1
  const lost = (played?.paths ?? []).filter((p) => played.moments.some((_, n) => 'not' in (played.stood(p, n) ?? {})) || played.stood(p, last) === null)
  return typed.length === 0 || played === null || played.holes.length > 0 || lost.length > 0 || !played.paths.includes(holds) ? [`history: ${JSON.stringify([h.kind, played?.holes, lost])}`] : []
}

async function story(goal, s, i) {
  const w = world(), itemId = `draft-${s.id}`, seen = []
  const planned = await w.d.lead.plan({ goal })
  if (!planned.plan.tasks.some((t) => t.title.toLowerCase() === s.title.toLowerCase() && t.title.isWellFormed())) seen.push(`plan: ${JSON.stringify(planned.plan.tasks.map((t) => t.title))}`)
  const lane = await w.d.board.lane({ itemId, chatPanelId: 'a' })
  if (lane.kind !== 'lane') return [`no folder: ${lane.reason}`]
  const task = { id: itemId, title: s.title, checks: ['npm test'] }, ref = (n) => M.refOf(itemId, n), base = 'c0ffee0'
  const built = await w.tell('a', lane.path, M.buildOrder(task, ref(1)))
  if ((await w.d.board.laneStatus({ path: lane.path })).ahead !== 1) seen.push('the build was not committed')
  if (built.asked !== (s.asks === undefined ? 0 : 1)) seen.push(`asked ${built.asked} times`)
  let judged = await w.tell('b', lane.path, M.breakOrder(task, base, null, ref(2)))
  let v = M.verdictIn(judged.words, 'breaking')
  if (v?.good !== (s.broken === undefined)) seen.push(`first break: ${JSON.stringify(v)}`)
  if (s.broken !== undefined) {
    if ((await w.check(`k${i}`, lane.path)).exitCode !== 1) seen.push('the check passed with the fault in it')
    await w.tell('a', lane.path, M.fixOrder(task, { findings: v?.findings ?? [] }, false, ref(3)))
    judged = await w.tell('b', lane.path, M.breakOrder(task, base, null, ref(4)))
    v = M.verdictIn(judged.words, 'breaking')
    if (v?.good !== true) seen.push(`second break: ${JSON.stringify(v)}`)
  }
  const checked = await w.check(`k${i}`, lane.path), here = await w.d.review.identity({ root: lane.path, base: checked.tested?.base ?? '' })
  if (checked.exitCode !== 0 || checked.tested?.content !== here?.content) seen.push(`check at the end: ${JSON.stringify([checked, here])}`)
  for (const [stage, order] of [['reading', M.readOrder(task, base, null, ref(5))], ['breaking', M.askVerdict('breaking', ref(6))], ['reading', M.askVerdict('reading', ref(7))], ['breaking', M.askTidy('breaking', ref(8))], ['reading', M.askTidy('reading', ref(9))]]) {
    const answer = M.verdictIn((await w.tell('c', lane.path, order)).words, stage)
    if (answer?.good !== true) seen.push(`${stage} "${order.slice(0, 30)}": ${JSON.stringify(answer)}`)
  }
  await w.tell('a', lane.path, M.fixOrder(task, { findings: ['Say it more simply'] }, true, ref(10)))
  if (!(await w.d.review.at({ repoRoot: lane.path, baselineSha: checked.tested?.base ?? '' })).files?.some((f) => f.path === 'docs/changes.md')) seen.push('what a person asked for changed nothing')
  const ready = await w.d.lane.merge({ lane: lane.path, dryRun: true }), merged = await w.d.lane.merge({ lane: lane.path, expectHead: ready.head })
  if (ready.kind !== 'ready' || merged.kind !== 'merged') seen.push(`merge: ${ready.kind}, ${merged.kind}`)
  seen.push(...await playedBack(w.d, lane.path, ['a', 'b', 'c'], 'docs/changes.md'))
  return seen
}

void (async () => {
  try {
    const goals = [...M.IDEAS, 'Search should find a recipe by its ingredients', 'Make the recipe photos load faster', 'Something nobody wrote a story for', '???', `${'a'.repeat(69)}\u{1F373}\u{1F373}`]
    const wrong = []
    let n = 0
    for (const goal of goals) for (const s of M.goalFor(goal).stories) { n += 1; for (const x of await story(goal, s, n)) wrong.push(`${s.id}: ${x}`) }
    ok('practice.orders.1 every story is built, broken, fixed, read, sent back and merged by the runner\'s own orders', n >= 7 && wrong.length === 0, `${n} stories; ${wrong.slice(0, 6).join('; ')}`)

    const w = world(), rooms = await w.d.room.list(), items = w.canvas({ workItems: [] }).workItems
    ok('practice.seed.1 it opens with two staffed rooms, each task on the canvas, one deciding by itself and one asking', rooms.length === 2 && rooms.every((r) => r.team.length === 3 && r.plan.length > 0 && r.plan.every((p) => items.some((i) => i.id === p.itemId))) && rooms[0].rule === 'go' && rooms[1].rule === 'ask', JSON.stringify(rooms.map((r) => [r.rule, r.team.length, r.plan])))

    // Taken over in the middle of a turn: it stops at once, does nothing while a person has it, and goes on when handed back.
    const slow = M.createPractice({ home: '/practice', pace: 0.02 }).doors
    await slow.lead.plan({ goal: M.IDEAS[0] })
    const s = M.goalFor(M.IDEAS[0]).stories[0], lane = await slow.board.lane({ itemId: `d-${s.id}`, chatPanelId: 'a' })
    await slow.agentSession.create({ id: 'a', cwd: lane.path })
    await slow.agentSession.send('a', M.buildOrder({ id: 'x', title: s.title }, M.refOf('x', 1)))
    await sleep(30)
    const have = await slow.agentSession.takeOver('a')
    await sleep(20)
    const at = (await slow.agentSession.transcript('a')).turns.length, status = (await slow.agentSession.list())[0].status
    await sleep(120)
    const still = (await slow.agentSession.transcript('a')).turns.length, ahead = async () => (await slow.board.laneStatus({ path: lane.path })).ahead
    const before = await ahead(), back = await slow.agentSession.handBack('a')
    for (let i = 0; i < 1500 && await ahead() === 0; i += 1) await sleep(4)
    ok('practice.hands.1 an agent taken over stops, waits, and finishes when it is handed back', have?.state === 'yours' && status === 'ready' && still === at && before === 0 && back?.told === true && await ahead() === 1, JSON.stringify([have, status, at, still, before, back, await ahead()]))

    // The one that breaks things, taken over at every step: it never answers "held" while its own test fails.
    const lost = [], brokenStory = M.goalFor(M.IDEAS[0]).stories.find((x) => x.broken !== undefined) ?? M.goalFor('Something else').stories[0]
    const goal = M.goalFor(M.IDEAS[0]).stories.includes(brokenStory) ? M.IDEAS[0] : 'Something else'
    for (let wait = 5; wait <= 200; wait += 15) {
      const x = M.createPractice({ home: '/practice', pace: 0.01 }).doors
      let ended = 0
      x.agentSession.onEvent((e) => { if (e.id === 'b' && e.type === 'result' && !e.interrupted) ended += 1 })
      await x.lead.plan({ goal })
      const there = await x.board.lane({ itemId: `d-${brokenStory.id}`, chatPanelId: 'a' })
      await x.agentSession.create({ id: 'b', cwd: there.path })
      await x.agentSession.send('b', M.breakOrder({ id: 'x', title: brokenStory.title }, 'c0ffee0', null, M.refOf('x', 2)))
      await sleep(wait)
      await x.agentSession.takeOver('b')
      await sleep(5)
      const told = await x.agentSession.send('b', 'And then this'), queued = (await x.agentSession.list())[0].queued, had = ended
      const given = await x.agentSession.handBack('b')
      for (let i = 0; i < 1500 && ended < had + (had === 0 ? 2 : 1); i += 1) await sleep(4)
      const answers = (await x.agentSession.transcript('b')).turns.filter((t) => t.role === 'assistant').flatMap((t) => t.blocks.map((b) => b.text ?? ''))
      if (told !== 'queued' || queued !== 1 || given.waited !== 1 || answers.some((t) => t.includes('"held"')) || !answers.some((t) => t.includes('"broken"'))) lost.push([wait, told, queued, given, answers.slice(-2)])
    }
    ok('practice.hands.2 one that breaks things, taken over at any step, still reports what it found; what is sent meanwhile waits', lost.length === 0, JSON.stringify(lost).slice(0, 700))

    const cut = []
    for (const nth of [1, 2]) {
      const x = world().d, one = M.goalFor(M.IDEAS[0]).stories[0]
      await x.lead.plan({ goal: M.IDEAS[0] })
      const at2 = await x.board.lane({ itemId: `e-${one.id}`, chatPanelId: 'a' })
      await x.agentSession.create({ id: 'a', cwd: at2.path })
      let edits = 0, held = null
      x.agentSession.onEvent((e) => { if (held === null && e.type === 'turn' && e.turn.blocks.some((b) => b.type === 'tool_result' && /^(Wrote|Changed)/.test(b.content)) && (edits += 1) === nth) held = x.agentSession.takeOver('a') })
      await x.agentSession.send('a', M.buildOrder({ id: 'x', title: one.title }, M.refOf('x', 1)))
      for (let i = 0; i < 1500 && held === null; i += 1) await sleep(2)
      await sleep(10)
      cut.push(...await playedBack(x, at2.path, ['a'], one.builds[0].path))
      await x.agentSession.handBack('a')
      for (let i = 0; i < 1500 && (await x.board.laneStatus({ path: at2.path })).ahead === 0; i += 1) await sleep(2)
      cut.push(...await playedBack(x, at2.path, ['a'], one.builds[0].path), ...((await x.board.laneStatus({ path: at2.path })).ahead === 1 ? [] : ['it never went on']))
    }
    ok('practice.hands.3 one taken over right after an edit has made that edit, and the slider shows no hole then or later', cut.length === 0, cut.join('; '))

    const other = ['Find out why login fails', 'Make sign-in faster', 'Use more color on the home page', 'Download the logs'].map((g) => M.goalFor(g))
    ok('practice.words.1 a sentence no story fits says so in its plan, and two of them are two tasks', other.every((g) => /not what you asked for/.test(g.why)) && new Set(other.map((g) => g.stories[0].id)).size === 4)
  } catch (e) { ok('practice.run.1 the check itself ran', false, e.stack) }

  try {
    const { d } = world()
    const files = readdirSync(join(ROOT, 'src/renderer/one'), { recursive: true }).filter((f) => /\.tsx?$/.test(f)), missing = new Set()
    for (const f of files) {
      const text = readFileSync(join(ROOT, 'src/renderer/one', f), 'utf8')
      const used = [...text.matchAll(/window\.canvas\.(\w+)\??\.(\w+)/g)].map(([, area, door]) => [area, door])
      for (const [, names, area] of text.matchAll(/\{([^{}]+)\} = window\.canvas\.(\w+)/g)) for (const n of names.split(',')) used.push([area, n.split(':')[0].trim()])
      for (const [area, door] of used) if (d[area] !== undefined && typeof d[area][door] !== 'function') missing.add(`${area}.${door}`)
    }
    ok('practice.doors.1 where the practice room plays a part of the app, it plays every door the new window names there', files.length > 40 && missing.size === 0, [...missing].join(' '))
    const answer = await d.lead.answer({ question: 'How is the export going?', facts: [] })
    const offered = [...answer.missing.matchAll(/“([^”]+)”/g)].map(([, q]) => M.readQuestion(q, [], { at: Date.now() }).kind)
    ok('practice.answer.1 a question only a thinking lead could answer gets no made-up answer, and the ones it offers instead are answered from the record', answer.kind === 'judged' && answer.say.length === 0 && /follow a script/.test(answer.missing) && offered.length === 3 && offered.every((k) => k === 'known'), JSON.stringify({ answer, offered }))
    await d.agentSession.create({ id: 'waits', cwd: '/practice', backend: 'claude' })
    for (const text of ['one', 'two', 'three']) await d.agentSession.send('waits', text)
    const gone = await d.agentSession.cancelQueued('waits'), stopped = await d.agentSession.interrupt('waits')
    await sleep(60)
    const told = (await d.agentSession.transcript('waits')).turns.filter((t) => t.role === 'user').length, after = (await d.agentSession.list()).find((x) => x.id === 'waits')
    ok('practice.stop.1 what waited behind a stopped turn is let go, and does not start after it', gone === 2 && stopped && told === 1 && after.queued === 0 && after.status === 'ready', JSON.stringify({ gone, stopped, told, after }))
  } catch (e) { ok('practice.answer.0 the check itself ran', false, e.stack) }

  const demo = readdirSync(join(ROOT, 'src/web')).filter((f) => /\.(tsx?|html)$/.test(f))
  const vite = readFileSync(join(ROOT, 'vite.web.config.ts'), 'utf8'), pages = readFileSync(join(ROOT, '.github/workflows/pages.yml'), 'utf8')
  ok('practice.site.1 the website never carries the practice room', /TC_TRY === '1'/.test(vite) && !/TC_TRY/.test(pages) && demo.every((f) => !/['"][^'"]*\/try\//.test(readFileSync(join(ROOT, 'src/web', f), 'utf8'))), demo.join(' '))
  const install = readFileSync(join(ROOT, 'src/web/try/install.ts'), 'utf8')
  ok('practice.ideas.1 the idea buttons look for a box the window still has', install.includes("'.one .lead textarea'") && /className="lead/.test(readFileSync(join(ROOT, 'src/renderer/one/lead/index.tsx'), 'utf8')) && /<PromptBar/.test(readFileSync(join(ROOT, 'src/renderer/one/lead/index.tsx'), 'utf8')) && /<textarea/.test(readFileSync(join(ROOT, 'src/renderer/eight/PromptBar.tsx'), 'utf8')))
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length}/${results.length} passed`)
  process.exit(bad.length === 0 ? 0 : 1)
})()
