/* Run with: node scripts/verify-goal-team.cjs
   M903–M905. Say the goal, the canvas staffs it: the planner's answer read as
   a DRAFT, the one normaliser's rules, the words-only fallback, the team run's
   moves and pauses, the fix step, the record's round trip, main's planner run
   over a fake runner, the door, and the plan page's markup.

   Plain node. Every check here guards a failure that is SILENT in a running
   app: a draft that starts something, a run that spends past a failed check
   or starts a check twice, a high-risk command that would run on its own, a
   run mark lost on relaunch, a planner handed a tool. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { readFileSync, mkdtempSync, writeFileSync, mkdirSync } = require('node:fs')
const { homedir, tmpdir } = require('node:os')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const alias = { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }

const load = (entry, out, jsx) => {
  try {
    buildSync({
      entryPoints: [join(ROOT, entry)], outfile: join(ROOT, 'out/verify', out), bundle: true, platform: 'node', format: 'cjs',
      ...(jsx ? { jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'] } : {}), alias,
      loader: { '.css': 'empty', '.svg': 'text' }
    })
    return { mod: require(join(ROOT, 'out/verify', out)) }
  } catch (error) { return { error: error.message } }
}
const check = (loaded, id, test) => {
  if (loaded.error !== undefined) { ok(id, false, loaded.error); return }
  try { const r = test(loaded.mod); ok(id, r.pass, JSON.stringify(r.detail)) } catch (error) { ok(id, false, error.message) }
}
const src = (p) => readFileSync(join(ROOT, p), 'utf8')

const G = load('src/shared/goal-team.ts', 'goal-team.cjs')
const P = load('src/shared/task-plan.ts', 'goal-team-plan.cjs')

const envelope = (structured) => JSON.stringify({ type: 'result', is_error: false, structured_output: structured })
const answer = {
  summary: 'Split API and UI, then test.',
  steps: [
    { id: 'api', title: 'Add the export endpoint', kind: 'agent', role: 'backend agent', dependsOn: [], expected: 'GET /export.csv', owner: 'c9', startedAt: 5 },
    { id: 'ui', title: 'Add the button', kind: 'agent', role: 'frontend agent', dependsOn: [], expected: 'A button' },
    { id: 'tests', title: 'Write tests', kind: 'agent', role: 'test agent', dependsOn: ['api', 'ui'], expected: 'Tests' },
    { id: 'check', title: 'Run tests', kind: 'check', role: 'check', dependsOn: ['tests'], expected: 'passes', command: 'npm test' },
    { id: 'review', title: 'Review', kind: 'review', role: 'you', dependsOn: ['check'], expected: 'Read it' }
  ]
}

check(G, 'gt.parse.1 a planner answer is a DRAFT: goal kept, review last, nothing owned or started', (m) => {
  const r = m.parseTeamReply(envelope(answer), { goal: 'CSV export', now: 100 })
  const last = r.plan?.steps[r.plan.steps.length - 1]
  const anyOwned = r.plan?.steps.some((s) => s.owner !== undefined || s.startedAt !== undefined)
  return { pass: r.kind === 'team' && r.plan.draft === true && r.plan.run === undefined && r.plan.goal === 'CSV export' && last.kind === 'review' && last.dependsOn.includes('check') && !anyOwned, detail: r }
})

check(G, 'gt.parse.2 an error envelope and a non-plan are refusals by name', (m) => {
  const a = m.parseTeamReply(JSON.stringify({ type: 'result', is_error: true, result: 'auth' }), { goal: 'x', now: 0 })
  const b = m.parseTeamReply('not json', { goal: 'x', now: 0 })
  return { pass: a.kind === 'refused' && /auth/.test(a.reason) && b.kind === 'refused', detail: [a, b] }
})

check(G, 'gt.norm.1 more than the agent cap is cut, named, and nothing waits on a cut step', (m) => {
  const steps = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `a${n}`, title: `Agent ${n}`, kind: 'agent', role: 'agent', dependsOn: n === 6 ? [] : [], expected: 'x' }))
  steps.push({ id: 'c', title: 'Check', kind: 'check', role: 'check', dependsOn: ['a5', 'a6', 'a1'], expected: 'x', command: 'npm test' })
  const r = m.normalizeTeam(steps, { goal: 'g', now: 0 })
  const agents = r.plan.steps.filter((s) => s.kind === 'agent')
  const c = r.plan.steps.find((s) => s.id === 'c')
  return { pass: r.kind === 'team' && agents.length === m.TEAM_AGENTS_MAX && r.dropped.some((d) => /at most/.test(d)) && c.dependsOn.join() === 'a1', detail: { agents: agents.length, deps: c.dependsOn, dropped: r.dropped } }
})

check(G, 'gt.norm.2 a high-risk check command never survives; the task\'s own check takes its place', (m) => {
  const steps = [
    { id: 'a', title: 'Do it', kind: 'agent', role: 'agent', dependsOn: [], expected: 'x' },
    { id: 'c', title: 'Check', kind: 'check', role: 'check', dependsOn: ['a'], expected: 'x', command: 'npm test && git push --force' }
  ]
  const r = m.normalizeTeam(steps, { goal: 'g', check: 'npm run typecheck', now: 0 })
  const c = r.plan.steps.find((s) => s.id === 'c')
  const bare = m.normalizeTeam(steps, { goal: 'g', now: 0 }).plan.steps.find((s) => s.id === 'c')
  return { pass: c.command === 'npm run typecheck' && bare.command === undefined && r.dropped.some((d) => /command/.test(d)), detail: { c, bare, dropped: r.dropped } }
})

check(G, 'gt.norm.3 an answer with no agent is refused; one with no check gets the task\'s check before the review', (m) => {
  const none = m.normalizeTeam([{ id: 'r', title: 'Review', kind: 'review', role: 'you', dependsOn: [], expected: 'x' }], { goal: 'g', now: 0 })
  const r = m.normalizeTeam([{ id: 'a', title: 'Do it', kind: 'agent', role: 'agent', dependsOn: [], expected: 'x' }], { goal: 'g', check: 'npm test', now: 0 })
  const kinds = r.plan.steps.map((s) => s.kind).join(',')
  return { pass: none.kind === 'refused' && kinds === 'agent,check,review', detail: { none, kinds } }
})

check(G, 'gt.heur.1 with no planner, a listed goal drafts one builder per part, a test agent, the check and the review', (m) => {
  const listed = m.heuristicTeam({ goal: '- add the endpoint\n- add the button\n- update the docs', check: 'npm test', now: 0 })
  const single = m.heuristicTeam({ goal: 'Fix the login timeout', now: 0 })
  const ids = listed.plan.steps.map((s) => s.id).join(',')
  const tests = listed.plan.steps.find((s) => s.id === 'tests')
  return {
    pass: ids === 'build-1,build-2,build-3,tests,check,review' && tests.dependsOn.length === 3 && listed.plan.draft === true &&
      single.plan.steps.map((s) => s.id).join(',') === 'build,tests,check,review' && m.heuristicTeam({ goal: '  ', now: 0 }).kind === 'refused',
    detail: { ids, single: single.plan.steps.map((s) => s.id) }
  }
})

/* The run, over hand-made facts. */
const facts = (chats = {}, runs = []) => ({
  agentOf: (id) => chats[id],
  runOf: (command) => { const r = runs.filter((x) => x.command === command).sort((a, b) => b.at - a.at)[0]; return r === undefined ? undefined : { exitCode: r.exitCode, at: r.at } },
  review: { standing: 'none', accepted: false }
})
const draftOf = (m) => m.heuristicTeam({ goal: '- add the endpoint\n- add the button', check: 'npm test', now: 0 }).plan

