'use strict'
/* A world for a room's runner to work in (M1110, on its own since M1241): a real repository, the app's own review
   engine, committer and check runner, and the real room record. The agents are scripts that edit files and answer. */
const { buildSync } = require('esbuild')
const { execFile, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '../..')

/** `name`: the suite, so two of them side by side build two files. `ok`: where a check says how it went. */
function roomWorld(name, { ok, results }) {
const out = join(ROOT, `out/verify/${name}.cjs`)
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/rooms'
    export { createRunner, isTestFile } from './src/renderer/one/room/run'
    export * from './src/renderer/one/room/words'
    export { headlessArgs, NO_PUBLISH_TOOLS } from './src/main/agent-session-args'
    export { goingOf } from './src/renderer/one/room/talk'
    export { roomFacts, reachesOutside, sendsAway } from './src/renderer/one/room/facts'
    export { checksFromWatchers } from './src/shared/check-evidence'
    export { watcherArgv } from './src/shared/task-flow'
    export { createRoomsClient } from './src/renderer/rooms/rooms-client'
    export { sendRefusalSentence } from './src/shared/agent-session'
    export { AgentSessionManager } from './src/main/agent-session'
    export { createReviewEngine } from './src/main/review-engine'
    export { createReviewCommitter } from './src/main/review-commit'
    export { createClashReader, createLaneUpdater } from './src/main/lane-merge'
    export { createWatchRunner } from './src/main/watch-runner'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const M = require(out)
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'tc-room-')))
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const gitRun = (args, o = {}) => new Promise((done) => execFile('git', args, { encoding: o.encoding ?? 'utf8', maxBuffer: 1 << 26, env: { ...process.env, ...(o.env ?? {}) } }, (e, stdout, stderr) => done({ ok: !e, code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, stdout, stderr })))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const put = (dir, f, text) => { fs.mkdirSync(join(dir, f, '..'), { recursive: true }); fs.writeFileSync(join(dir, f), text) }
const text = (t) => [{ type: 'text', text: t }]
const say = (x) => JSON.stringify(x)?.slice(0, 1500)
const V = (verdict, ...findings) => `Done.\n${JSON.stringify({ verdict, findings })}`

