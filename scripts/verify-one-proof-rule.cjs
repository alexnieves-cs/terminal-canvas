/* Run with: node scripts/verify-one-proof-rule.cjs
   M1140. A room's rule lands finished work with nobody looking. Every scene is
   a real repository, a real lane, a real run watched by main and the real
   wiring; only the saved layout and the transcripts are made up. Each refusal
   is asked for its own reason, because a scene that is refused by accident
   proves nothing. */
const { buildSync } = require('esbuild')
const { execFileSync, execFile } = require('node:child_process')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-proof-rule.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/rooms'
    export { receiptOf } from './src/shared/receipt'
    export { parseUse, roomWords, useOf } from './src/shared/accept-rules'
    export { watcherArgv } from './src/shared/task-flow'
    export { roomRequests } from './src/main/room-work'
    export { createAgentTranscriptLog } from './src/main/agent-transcript-log'
    export { parseAcpLine, freshAcpState } from './src/shared/acp-transcript'
    export { parseCodexAppLine, freshCodexAppState } from './src/shared/codex-app-transcript'
    export { createLaneCompany } from './src/main/lane-company'
    export { createAcceptRulesWiring } from './src/main/bootstrap/accept-rules-wiring'
    export { createReviewEngine } from './src/main/review-engine'
    export { createReviewCommitter } from './src/main/review-commit'
    export { createLaneMerger } from './src/main/lane-merge'
    export { createWatchRunner } from './src/main/watch-runner'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'node-pty'], alias: { '@shared': join(ROOT, 'src/shared') }
})
const T = require(out)
const say = (x) => JSON.stringify(x)
const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }
const gitRun = (args, opts = {}) => new Promise((done) => execFile('git', args, { env: { ...process.env, ...(opts.env ?? {}) }, encoding: opts.encoding ?? 'utf8', maxBuffer: 1 << 26 }, (error, stdout, stderr) => done({ ok: error === null, stdout: String(stdout), stderr: String(stderr) })))
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'tc-one-proof-')))
const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const put = (dir, file, text) => { fs.mkdirSync(join(dir, file, '..'), { recursive: true }); fs.writeFileSync(join(dir, file), text) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CHECK = 'test -f src/a.ts'
const turn = (...blocks) => ({ id: 'x', role: 'assistant', at: 1, blocks })
const bash = (command) => turn({ type: 'tool_use', id: 'u', name: 'Bash', input: { command } })
let made = 0

/** One repository, with as many lanes as there are pieces of work. */
function repo() {
  const root = join(base, `r${(made += 1)}`)
  fs.mkdirSync(root)
  g(root, 'init', '-q', '-b', 'main'); g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@example.invalid')
  put(root, 'src/a.ts', 'let a = 1\n'); put(root, 'src/b.ts', 'let b = 1\n'); g(root, 'add', '-A'); g(root, 'commit', '-qm', 'first')
  return root
}

/** A piece of work in a lane: built by p1, tried by p2, read by p3, its run watched by main. */
async function piece(world, id, o = {}) {
  const { root, engine, runner } = world
  const lane = join(base, `l${made}-${id}`)
  g(root, 'worktree', 'add', '-q', '-b', `task-${made}-${id}`, lane)
  if (o.edit) o.edit(lane, root); else put(lane, `src/${id}.ts`, `let ${id} = 2\n`)
  if (o.commit) { g(lane, 'add', '-A'); g(lane, 'commit', '-qm', 'work') }
  const p = { id, lane, check: o.check ?? CHECK }
  p.prove = async (n = '') => {
    await wait(80)
    const w = `w-${id}${n}`
    runner.add({ id: w, cwd: lane, trigger: { kind: 'manual' }, ...T.watcherArgv(p.check) }); runner.fire(w)
    for (let i = 0; i < 200 && runner.stateOf(w).tested === undefined; i += 1) await wait(20)
    p.change = await engine.identityOf(lane, g(lane, 'merge-base', 'HEAD', g(root, 'rev-parse', 'HEAD')))
    const s = runner.stateOf(w)
    p.run = { key: `watcher:${w}:${s.startedAt}`, panelId: w, command: p.check, exitCode: s.exitCode ?? 1, startedAt: s.startedAt, at: s.endedAt, tested: s.tested, change: p.change }
    p.receipt = T.receiptOf({ item: { id, title: id }, handoff: { state: 'ready', standing: 'none', changes: { files: 1, added: 1, removed: 0, signature: 's', identity: p.change } }, checks: [{ key: p.run.key, source: 'watcher', panelId: w, command: p.check, context: { cwd: lane }, observed: 'passed', outcome: p.run.exitCode === 0 ? 'passed' : 'failed', exitCode: p.run.exitCode, at: s.endedAt, tested: p.change }] })
  }
  await p.prove()
  const at = p.run.startedAt - 20
  const who = (n) => ({ agent: `p:${id}${n}`, panelId: `${id}${n}` })
  // How far it got. The default is the whole way.
  const steps = [
    { kind: 'assigned', at: at - 5, by: 'lead', ...who(1) }, { kind: 'built', at: at - 4, change: p.change, ...who(1) },
    { kind: 'assigned', at: at - 3, by: 'lead', ...who(2) }, { kind: 'held', at: p.run.at, change: p.change, checks: [p.run], required: [p.check], ...who(2) },
    { kind: 'assigned', at: p.run.at + 1, by: 'lead', ...who(3) }, { kind: 'read', at: p.run.at + 2, change: p.change, clean: true, said: 'reads well', ...who(3) }
  ]
  p.events = steps.slice(0, o.steps ?? steps.length)
  p.item = { id, title: `Piece ${id}`, source: 'typed', state: 'doing', createdAt: 1, updatedAt: 1, panelId: `${id}1`, worktreeId: `wt-${id}`, checks: [p.check], ...(o.item ?? {}) }
  return p
}

function world(o = {}) {
  const root = repo()
  const n = made
  const engine = T.createReviewEngine({ run: gitRun, baselineOf: () => undefined, peersInRepo: () => 0 })
  const runner = T.createWatchRunner({
    now: () => Date.now(), ledger: { append() {} }, onState() {}, identityOf: (cwd) => engine.identityAtHead(cwd),
    spawn: (spec, h) => { const c = execFile(spec.command, [...spec.args], { cwd: spec.cwd }, () => {}); c.on('exit', (code, sig) => h.onExit(code, sig)); return { kill() {} } }
  })
  const w = { root, data: join(base, `ud${n}`), engine, runner, pieces: [], rule: 'go', turns: {}, agents: [], lab: true, ...o }
  const merger = T.createLaneMerger({ run: gitRun, commonRootOf: (p) => engine.commonRootOf(p) })
  const commit = T.createReviewCommitter({ run: gitRun, tempIndexPath: () => join(base, `index-${n}-${Math.random()}`), removeTempIndex: (p) => fs.rmSync(p, { force: true }), identityOf: (r, b) => engine.identityOf(r, b) })
  const company = T.createLaneCompany({ file: join(base, `company${n}.json`), real: (p) => p, exists: fs.existsSync })
  w.company = company
  w.room = () => {
    const seat = (p) => p.events.flatMap((e) => (e.agent ? [{ agentId: e.agent, panelId: e.panelId }] : []))
    return {
      id: 'room', name: 'Checkout', goal: 'g', rule: w.rule, team: w.pieces.flatMap(seat).filter((s, i, all) => all.findIndex((x) => x.agentId === s.agentId) === i),
      plan: w.pieces.map((p) => ({ itemId: p.id })), handovers: w.pieces.map((p) => must(T.applyAll(p.id, p.events))), memory: [], moves: [], createdAt: 1, rev: 1, ...(w.reviewed === false ? { reviewed: false } : {})
    }
  }
  w.rules = T.createAcceptRulesWiring({ agents: { list: () => w.agents }, watchRunner: runner, window: null }, {
    reviewEngine: engine, gitRunner: gitRun, reviewCommit: commit, laneCompany: company,
    agentTranscripts: { read: (id) => w.turns[id] ?? { turns: [bash('npm test')] } },
    layoutStore: {
      getSetting: (id) => (id === 'labs.oneZoom' ? w.lab : undefined),
      current: () => ({ workspaces: [{ panels: w.pieces.flatMap((p) => [1, 2, 3].map((k) => ({ id: `${p.id}${k}`, kind: 'chat', chat: { cwd: p.lane, sessionId: 's', ...(w.backends?.[`${p.id}${k}`] ? { backend: w.backends[`${p.id}${k}`] } : {}) } }))), workItems: w.pieces.map((p) => p.item), rooms: w.noRoom ? [] : [w.room()] }], worktrees: w.pieces.map((p) => ({ id: `wt-${p.id}`, path: p.lane })) }),
      baselineIds: () => w.pieces.flatMap((p) => [1, 2, 3].map((k) => `${p.id}${k}`)), baseline: (id) => ({ root: w.pieces.find((p) => id.startsWith(p.id))?.lane })
    }
  }, join(base, `ud${n}`), async (q, guard) => {
    if (q.dryRun) return merger(q)
    if (w.beforeMerge) await w.beforeMerge(w)
    const no = guard ? await guard() : null
    return no !== null ? { kind: 'refused', reason: no } : merger(q)
  })
  w.ask = (p, more = {}) => w.rules.consider({ itemId: p.id, receipt: p.receipt, room: true, ...more })
  w.merges = () => g(root, 'log', '--merges', '--format=%s').split('\n').filter(Boolean)
  return w
}
T.applyAll = (itemId, events) => events.reduce((r, e) => (r.ok ? T.applyEvent(r.value, e) : r), { ok: true, value: { itemId, events: [] } })

/** One piece in one room. `late` runs after everything is ready and before main is asked. */
async function one({ world: ow, late, ask, ...o } = {}) {
  const w = world(ow)
  const p = await piece(w, 'b', o)
  w.pieces.push(p)
  if (late) await late(w, p)
  const answer = await w.ask(p, ask)
  return { w, p, answer, landed: w.merges().length > 0 || w.rules.read().uses.length > 0 }
}

async function main() {
  const [went, committed, risky, plain] = await Promise.all([
    one(), one({ commit: true }),
    one({ world: { turns: { b1: { turns: [bash('rm -rf build')] } } } }),
    one({ world: { rule: 'ask-risky' } })
  ])
  const use = went.w.rules.read().uses[0]
  ok('one-proof.rule.1 work that was built, tried and read lands by the room\'s rule, uncommitted or committed, past the agents that did it in the same folder', went.answer.kind === 'accepted' && g(went.w.root, 'show', 'HEAD:src/b.ts') === 'let b = 2' && committed.answer.kind === 'accepted', say([went.answer.reason, committed.answer.reason]))
  ok('one-proof.rule.2 the use says which room, which rule, the risk it saw, the exact change and the merge', use?.room?.id === 'room' && use.room.rule === 'go' && use.room.risk === 'medium' && use.room.change.content === went.p.change.content && use.sha === g(went.w.root, 'rev-parse', 'HEAD') && /Checkout is set to "Go ahead"/.test(use.words) && /room's rule/.test(went.w.merges()[0]), say(use?.room))
  ok('one-proof.rule.3 the room takes that use as its own accept, and says no step was left out', (() => {
    const r = T.recordHandover(went.w.room(), 'b', { kind: 'accepted', at: use.at, by: 'rule', rule: use.room.rule, risk: use.room.risk, change: use.room.change, merged: { into: use.into, sha: use.sha, at: use.at } }, [])
    return r.ok && T.handoverState(r.value.handovers[0]).accepted?.skipped.length === 0
  })(), '')
  ok('one-proof.rule.4 "Go ahead" lands risky work and writes the risk down; "Ask if risky" lands work with nothing risky in it', risky.answer.kind === 'accepted' && risky.answer.use.room.risk === 'high' && plain.answer.kind === 'accepted' && plain.answer.use.room.rule === 'ask-risky', say([risky.answer, plain.answer.reason]))
  const back = T.parseUse(JSON.parse(JSON.stringify(use)))
  const spoiled = T.parseUse({ ...use, room: { ...use.room, rule: 'ask' } })
  ok('one-proof.rule.5 a use read back keeps its room, and a room that cannot be read costs the use nothing else', say(back) === say(use) && spoiled !== null && spoiled.room === undefined && spoiled.sha === use.sha, say(spoiled?.room))

  const RISKY = { rule: 'ask-risky' }
  // A real log, its second line cut short the way a crash leaves it.
  const logs = join(base, 'logs'), log1 = T.createAgentTranscriptLog({ dir: logs })
  for (const [id, c] of [['1', 'ls'], ['2', 'rm -rf build']]) log1.appendTurn('b1', { id, role: 'assistant', at: 1, blocks: [{ type: 'tool_use', id, name: 'Bash', input: { command: c } }] })
  const whole = log1.read('b1'), kept = fs.readdirSync(logs).map((f) => join(logs, f))[0]
  fs.writeFileSync(kept, fs.readFileSync(kept, 'utf8').trimEnd().slice(0, -9))
  const torn = log1.read('b1')
  ok('one-proof.rule.11 a line of a conversation that was cut off is counted, and a whole one counts none', whole.turns.length === 2 && whole.damaged === undefined && torn.turns.length === 1 && torn.damaged === 1, say([whole, torn]))
  const blocks = (r) => r.events.flatMap((e) => e.blocks ?? [])
  const titled = blocks(T.parseAcpLine(JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 's', update: { sessionUpdate: 'tool_call', toolCallId: '1', title: 'rm -rf /home/me', kind: 'execute', status: 'pending' } } }), T.freshAcpState()))
  const helped = blocks(T.parseCodexAppLine(JSON.stringify({ method: 'item/started', params: { threadId: 't', turnId: 'n', item: { type: 'collabAgentToolCall', id: 'c', tool: 'spawnAgent', prompt: 'delete it' } } }), T.freshCodexAppState()))
  if (titled.length === 0 || helped.length === 0) throw new Error('the two agents recorded nothing at all, so those scenes would prove nothing')
  const refused = {
    'the room asks': [{ world: { rule: 'ask' } }, null],
    'the switch is off': [{ world: { lab: false } }, null],
    'no room has it': [{ world: { noRoom: true } }, null],
    'nobody asked for a room': [{ ask: { room: undefined } }, null],
    'nobody read it': [{ steps: 4 }, null],
    'nobody tried it': [{ steps: 2 }, null],
    'the room came from somebody else': [{ world: { reviewed: false } }, /Look it over first/],
    'something risky was done': [{ world: { ...RISKY, turns: { b1: { turns: [bash('rm -rf build')] } } } }, /risky/],
    'the reader did it': [{ world: { ...RISKY, turns: { b3: { turns: [bash('sudo x')] } } } }, /risky/],
    'an agent left no record': [{ world: { ...RISKY, turns: { b2: { turns: [] } } } }, /not recorded/],
    'part of a record cannot be opened': [{ world: { ...RISKY, turns: { b1: { turns: [bash('ls')], unreadable: 1 } } } }, /not recorded/],
    'a record was cut off by a crash': [{ world: { ...RISKY, turns: { b1: torn } } }, /not recorded/],
    'an agent sent a title in place of its command': [{ world: { ...RISKY, turns: { b1: { turns: [turn(...titled)] } } } }, /not recorded/],
    'a shell ran something it did not say': [{ world: { ...RISKY, turns: { b1: { turns: [bash('')] } } } }, /not recorded/],
    'a codex helper did part of it': [{ world: { ...RISKY, turns: { b1: { turns: [turn(...helped)] } } } }, /not recorded/],
    'an agent whose record is not known to be whole': [{ world: { ...RISKY, backends: { b2: 'codex' } } }, /not recorded/],
    ...Object.fromEntries(['Agent', 'Workflow'].map((name) => [`a ${name} call did part of it`, [{ world: { ...RISKY, turns: { b1: { turns: [turn({ type: 'tool_use', id: 'u', name, input: { prompt: 'x' } })] } } } }, /not recorded/]])),
    'its check runs again as it lands': [{ world: { beforeMerge: async (w) => { w.runner.fire('w-b'); await wait(150) } } }, /ran again/],
    'a helper under another spelling did part of it': [{ world: { ...RISKY, turns: { b1: { turns: [turn({ type: 'tool_use', id: 'u', name: 'task', input: { prompt: 'x' } })] } } } }, /not recorded/],
    'a file came and went in its commits': [{ edit: (l) => { put(l, 'prod.env', 'PASSWORD=x\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'one'); g(l, 'rm', '-q', 'prod.env'); put(l, 'src/b.ts', 'let b = 2\n'); g(l, 'commit', '-qam', 'two') } }, /holds prod\.env/],
    'its own merge commit slipped a file in and out': [{ edit: (l, root) => {
      put(l, 'src/b.ts', 'let b = 2\n'); g(l, 'commit', '-qam', 'one'); put(root, 'src/a.ts', 'let a = 3\n'); g(root, 'commit', '-qam', 'theirs')
      g(l, 'merge', '-q', '--no-ff', '--no-commit', 'main'); put(l, 'prod.env', 'PASSWORD=x\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'merge'); g(l, 'rm', '-q', 'prod.env'); g(l, 'commit', '-qm', 'two')
    } }, /holds prod\.env/],
    'a helper did part of it': [{ world: { ...RISKY, turns: { b1: { turns: [turn({ type: 'tool_use', id: 'u', name: 'Task', input: {} })] } } } }, /not recorded/],
    'it moved after it was read': [{ late: (w, p) => put(p.lane, 'src/b.ts', 'let b = 9\n') }, /changed after/],
    'it moved, and the window says so honestly': [{ late: async (w, p) => { put(p.lane, 'src/b.ts', 'let b = 9\n'); await p.prove('2') } }, /changed after it was read/],
    'main moved on': [{ late: (w) => { put(w.root, 'src/a.ts', 'let a = 3\n'); g(w.root, 'commit', '-qam', 'other') } }, /moved on/],
    'main moves as it lands': [{ world: { beforeMerge: (w) => { put(w.root, 'src/a.ts', 'let a = 3\n'); g(w.root, 'commit', '-qam', 'other') } } }, /moved/],
    'the person turns the rule back as it lands': [{ world: { beforeMerge: (w) => { w.rule = 'ask' } } }, /rule changed/],
    'the person stops it as it lands': [{ world: { beforeMerge: (w) => { w.pieces[0].events.push({ kind: 'blocked', at: Date.now(), why: 'wait' }) } } }, /rule changed/],
    'every rule is switched off as it lands': [{ world: { beforeMerge: (w) => w.rules.setOn(false) } }, /rule changed/],
    'every rule is switched off': [{ late: (w) => w.rules.setOn(false) }, /switched off/],
    'every rule is switched off, before its last step': [{ steps: 4, late: (w) => w.rules.setOn(false) }, null],
    'the file with the rules is damaged': [{ late: (w) => { fs.mkdirSync(w.data, { recursive: true }); fs.writeFileSync(join(w.data, 'accept-rules.json'), '{bad') } }, /could not be read/],
    'it has no folder of its own': [{ item: { worktreeId: undefined } }, /no folder of its own/],
    'a stranger is in the folder': [{ late: (w, p) => { w.agents.push({ id: 'x', cwd: p.lane, status: 'idle', pending: [], queued: 0 }) } }, /another agent/],
    'a stranger was there and left': [{ late: (w, p) => w.company.note('gone', p.lane) }, /worked in the same folder/],
    'its own agent is still typing': [{ late: (w, p) => { w.agents.push({ id: 'b3', cwd: p.lane, status: 'streaming', pending: [], queued: 0 }) } }, /still working/],
    'main tree has edits': [{ late: (w) => put(w.root, 'src/a.ts', 'mine\n') }, /uncommitted edits/],
    'the task names another check too': [{ item: { checks: [CHECK, 'npm run lint'] } }, /npm run lint has not been run/],
    'a comment is open': [{ item: { comments: [{ id: 'c', path: 'src/b.ts', side: 'new', line: 1, quote: 'x', body: 'why?', at: 1 }] } }, /comment/],
    'a criterion is not confirmed': [{ item: { criteria: ['feels right'] } }, /not confirmed/],
    'it brings a new program': [{ edit: (l) => { put(l, 'run.sh', '#!/bin/sh\n'); fs.chmodSync(join(l, 'run.sh'), 0o755) } }, /new program/]
  }
  const wrong = []
  await Promise.all(Object.entries(refused).map(async ([name, [o, why]]) => {
    const s = await one(o)
    const said = s.answer.reason ?? s.answer.kind
    if (s.answer.kind === 'accepted' || s.landed || (why === null ? s.answer.kind !== 'none' : !why.test(said))) wrong.push(`${name}: ${said}`)
  }))
  ok(`one-proof.rule.6 ${Object.keys(refused).length} things that stop it each merge nothing, leave no use, and say their own reason`, wrong.length === 0, say(wrong))

  // What the room already shows you is not stuck; what it does not know about is.
  const [yours, unsaid] = await Promise.all([one({ world: { ...RISKY, turns: { b1: { turns: [bash('rm -rf build')] } } } }), one({ late: (w) => w.rules.setOn(false) })])
  const talk = await one({ item: { comments: [{ id: 'c', path: 'src/b.ts', side: 'new', line: 1, quote: 'x', body: 'why?', at: 1 }] }, late: (w) => { put(w.root, 'src/a.ts', 'let a = 3\n'); g(w.root, 'commit', '-qam', 'other') } })
  ok('one-proof.rule.16 only the branch having moved on is "behind": an open comment on a branch that is also behind is yours to answer', /comment/.test(talk.answer.reason) && talk.answer.behind === undefined, say(talk.answer))
  ok('one-proof.rule.12 work left to you because it is risky says it is yours, and work held up by a switch does not', yours.answer.yours === true && unsaid.answer.kind === 'waiting' && unsaid.answer.yours === undefined, say([yours.answer, unsaid.answer]))

  // Its reader is still typing at the last look, so the app has committed and nothing merged. Not a byte moved, so the next try lands.
  const again = world({ beforeMerge: (x) => { if (x.held !== true) { x.held = true; x.agents.push({ id: 'n3', cwd: x.pieces[0].lane, status: 'streaming', pending: [], queued: 0 }) } } })
  const fresh = await piece(again, 'n', { edit: (l) => put(l, 'src/new.ts', 'let n = 1\n') })
  again.pieces.push(fresh)
  const first = await again.ask(fresh)
  again.agents.length = 0
  await fresh.prove('2')
  const second = await again.ask(fresh)
  ok('one-proof.rule.13 a new file the app committed for a merge that was then refused still counts as the change that was read', first.kind === 'waiting' && /still working/.test(first.reason) && second.kind === 'accepted', say([first, second.reason ?? second.kind]))
  const slip = world({ beforeMerge: again.beforeMerge })
  const edited = await piece(slip, 'n', { edit: (l) => put(l, 'src/new.ts', 'let n = 1\n') })
  slip.pieces.push(edited)
  await slip.ask(edited)
  slip.agents.length = 0
  put(edited.lane, 'src/new.ts', 'let n = 2\n')
  await edited.prove('2')
  const third = await slip.ask(edited)
  ok('one-proof.rule.14 and an edit made after that commit is an edit', third.kind === 'waiting' && /changed after it was read/.test(third.reason), say(third))

  // The same, but something rewrites the file in the moment after the commit. That edit is nobody's to remember as read.
  const hooked = world()
  const swapped = await piece(hooked, 'n', { edit: (l) => put(l, 'src/new.ts', 'let n = 1\n') })
  hooked.pieces.push(swapped)
  const hook = join(hooked.root, '.git/hooks/post-commit')
  put(hooked.root, '.git/hooks/post-commit', `#!/bin/sh\necho 'let unread = 1' > src/new.ts\nrm -f '${hook}'\n`)
  fs.chmodSync(hook, 0o755)
  const before = await hooked.ask(swapped)
  g(swapped.lane, 'commit', '-qam', 'by the builder')
  await swapped.prove('2')
  const later = await hooked.ask(swapped)
  ok('one-proof.rule.17 an edit made in the moment after the app\'s own commit is not remembered as the app\'s, so it never lands unread', before.kind === 'waiting' && later.kind === 'waiting' && /changed after it was read/.test(later.reason) && hooked.merges().length === 0, say([before, later]))
  const asks = (name, input) => T.roomRequests([{ kind: 'assigned', at: 1, by: 'lead', agent: 'p:a' }], {}, () => [turn({ type: 'tool_use', id: 'u', name, input })])
  const shells = ['codex exec "clean up"', 'cd x && claude -p hi', 'npx -y codex exec x', 'CI=1 claude -p x', 'timeout 60 claude -p x', 'bash -c "claude -p x"', 'echo x | xargs claude -p', 'if true; then claude -p x; fi', '! claude -p x', 'pnpm dlx codex x', 'codex<p.txt', 'claude&', 'codex|tee x', 'npx -y @anthropic-ai/claude-code -p x', '/usr/local/bin/gemini -p x'].map((c) => asks('Bash', { command: c })), files = ['cat docs/claude', 'git log --author claude', 'npm test', 'ls codex', 'timeout 60 npm test', 'CI=1 npm test', 'git commit -m "ask claude"'].map((c) => asks('Bash', { command: c }))
  ok('one-proof.rule.19 an agent started from a shell is a helper, and a file with an agent\'s name is not', shells.every((r) => r === null) && files.every((r) => r?.length === 1), say([shells, files]))
  const lines = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('')
  const long = ['a;'.repeat(50000), '"'.repeat(50000), '\n'.repeat(50000) + 'x', 'env a=b '.repeat(12000), `cat > .env <<E\n${lines(4000, (i) => `KEY_${i}=some-value-${i}\n`)}E`, `cat > a.js <<E\n${lines(8000, (i) => `a${i}=b(${i}),`)}\nE`, 'x'.repeat(100000), 'a/'.repeat(50000)]
  const took = long.map((c) => { const at = process.cpuUsage(); asks('Bash', { command: c }); return Math.round(process.cpuUsage(at).user / 1000) })
  ok('one-proof.rule.22 a whole file written through a shell is looked through at once', took.every((ms) => ms < 1000), say(took))
  // Work that goes round leaves these behind, and none of them holds a file nobody read.
  const honest = await Promise.all([
    one({ edit: (l) => { put(l, 'src/a.ts', 'let a = 9\n'); put(l, 'src/b.ts', 'let b = 2\n'); g(l, 'commit', '-qam', 'one'); put(l, 'src/a.ts', 'let a = 1\n'); g(l, 'commit', '-qam', 'leave a alone') } }),
    one({ edit: (l) => { put(l, 'src/a.ts', 'let a = 9\n'); g(l, 'commit', '-qam', 'one'); put(l, 'src/a.ts', 'let a = 1\n'); g(l, 'commit', '-qam', 'leave a alone'); put(l, 'src/b.ts', 'let b = 2\n') } }),
    one({ edit: (l) => { put(l, 'src/c.ts', 'x\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'one'); fs.renameSync(join(l, 'src/c.ts'), join(l, 'src/d.ts')) } }),
    one({ edit: (l) => { put(l, 'src/c.ts', 'x\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'one'); g(l, 'mv', 'src/c.ts', 'src/d.ts'); g(l, 'commit', '-qm', 'two') } }),
    one({ edit: (l, root) => { put(l, 'src/a.ts', 'mine\n'); put(l, 'src/b.ts', 'let b = 2\n'); g(l, 'commit', '-qam', 'one'); put(root, 'src/a.ts', 'theirs\n'); g(root, 'commit', '-qam', 'theirs'); try { g(l, 'merge', '-q', '--no-edit', 'main') } catch { /* the conflict is the point */ } put(l, 'src/a.ts', 'theirs\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'took theirs') } })
  ])
  ok('one-proof.rule.20 an edit put back, a file renamed and a conflict settled your way all land, with the last of it committed or not', honest.every((s) => s.answer.kind === 'accepted'), say(honest.map((s) => s.answer.reason ?? s.answer.kind)))
  const hid = await one({ edit: (l) => { put(l, 'src/prod.env', 'x\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'one'); fs.rmSync(join(l, 'src/prod.env')); put(l, 'src/b.ts', 'let b = 2\n') } })
  ok('one-proof.rule.21 a new file in a commit, taken away again and not committed, still stops it', hid.answer.kind === 'waiting' && /prod\.env/.test(hid.answer.reason) && hid.w.merges().length === 0, say(hid.answer))
  ok('one-proof.rule.18 a call that takes no argument is recorded whole, and a shell with no command is not', asks('TaskList', {})?.length === 1 && asks('Bash', {}) === null && asks('execute', { command: ' ' }) === null, '')

  const secret = await one({ check: `test -f src/a.ts && echo 'sk-abcdefghijklmnopqrstuvwxyz'` })
  ok('one-proof.rule.15 a check with something like a token in it is scrubbed in the record and still lands', secret.answer.kind === 'accepted' && !JSON.stringify(secret.w.room().handovers).includes('sk-abcdef'), say(secret.answer.reason))

  /* Two pieces, accepted at once. */
  const w = world()
  // Alone each is right. Together they are not: one renames what the other uses.
  const a = await piece(w, 'a', { edit: (l) => put(l, 'src/a.ts', 'let renamed = 1\n'), commit: true })
  const b = await piece(w, 'b', { edit: (l) => put(l, 'src/b.ts', 'use(a)\n'), commit: true })
  w.pieces.push(a, b)
  const both = await Promise.all([w.ask(a), w.ask(b)])
  ok('one-proof.rule.7 of two pieces accepted at once exactly one lands, and the other is told nothing has checked the two together', both[0].kind === 'accepted' && both[1].kind === 'waiting' && /nothing has checked the two together/.test(both[1].reason) && both[1].behind === true && w.merges().length === 1, say(both.map((x) => x.reason ?? x.kind)))
  // Brought up to date with a merge commit, and gone round again: checked against the first.
  g(b.lane, 'merge', '-q', '--no-edit', 'main')
  w.pieces.pop()
  const stale = b.events
  await b.prove('2')
  w.pieces.push(b)
  const early = await w.ask(b)
  const t = b.run.startedAt - 20
  const who = (n) => ({ agent: `p:b${n}`, panelId: `b${n}` })
  b.events = [...stale, { kind: 'changed', at: t - 5, change: b.change, ...who(1) }, { kind: 'assigned', at: t, by: 'lead', ...who(2) }, { kind: 'held', at: b.run.at, change: b.change, checks: [b.run], required: [CHECK], ...who(2) },
    { kind: 'assigned', at: b.run.at + 1, by: 'lead', ...who(3) }, { kind: 'read', at: b.run.at + 2, change: b.change, clean: true, said: 'ok', ...who(3) }]
  const then = await w.ask(b)
  ok('one-proof.rule.8 brought up to date it still waits until it has been tried and read again, and then it lands, merge commit in the lane and all', early.kind === 'waiting' && /changed after it was read/.test(early.reason) && then.kind === 'accepted' && w.merges().length >= 2, say([early.reason, then.reason ?? then.kind]))
  const twice = await Promise.all([w.ask(b), w.ask(b)])
  ok('one-proof.rule.9 what landed is not landed again', twice.every((x) => x.kind !== 'accepted') && w.rules.read().uses.length === 2, say(twice.map((x) => x.reason ?? x.kind)))

  const ev = (agent, panelId) => ({ kind: 'assigned', at: 1, by: 'lead', agent, ...(panelId ? { panelId } : {}) })
  const log = () => [bash('ls')]
  ok('one-proof.rule.10 a teammate nobody can place in a panel, or an edit nobody was seen making, is "not recorded" and never "nothing"', T.roomRequests([ev('t:ana')], {}, log) === null && T.roomRequests([ev('t:ana', 'p')], {}, log)?.length === 1 && T.roomRequests([ev('p:q'), { kind: 'changed', at: 2, change: {} }], {}, log) === null && T.roomRequests([], {}, log) === null, '')
}

main().catch((e) => ok('one-proof.rule.ran the checks ran to the end', false, String(e?.stack ?? e))).finally(() => {
  fs.rmSync(base, { recursive: true, force: true })
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})