if (G.error === undefined && P.error === undefined) {
  const m = G.mod
  const { planView, parseTaskPlan, withStep } = P.mod

  ok('gt.run.1 a draft moves nothing: arming is the person\'s Run', m.autopilotMoves(draftOf(m), planView(draftOf(m), facts()), { canRunChecks: true }).moves.length === 0)

  {
    const armed = m.armRun(draftOf(m), 10)
    const moves = m.autopilotMoves(armed, planView(armed, facts()), { canRunChecks: true })
    const starts = moves.moves.filter((x) => x.kind === 'start').map((x) => x.stepId).join(',')
    ok('gt.run.2 an armed team starts every ready agent and nothing that waits', starts === 'build-1,build-2' && armed.draft === undefined && armed.run.maxStarts === 5, JSON.stringify(moves))
    const capped = { ...armed, run: { ...armed.run, maxStarts: 1 } }
    const c = m.autopilotMoves(capped, planView(capped, facts()), { canRunChecks: true })
    ok('gt.run.3 the start cap pauses with a sentence after the starts it allows', c.moves.length === 1 && /most you allowed/.test(c.pause ?? ''), JSON.stringify(c))
    const resumed = m.resumeRun(m.pauseRun({ ...capped, run: { ...capped.run, starts: 1 } }, 'cap', 20))
    ok('gt.run.3b resuming at the cap allows two more and clears the pause', resumed.run.maxStarts === 3 && resumed.run.pause === undefined, JSON.stringify(resumed.run))
  }

  {
    // Both builders and the test agent finished their turns; the check ran and failed.
    let plan = m.armRun(draftOf(m), 10)
    for (const [id, owner] of [['build-1', 'c1'], ['build-2', 'c2'], ['tests', 'c3']]) plan = m.noteStart(plan, id, owner, 20)
    plan = withStep(plan, 'check', { startedAt: 40 })
    const done = (title) => ({ present: true, title, live: false, waiting: false, ended: false, lastTurn: { kind: 'ok', at: 30 } })
    const chats = { c1: done('one'), c2: done('two'), c3: { ...done('three'), lastTurn: { kind: 'ok', at: 35 } } }
    const inFlight = m.autopilotMoves(plan, planView(plan, facts(chats)), { canRunChecks: true })
    ok('gt.run.4 a check that was started and has no result yet is never run a second time', inFlight.moves.length === 0 && inFlight.pause === undefined, JSON.stringify(inFlight))
    const failedFacts = facts(chats, [{ command: 'npm test', exitCode: 1, at: 50 }])
    const failed = m.autopilotMoves(plan, planView(plan, failedFacts), { canRunChecks: true })
    ok('gt.run.5 a failed check pauses the run and names the step a fix would answer', failed.moves.length === 0 && failed.failed === 'check' && /failed/.test(failed.pause ?? ''), JSON.stringify(failed))
    const fixed = m.repairPlan(m.pauseRun(plan, failed.pause, 60), 'check')
    const fix = fixed.steps.find((s) => s.id === 'fix-check')
    const chk = fixed.steps.find((s) => s.id === 'check')
    ok('gt.run.6 "Add a fix step" puts a fixing agent in front of the check, re-arms the check and clears the pause',
      fix !== undefined && chk.dependsOn.includes('fix-check') && chk.startedAt === undefined && fixed.run.pause === undefined && fixed.run.repairs === 1 &&
      fixed.steps.indexOf(fix) === fixed.steps.indexOf(chk) - 1, JSON.stringify({ fix, chk, run: fixed.run }))
    const next = m.autopilotMoves(fixed, planView(fixed, failedFacts), { canRunChecks: true })
    ok('gt.run.7 after the fix step the run starts the fixer, not the check', next.moves.map((x) => `${x.kind}:${x.stepId}`).join() === 'start:fix-check', JSON.stringify(next))
    const passFacts = facts(chats, [{ command: 'npm test', exitCode: 0, at: 50 }])
    const finished = m.autopilotMoves(plan, planView(plan, passFacts), { canRunChecks: true })
    ok('gt.run.8 when every step but the review is finished or verified, the run is done and starts nothing for the review', finished.done === true && finished.moves.length === 0, JSON.stringify(finished))
    const noLane = m.autopilotMoves(withStep(plan, 'check', { startedAt: undefined }), planView(withStep(plan, 'check', { startedAt: undefined }), facts(chats)), { canRunChecks: false })
    ok('gt.run.9 a check with no lane to run in pauses by name instead of failing silently', /lane/.test(noLane.pause ?? ''), JSON.stringify(noLane))
    const stopped = facts({ ...chats, c1: { present: false, title: 'one', live: false, waiting: false, ended: true } })
    const s = m.autopilotMoves(plan, planView(plan, stopped), { canRunChecks: true })
    ok('gt.run.10 a stopped agent pauses the run before anything else starts', s.moves.length === 0 && /stopped/.test(s.pause ?? ''), JSON.stringify(s))

    const warnings = []
    const back = parseTaskPlan(JSON.parse(JSON.stringify(fixed)), warnings)
    const both = parseTaskPlan({ ...JSON.parse(JSON.stringify(fixed)), draft: true }, [])
    ok('gt.persist.1 the goal and the run survive the record\'s round trip; a run is never also a draft',
      back.goal === fixed.goal && back.run.repairs === 1 && back.run.armedAt === 10 && both.draft === undefined && warnings.length === 0, JSON.stringify({ back: back.run, both: both.draft }))
    const draft = parseTaskPlan(JSON.parse(JSON.stringify(draftOf(m))), [])
    ok('gt.persist.2 a draft stays a draft across a relaunch', draft.draft === true && draft.run === undefined)
  }

  ok('gt.cols.1 the team reads in the order it works', JSON.stringify(m.teamColumns(draftOf(m))) === JSON.stringify([['build-1', 'build-2'], ['tests'], ['check'], ['review']]), JSON.stringify(m.teamColumns(draftOf(m))))
}