let n = 0
/** A world. `script[agent]` is a list of turns; each is what that agent does the next time it is told something. */
function world(o = {}) {
  const id = (n += 1), root = join(base, `r${id}`), lane = join(base, `l${id}`)
  fs.mkdirSync(root)
  git(root, 'init', '-q', '-b', 'main'); git(root, 'config', 'user.name', 't'); git(root, 'config', 'user.email', 't@example.invalid')
  put(root, 'add.js', 'module.exports = (a, b) => 0\n'); put(root, 'ok.test.sh', 'node -e "process.exit(require(\'./add.js\')(1,2)===3?0:1)"\n'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'first')
  let skew = 0
  const now = () => Date.now() + skew
  const engine = M.createReviewEngine({ run: gitRun, baselineOf: () => undefined, peersInRepo: () => 0 })
  const commit = M.createReviewCommitter({ run: gitRun, tempIndexPath: () => join(base, `i${Math.random()}`), removeTempIndex: (p) => fs.rmSync(p, { force: true }), identityOf: (r, b) => engine.identityOf(r, b) })
  const updater = M.createLaneUpdater({ run: async (args, x) => { if (args.includes('merge')) o.beforeMerge?.(lane); return gitRun(args, x) }, commonRootOf: (p) => engine.commonRootOf(p) })
  const clashes = M.createClashReader({ run: gitRun, commonRootOf: (p) => engine.commonRootOf(p) })
  const watch = M.createWatchRunner({ now, ledger: { append() {} }, onState() {}, identityOf: (c) => engine.identityAtHead(c), spawn: (spec, h) => { const c = execFile(spec.command, [...spec.args], { cwd: spec.cwd }); c.stdout.on('data', h.onData); c.on('exit', (code, sig) => h.onExit(code, sig)); return { kill() {} } } })
  const made = M.newRoom({ id: 'room', name: 'Adding', goal: 'Add', at: now() }).value
  let stored = M.makeMove([made], { kind: 'plan', roomId: 'room', work: (o.items ?? ['t1']).map((itemId) => ({ itemId })) }, { id: 'm1', at: now(), by: 'you' }).value
  for (const a of o.team ?? ['ann', 'bob', 'cat']) { const r = M.makeMove(stored, { kind: 'hire', roomId: 'room', agentId: `t:${a}` }, { id: `h${a}`, at: now(), by: 'you' }); if (!r.ok) throw new Error(r.reason); stored = r.value }
  stored = stored.map((r) => ({ ...r, rule: o.rule ?? 'ask', ...(o.room ?? {}) }))
  stored = [...stored, ...(o.others ?? [])]
  const door = {
    list: async () => structuredClone(stored),
    save: async (_w, s) => { const next = new Map(stored.map((r) => [r.id, r])); for (const r of s.rooms) { if (next.get(r.id)?.rev !== r.rev) return { kind: 'stale', rooms: structuredClone(stored) }; next.set(r.id, { ...r, rev: r.rev + 1 }) } stored = [...next.values()]; return { kind: 'saved', rooms: structuredClone(stored) } }
  }
  const items = new Map((o.items ?? ['t1']).map((i) => [i, { id: i, title: `Add two numbers ${i}`, checks: ['sh ok.test.sh'], ...(o.item ?? {}) }]))
  const chats = new Map(), told = [], allowed = [], log = [], script = structuredClone({}), steps = o.script ?? {}
  for (const [k, v] of Object.entries(steps)) script[k] = [...v]
  let panels = 0, laneMade = false, watchers = new Map(), nextStart = null
  const chatOf = (p) => chats.get(p)?.state ?? { snapshot: null, turns: [], live: null, refusal: null }
  const open = (mate) => { const p = `c${(panels += 1)}`; chats.set(p, { panelId: p, teammateId: mate, cwd: lane, state: { snapshot: { id: p, status: 'not-started', cwd: lane, pending: [], queued: 0 }, turns: [], live: null, refusal: null } }); return p }
  const turn = (c, role, words, more = {}) => { c.state = { ...c.state, turns: [...c.state.turns, { id: `${c.state.turns.length}`, role, blocks: text(words), at: now(), ...more }] } }
  const used = (c, name, input) => { c.state = { ...c.state, turns: [...c.state.turns, { id: `${c.state.turns.length}`, role: 'assistant', blocks: [{ type: 'tool_use', id: 'u', name, input }], at: now() }] } }
  const status = (c, s) => { c.state = { ...c.state, snapshot: { ...c.state.snapshot, status: s } } }
  async function send(p, words) {
    const c = chats.get(p)
    if (o.refuse?.(c.teammateId)) return o.refuse(c.teammateId)
    // `main`: the app's own keeper of agents decides whether this one may begin, and when (scripts/verify-one-room-limits.cjs).
    if (o.main === undefined) { turn(c, 'user', words); begin(c, p, words); return null }
    const answer = o.main.send(p, words, () => { c.state = { ...c.state, snapshot: { ...c.state.snapshot, queued: 0 } }; begin(c, p, words) })
    if (answer !== 'sent' && answer !== 'queued') return M.sendRefusalSentence(answer)
    turn(c, 'user', words)
    if (answer === 'queued') c.state = { ...c.state, snapshot: { ...c.state.snapshot, queued: 1 } }
    return null
  }
  function begin(c, p, words) {
    told.push({ mate: c.teammateId, p, words }); status(c, 'streaming')
    const step = script[c.teammateId]?.shift()
    void (async () => {
      await sleep(5)
      if (step === undefined || step === 'hang') return
      let kind = 'ok', answer = ''
      const r = await step({ lane, root, words, put: (f, t) => { used(c, 'Write', { file_path: f }); put(lane, f, t) }, git: (...a) => { used(c, 'Bash', { command: 'git' }); return git(lane, ...a) }, chat: c, now })
      if (typeof r === 'object') { kind = r.kind; answer = r.text ?? '' } else answer = r
      o.main?.done(p)
      if (kind === 'cut') { status(c, 'not-started'); return }
      if (kind === 'die') { c.state = { ...c.state, snapshot: { ...c.state.snapshot, status: 'exited', exitCode: 1 } }; return }
      if (answer !== '') turn(c, 'assistant', answer)
      status(c, 'ready')
      c.state = { ...c.state, lastTurn: { kind, at: now(), ...(r.reason ? { reason: r.reason } : {}) } }
    })()
  }
  const client = () => M.createRoomsClient(door, 'w')
  let rooms = client()
  const makeHands = () => ({
    now, rooms, item: (i) => items.get(i), mate: (m) => m[0].toUpperCase() + m.slice(1), facts: (r) => M.roomFacts(r, chatOf, (i) => items.get(i)?.checks ?? []),
    lane: async (i) => (laneMade && items.get(i).worktreeId ? { path: lane, root, base: git(lane, 'merge-base', 'HEAD', git(root, 'rev-parse', 'HEAD')) } : null),
    chats: () => [...chats.values()], chat: chatOf, held: (p) => o.held?.(p) === true,
    ...(o.ready ? { ready: o.ready } : {}), ...(o.full ? { full: o.full } : {}),
    start: async (i, mate, note = '') => {
      log.push(`start ${mate}`)
      if (!laneMade) git(root, 'worktree', 'add', '-q', '-b', `task-${id}`, lane)
      laneMade = true; items.get(i).worktreeId = 'wt'
      // As the canvas does it: the folder first, then its preparation, which may say no.
      if (o.start?.(mate)) return { ok: false, reason: o.start(mate) }
      if (o.slowStart) await sleep(o.slowStart)
      const p = open(mate); Object.assign(items.get(i), { panelId: p, worktreeId: 'wt' })
      if (nextStart === 'crash') { nextStart = null; throw new Error('the window closed') }
      await send(p, `Add two numbers ${i}${note === '' ? '' : `\n\n${note}`}`)
      return { ok: true, panelId: p }
    },
    join: async (_l, mate) => { log.push(`join ${mate}`); if (o.slowJoin) await sleep(o.slowJoin); return { ok: true, panelId: open(mate) } },
    still: async (p) => { log.push(`still ${p}`); const c = chats.get(p); if (c.state.snapshot.status === 'streaming') { status(c, 'ready'); c.state = { ...c.state, lastTurn: { kind: 'interrupted', at: now() } } } return true },
    send, identity: async (r, b) => (await engine.identityOf(r, b)) ?? null,
    loose: async () => { const r = await engine.reviewAt({ root: lane, sha: 'HEAD' }, ''); return r.kind === 'clean' ? [] : r.files.map((f) => ({ path: f.path, isNew: f.untracked || git(lane, 'diff', '--name-only', '--diff-filter=A', 'HEAD').split('\n').includes(f.path) })) },
    commit: async (_l, message) => { const r = await engine.reviewAt({ root: lane, sha: 'HEAD' }, ''); if (r.kind === 'clean') return null; const c = await commit({ root: lane, message, paths: r.files.map((f) => f.path) }); return c.kind === 'committed' ? null : c.detail ?? c.kind },
    clashes: () => clashes(lane),
    head: async () => (await engine.laneStatus(lane, root)).head ?? null,
    runs: async () => o.lost ? [] : M.checksFromWatchers([...watchers].map(([w, spec]) => ({ id: w, cwd: lane, ...spec, ...watch.stateOf(w) })), undefined).map((c) => ({ ...c, tail: watch.stateOf(c.panelId)?.tail })),
    run: async (_i, command) => { log.push(`run ${command}`); const a = M.watcherArgv(command); const w = `w${watchers.size + 1}`; watchers.set(w, a); watch.add({ id: w, cwd: lane, trigger: { kind: 'manual' }, ...a }); watch.fire(w); return null },
    behind: () => w.behind, update: async (l) => updater(l.path),
    allow: async (p, r) => { allowed.push(r); const c = chats.get(p); c.state = { ...c.state, snapshot: { ...c.state.snapshot, pending: c.state.snapshot.pending.filter((x) => x.requestId !== r) } }; return true }
  })
  let runner = M.createRunner(makeHands())
  // Past the moment restored conversations get to come back, or how fast this machine is decides what is seen.
  skew += 20_000
  const w = {
    bring: () => updater(lane), clashes, behind: false, lane, root, items, chats, told, allowed, log, script, status, turn,
    room: () => stored[0], state: (i = 't1') => M.handoverState(stored[0].handovers.find((h) => h.itemId === i)), events: (i = 't1') => stored[0].handovers.find((h) => h.itemId === i)?.events ?? [], kinds: () => w.events().map((e) => e.kind).join(' '),
    pass: (ms) => { skew += ms }, crashNextStart: () => { nextStart = 'crash' },
    you: async (event, i = 't1') => { const r = await rooms.change((rs) => { const x = M.recordHandover(rs[0], i, { at: now(), ...event }, []); return x.ok ? { ok: true, value: [x.value, ...rs.slice(1)] } : x }); if (!r.ok) throw new Error(r.reason) },
    edit: async (f) => { const r = await rooms.change((rs) => ({ ok: true, value: [f(rs[0]), ...rs.slice(1)] })); if (!r.ok) throw new Error(r.reason) },
    look: () => runner.look(), stop: () => runner.stop(), next: () => { runner = M.createRunner(makeHands()) }, used,
    /** The app closed and opened: the record, the conversations and git are what is left. */
    reopen: async () => { await runner.stop(); for (const c of chats.values()) { const { lastTurn: _l, ...rest } = c.state; c.state = { ...rest, snapshot: { ...rest.snapshot, status: 'not-started' } } } watchers = new Map(); rooms = client(); await rooms.load(); runner = M.createRunner(makeHands()); skew += 20_000 },
    until: async (test, tries = 150) => { for (let i = 0; i < tries; i += 1) { await runner.look(); if (test(w.state())) return true; await sleep(12) } return false }
  }
  return rooms.load().then(() => w)
}

const good = 'module.exports = (a, b) => a + b\n'
const builds = (f = 'add.js', t = good, words = 'I made it add.') => (x) => { x.put(f, t); return words }
const deciding = (s) => s.stage === 'deciding'
const blocked = (s) => s.blocked !== undefined
const jobs = []
const check = (id, fn) => jobs.push(async () => { try { const r = await fn(); const pass = r === true || r?.pass === true; ok(id, pass, pass ? '' : say(r)) } catch (e) { ok(id, false, e.stack) } })

/** Side by side: most of the time goes on waiting for git. */
async function run() {
  const left = [...jobs]
  await Promise.all(Array.from({ length: 6 }, async () => { for (let j = left.shift(); j !== undefined; j = left.shift()) await j() }))
  fs.rmSync(base, { recursive: true, force: true })
  const bad = results.filter((r) => !r.pass)
  console.log(`\n${results.length - bad.length}/${results.length} checks passed`)
  process.exit(bad.length ? 1 : 0)
}
return { M, world, check, run, base, git, gitRun, sleep, put, text, say, V, good, builds, deciding, blocked }
}

module.exports = { roomWorld }