/* Main's planner run, over a fake runner. */
const T = load('src/main/team-draft.ts', 'team-draft.cjs')
check(T, 'gt.main.1 the planner gets NO tools, the goal after `--`, and only script names and top-level names', (m) => {
  const dir = mkdtempSync(join(tmpdir(), 'tc-team-'))
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'vitest run', build: 'vite build' } }))
  writeFileSync(join(dir, '.env'), 'SECRET=1')
  mkdirSync(join(dir, 'src'))
  const ctx = m.readTeamContext(dir)
  const args = m.teamArgs('-goal')
  const toolsAt = args.indexOf('--tools')
  return {
    pass: args[toolsAt + 1] === '' && args.includes('--strict-mcp-config') && args[args.length - 2] === '--' && args[args.length - 1] === '-goal' &&
      ctx.scripts.includes('test: vitest run') && ctx.entries.includes('src') && !ctx.entries.includes('.env'),
    detail: { args: args.filter((a) => a.length < 40), ctx }
  }
})

if (T.error === undefined) {
  const spawned = []
  const fake = (out, code = 0) => (spec) => {
    spawned.push(spec)
    let data = () => {}; let exit = () => {}
    setTimeout(() => { data(out); exit({ code, signal: null }) }, 1)
    return { pid: 1, write() {}, onData: (cb) => { data = cb }, onExit: (cb) => { exit = cb }, kill() {} }
  }
  ;(async () => {
    const drafter = T.mod.createTeamDrafter({ runner: fake(envelope(answer)), command: () => 'claude', env: () => ({}), now: () => 7 })
    const empty = await drafter.draft({ goal: '   ' })
    ok('gt.main.2 an empty goal is refused before anything is spawned', empty.kind === 'refused' && spawned.length === 0, JSON.stringify(empty))
    const r = await drafter.draft({ goal: 'CSV export', cwd: '/nowhere/at/all' })
    ok('gt.main.3 a goal with no folder is still drafted, closing stdin, as a draft', r.kind === 'team' && r.plan.draft === true && spawned[0].closeStdin === true, JSON.stringify({ kind: r.kind, closeStdin: spawned[0]?.closeStdin }))
    const clone = mkdtempSync(join(tmpdir(), 'tc-clone-'))
    writeFileSync(join(clone, 'package.json'), JSON.stringify({ scripts: { test: 'vitest run' } }))
    await drafter.draft({ goal: 'CSV export', cwd: clone })
    const inClone = spawned[spawned.length - 1]
    ok('gt.main.5 the planner reads about the folder but never runs in it, so an unread clone\'s hooks and CLAUDE.md do not run',
      inClone.cwd === homedir() && inClone.args[inClone.args.length - 1].includes('vitest run'), inClone.cwd)
    const failing = T.mod.createTeamDrafter({ runner: fake('', 1), command: () => 'claude', env: () => ({}) })
    const f = await failing.draft({ goal: 'x' })
    ok('gt.main.4 a planner that fails is a refusal the page falls back from, not a throw', f.kind === 'refused', JSON.stringify(f))
    finish()
  })()
} else finish()

function finish() {
  /* The door, and the page. */
  ok('gt.door.1 team:draft is declared, bridged as goalTeam.draft, handled in main with an inert default, and wired',
    /TEAM_DRAFT: 'team:draft'/.test(src('src/shared/ipc-contract.ts')) && /goalTeam: \{\s*draft: \(req\) => ipcRenderer\.invoke\(IPC\.TEAM_DRAFT/.test(src('src/preload/index.ts')) &&
    /ipcMain\.handle\(IPC\.TEAM_DRAFT/.test(src('src/main/ipc.ts')) && /team = INERT_TEAM/.test(src('src/main/ipc.ts')) && /team: createTeamDrafterWiring\(state\)/.test(src('src/main/index.ts')))
  ok('gt.door.2 the run is mounted with the always-mounted pages, and only the run sends a brief',
    /useTeamAutopilot\(\{/.test(src('src/renderer/canvas/CenterPages.tsx')) && /agentSession\.send\(/.test(src('src/renderer/focus/useTeamAutopilot.ts')) && !/agentSession\.send\(/.test(src('src/renderer/focus/FocusPlan.tsx')))

  const F = load('src/renderer/focus/FocusPlan.tsx', 'goal-team-focus.cjs', true)
  check(F, 'gt.ui.1 an empty plan offers the goal box; a draft shows the team, Run and what Run may spend', (m) => {
    const base = { itemId: 'w1', title: 'CSV export', chats: [], runs: [], review: { standing: 'none', accepted: false }, onPatchPlan() {}, onShowAgent() {}, onReview() {} }
    const empty = renderToStaticMarkup(createElement(m.FocusPlan, base))
    const plan = G.mod.heuristicTeam({ goal: '- add part a\n- add part b', check: 'npm test', now: 0 }).plan
    const draft = renderToStaticMarkup(createElement(m.FocusPlan, { ...base, plan }))
    const running = renderToStaticMarkup(createElement(m.FocusPlan, { ...base, plan: G.mod.pauseRun(G.mod.armRun(plan, 1), 'Run tests failed.', 2) }))
    return {
      pass: /data-plan-goal-draft/.test(empty) && /data-plan-team="4"/.test(draft) && /Add part a/.test(draft) && /data-plan-run-start/.test(draft) && /up to 5 agents/.test(draft) &&
        /data-plan-run-bar="paused"/.test(running) && /data-plan-run-resume/.test(running) && !/data-plan-run-start/.test(running),
      detail: { empty: empty.slice(0, 160), draft: draft.slice(0, 200) }
    }
  })

  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
  if (results.some((r) => !r.pass)) process.exitCode = 1
}
