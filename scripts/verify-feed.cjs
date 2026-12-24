/* The agent feed: the world-event contract (shared/world-events.ts), main's
   feed over the agent runtime (shared/world-feed.ts, main/world-feed-link.ts),
   the renderer store that folds it (renderer/feed/agent-world-store.ts), its
   journal (renderer/feed/journal.ts) and the SIMULATE_AGENTS script
   (main/world-sim.ts). The back of the window (renderer/movement) reads all of
   it, and the browser demo plays the simulator through it.
   Run with: npm run verify:feed

   Plain node. The simulator runs on a fake clock, so a whole loop of every
   agent's script costs no wall time. The store is driven through
   ingestAgentEvents and connectAgentWorld exactly as main.tsx drives it; its
   React hooks are useSyncExternalStore over the same reads, so they are not
   rendered here. (M952 cut this suite down from `verify:world` when the World
   was removed; the ids kept their names.)

   What this cannot see: the IPC hop itself (main's readyContents send and the
   preload's subscribe). `SIMULATE_AGENTS=true npm run dev` is where that was
   watched by hand. */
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
      "module.exports = {",
      "  contract: require('./src/shared/world-events.ts'),",
      "  sim: require('./src/main/world-sim.ts'),",
      "  store: require('./src/renderer/feed/agent-world-store.ts'),",
      "  journal: require('./src/renderer/feed/journal.ts'),",
      "  feed: require('./src/shared/world-feed.ts'),",
      "  wiring: require('./src/main/world-feed-link.ts'),",
      "  ipc: require('./src/shared/ipc-contract.ts')",
      "}"
    ].join('\n'),
    resolveDir: root, loader: 'js'
  },
  outfile: join(root, 'out/verify/feed.cjs'),
  bundle: true, platform: 'node', format: 'cjs', logLevel: 'error', external: ['react', 'electron'],
  alias: { '@shared': join(root, 'src/shared'), '@renderer': join(root, 'src/renderer') }
})
const { contract: C, sim: S, store: W, journal: RP, feed: F, wiring: WW, ipc: IPCC } = require(join(root, 'out/verify/feed.cjs'))

const ev = (agentId, seq, type, payload, extra = {}) => ({ agentId, seq, ts: 1000 + seq, type, payload, ...extra })

// ── the reducer ─────────────────────────────────────────────────────────────
{
  let a = C.emptyAgent('a')
  for (let i = 0; i < C.AGENT_EVENT_RING + 7; i++) a = C.applyAgentEvent(a, ev('a', i, 'thought', { text: `t${i}` }))
  ok('world.ring.1 an agent keeps exactly its last AGENT_EVENT_RING events, oldest first',
    a.events.length === C.AGENT_EVENT_RING && a.events[0].seq === 7 && a.events.at(-1).seq === C.AGENT_EVENT_RING + 6,
    `len=${a.events.length} first=${a.events[0].seq} last=${a.events.at(-1).seq}`)

  const same = C.applyAgentEvent(a, ev('a', 3, 'status', 'error'))
  ok('world.seq.1 an event at or below the last seq is refused by IDENTITY — no status moves backwards',
    same === a && a.status === 'idle')

  let b = C.applyAgentEvent(C.emptyAgent('b'), ev('b', 0, 'status', 'waiting_approval', { name: 'Coder' }))
  b = C.applyAgentEvent(b, ev('b', 1, 'tool_result', { tool: 'Edit', summary: 'x', status: 'done' }))
  b = C.applyAgentEvent(b, ev('b', 2, 'thought', { text: 'y' }))
  ok('world.status.1 only status and error move the status — a late tool_result leaves waiting_approval alone',
    b.status === 'waiting_approval' && b.name === 'Coder', `status=${b.status} name=${b.name}`)
  b = C.applyAgentEvent(b, ev('b', 3, 'error', { message: 'boom' }))
  ok('world.status.2 an error event puts the agent in error', b.status === 'error')

  const valid = [ev('a', 0, 'status', 'working'), ev('a', 1, 'message', { text: 'hi' })]
  const invalid = [null, 'x', ev('', 0, 'status', 'working'), ev('a', NaN, 'thought', {}),
    ev('a', 0, 'status', 'sleeping'), ev('a', 0, 'status', { status: 'working' }), ev('a', 0, 'nope', {}), ev('a', 0, 'thought', null)]
  ok('world.guard.1 isAgentEvent takes the contract and refuses each malformed envelope',
    valid.every(C.isAgentEvent) && invalid.every((e) => !C.isAgentEvent(e)),
    `refused-valid=${valid.filter((e) => !C.isAgentEvent(e)).length} accepted-invalid=${invalid.filter(C.isAgentEvent).length}`)
}

// ── the store ───────────────────────────────────────────────────────────────
{
  let pushed = null
  let subscribes = 0
  let connectionPush = null
  let statusAnswer = { state: 'live' }
  const bridge = {
    world: {
      onEvents: (l) => { subscribes++; pushed = l; return () => { pushed = null } },
      onConnection: (l) => { connectionPush = l; return () => { connectionPush = null } },
      status: async () => statusAnswer,
      retry: async () => ({ state: 'live' })
    }
  }
  W.connectAgentWorld(bridge)
  W.connectAgentWorld(bridge)
  ok('world.store.1 connectAgentWorld subscribes once however often it is called', subscribes === 1)

  let world = 0
  W.subscribeAgentWorld(() => world++)
  pushed([ev('x', 0, 'status', 'thinking', { name: 'X' }), ev('x', 1, 'thought', { text: 'a' }), { junk: true }, ev('y', 0, 'status', 'idle')])
  const ids1 = W.getAgentIds()
  ok('world.store.2 one batch is one world notify; both agents land and the junk row is dropped',
    world === 1 && ids1.join() === 'x,y' && W.getAgent('x').events.length === 2 && W.getAgent('x').status === 'thinking',
    `notifies=${world} ids=${ids1.join()}`)

  const before = W.getAgent('x')
  pushed([ev('x', 1, 'status', 'error')])
  ok('world.store.3 a replayed batch changes nothing and notifies nobody', world === 1 && W.getAgent('x') === before)

  pushed([ev('x', 2, 'status', 'working')])
  ok('world.store.4 the roster array is the same object until a NEW agent appears (a stable hook snapshot)',
    W.getAgentIds() === ids1 && W.getAgent('x') !== before && W.getAgent('x').status === 'working')
}

// ── the simulator ───────────────────────────────────────────────────────────
{
  // A fake clock: a sorted queue of timers, advanced by hand.
  let now = 0
  let timers = []
  let nextId = 1
  const out = []
  const sim = S.startWorldSimulation({
    emit: (events) => out.push(...events),
    now: () => now,
    setTimeout: (fn, ms) => { const id = nextId++; timers.push({ id, at: now + ms, fn }); return id },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id) },
    random: () => 0.5
  })
  const advance = (ms) => {
    const until = now + ms
    for (;;) {
      timers.sort((p, q) => p.at - q.at || p.id - q.id)
      if (!timers.length || timers[0].at > until) break
      const t = timers.shift()
      now = t.at
      t.fn()
    }
    now = until
  }
  // Two full loops of the longest script.
  const longest = Math.max(...S.SIM_AGENTS.map((a) => a.script.reduce((sum, s) => sum + s.after, 0)))
  advance(longest * 2 + 1)

  const ids = [...new Set(out.map((e) => e.agentId))]
  ok('world.sim.1 every scripted agent emits, and the cast is 3–4 agents',
    ids.length === S.SIM_AGENTS.length && ids.length >= 3 && ids.length <= 4, ids.join())

  ok('world.sim.2 everything emitted passes the store\'s own guard', out.every(C.isAgentEvent),
    `${out.filter((e) => !C.isAgentEvent(e)).length} of ${out.length} refused`)

  const monotonic = ids.every((id) => out.filter((e) => e.agentId === id).every((e, i, all) => i === 0 || e.seq > all[i - 1].seq))
  ok('world.sim.3 seq is strictly increasing per agent, across the loop boundary', monotonic)

  const calls = out.filter((e) => e.type === 'tool_call')
  const results2 = out.filter((e) => e.type === 'tool_result')
  const paired = results2.every((r) => calls.some((c) => c.payload.callId === r.payload.callId && c.ts + r.payload.durationMs === r.ts))
  const unique = new Set(calls.map((c) => c.payload.callId)).size === calls.length
  ok('world.sim.4 every tool_result answers an open tool_call by callId, durationMs is the time that really elapsed, and ids never repeat across loops',
    results2.length > 0 && paired && unique, `calls=${calls.length} results=${results2.length} unique=${unique}`)

  const types = new Set(out.map((e) => e.type))
  const statuses = new Set(out.filter((e) => e.type === 'status').map((e) => e.payload))
  ok('world.sim.5 the session exercises every event type and every status',
    ['status', 'thought', 'tool_call', 'tool_result', 'message', 'error'].every((t) => types.has(t)) &&
    ['working', 'thinking', 'idle', 'waiting_approval'].every((s) => statuses.has(s)) && out.some((e) => e.type === 'error'),
    `types=${[...types].join()} statuses=${[...statuses].join()}`)

  // Fold the whole stream: the idle agent must still be idle, the others must have moved.
  let world = new Map()
  for (const e of out) world.set(e.agentId, C.applyAgentEvent(world.get(e.agentId) ?? C.emptyAgent(e.agentId), e))
  const idle = world.get('sim-idle')
  ok('world.sim.6 the idle agent never leaves idle; every other agent visits a non-idle status',
    out.filter((e) => e.agentId === 'sim-idle' && e.type === 'status').every((e) => e.payload === 'idle') && idle.status === 'idle' &&
    ids.filter((id) => id !== 'sim-idle').every((id) => out.some((e) => e.agentId === id && e.type === 'status' && e.payload !== 'idle')))

  ok('world.sim.path.1 the simulator gives its file tools paths, and has two agents edit the same file (one agent held by another)',
    (() => { const by = new Map(); for (const e of out) if (e.type === 'tool_call' && e.payload.path !== undefined && /^(Edit|Write)$/.test(e.payload.tool)) by.set(e.payload.path, (by.get(e.payload.path) ?? new Set()).add(e.agentId)); return [...by.values()].some((s) => s.size >= 2) })())

  sim.stop()
  const count = out.length
  advance(longest * 2)
  ok('world.sim.7 stop() clears every timer — nothing is emitted after it', out.length === count && timers.length === 0,
    `after=${out.length - count} pending=${timers.length}`)
}

// ── the REAL feed (M414): the agent runtime's own events, folded into the contract ──
{
  const mk = () => {
    const out = []
    let now = 5000
    const feed = F.createWorldFeed({
      emit: (events) => out.push(...events),
      now: () => { now += 10; return now },
      label: (id, hint) => hint === undefined ? `chat-${id}` : `${hint}!`
    })
    return { out, feed }
  }
  const sess = (id, body) => ({ id, ...body })
  const words = (out, agent) => out.filter((e) => e.agentId === agent).map((e) => e.type === 'status' ? `status:${e.payload}` : e.type)

  {
    const { out, feed } = mk()
    feed.session(sess('a', { type: 'status', status: 'starting' }))
    feed.session(sess('a', { type: 'status', status: 'streaming' }))
    feed.session(sess('a', { type: 'block-start', index: 0, block: { type: 'thinking', text: '' } }))
    feed.session(sess('a', { type: 'turn', turn: { id: 'm1', role: 'assistant', at: 1, blocks: [{ type: 'thinking', text: 'Read the session file first.' }] } }))
    feed.session(sess('a', { type: 'block-start', index: 1, block: { type: 'tool_use', id: 't1', name: 'Edit', input: {} } }))
    feed.session(sess('a', { type: 'turn', turn: { id: 'm1', role: 'assistant', at: 1, blocks: [
      { type: 'thinking', text: 'Read the session file first.' },
      { type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/Users/me/code/app/src/auth/session.ts' } }] } }))
    feed.session(sess('a', { type: 'turn', turn: { id: 'u1', role: 'user', at: 2, blocks: [{ type: 'tool_result', toolUseId: 't1', content: 'ok', isError: false }] } }))
    feed.session(sess('a', { type: 'turn', turn: { id: 'm2', role: 'assistant', at: 3, blocks: [{ type: 'text', text: 'Normalised expiry to ms.' }] } }))
    feed.session(sess('a', { type: 'status', status: 'ready' }))
    ok('world.feed.1 a chat\'s session is told as the contract tells it: working, thinking, a thought, a tool call and its result, a message, then idle — and a turn re-sent with more blocks speaks only the NEW block (the thought is not said twice)',
      words(out, 'a').join() === 'status:working,status:thinking,thought,status:working,tool_call,tool_result,message,status:idle',
      words(out, 'a').join())
    const call = out.find((e) => e.type === 'tool_call'), res = out.find((e) => e.type === 'tool_result')
    ok('world.feed.2 a tool call is one readable line (…/auth/session.ts, not the arguments) and its result is paired by the call\'s own id, with the time that really elapsed',
      call.payload.summary === 'Edit …/auth/session.ts' && call.payload.callId === 't1' && res.payload.callId === 't1' && res.payload.status === 'done' && res.payload.durationMs > 0 && res.payload.summary === call.payload.summary,
      JSON.stringify([call.payload, res.payload]))
    ok('world.feed.3 everything the feed emits passes the store\'s own guard, and seq strictly increases per agent', out.every(C.isAgentEvent) && out.every((e, i) => i === 0 || e.seq === out[i - 1].seq + 1),
      out.map((e) => e.seq).join())
    ok('world.feed.4 a name is carried on every event (the label for the chat), so the card never reads as a bare id', out.every((e) => e.name === 'chat-a'))
  }

  {
    const { out, feed } = mk()
    feed.session(sess('p', { type: 'status', status: 'streaming' }))
    feed.session(sess('p', { type: 'permission-request', requestId: 'r1', toolName: 'Bash', input: { command: 'rm -rf x' } }))
    feed.session(sess('p', { type: 'status', status: 'streaming' }))
    feed.session(sess('p', { type: 'block-start', index: 0, block: { type: 'text', text: '' } }))
    const mid = words(out, 'p').join()
    feed.session(sess('p', { type: 'permission-answered', requestId: 'r1', allow: true }))
    ok('world.feed.5 a pending permission outranks everything: waiting_approval with a card line, and neither a streaming status nor a new block flips it back to working until it is ANSWERED',
      mid === 'status:working,status:waiting_approval,message' && words(out, 'p').join() === `${mid},status:working`,
      words(out, 'p').join())
    ok('world.feed.6 the approval says WHAT it waits for (the tool) and nothing of the command, which could carry anything',
      out.find((e) => e.type === 'message').payload.text === 'Needs your approval: Bash')
  }

  {
    const { out, feed } = mk()
    feed.session(sess('e', { type: 'status', status: 'streaming' }))
    feed.session(sess('e', { type: 'result', ok: false, subtype: 'error_during_execution', error: 'API Error: 529 overloaded', interrupted: false }))
    const failed = out.at(-1)
    feed.session(sess('e', { type: 'result', ok: false, subtype: 'interrupted', interrupted: true }))
    feed.session(sess('e', { type: 'status', status: 'exited', exitCode: 3 }))
    feed.session(sess('e', { type: 'status', status: 'disposed' }))
    feed.session(sess('e', { type: 'status', status: 'starting' }))
    ok('world.feed.7 a failed turn is an error (with its reason), an interrupt is not, a non-zero exit is an error, a clean one is idle, and a disposed agent goes idle — and seq keeps climbing past the dispose, or the store would drop its next life',
      failed.type === 'error' && failed.payload.message === 'API Error: 529 overloaded' &&
        words(out, 'e').join() === 'status:working,error,error,status:idle,status:working' &&
        out.every((x, i) => i === 0 || x.seq === out[i - 1].seq + 1),
      words(out, 'e').join())
  }

  {
    const { out, feed } = mk()
    const token = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'
    feed.session(sess('s', { type: 'turn', turn: { id: 'm', role: 'assistant', at: 1, blocks: [
      { type: 'tool_use', id: 'c1', name: 'Bash', input: { command: `curl -H "Authorization: token ${token}" https://api.github.com/user` } },
      { type: 'thinking', text: 'x'.repeat(262) + ' ' + token + ' tail' },
      { type: 'text', text: `The key is ${token}` }] } }))
    feed.session(sess('s', { type: 'turn', turn: { id: 'u', role: 'user', at: 2, blocks: [{ type: 'tool_result', toolUseId: 'c1', content: `401 bad credentials for ${token}\nsecond line`, isError: true }] } }))
    const all = JSON.stringify(out)
    ok('world.feed.8 a token never reaches a card: scrubbed in a summary, a thought, a message and a failure\'s detail — and BEFORE the clip, so one cut in half by the clip cannot slip the pattern',
      !/ghp_/.test(all) && /redacted github token/.test(all), all.slice(0, 400))
    // The window cuts as well as the clip. Blank space in front collapses, so what the cut left of a key would be all there is to read.
    const part = (key, keep) => [...Array(key.length + 4).keys()].map((n) => F.worldText(`key${' '.repeat(1999 - n)}${key} tail`, 280)).filter((t) => keep.test(t))
    const pem = `-----BEGIN RSA PRIVATE KEY-----\n${`${'MIIEowIBAAKCAQEAx7Vq'.repeat(3)}abc4\n`.repeat(60)}-----END RSA PRIVATE KEY-----`
    const got = { token: part(token, /ghp_/), url: part('postgres://amy:hunter2hunter2@db.example.com', /hunter/), pem: F.worldText(`here it is\n${pem}`, 280),
      // Exactly as long as the window with a word at its end, and one character more.
      ends: [F.worldText(`a${' '.repeat(1996)}end`, 280), F.worldText(`a${' '.repeat(1996)}end b`, 280)], one: F.worldText('x'.repeat(5000), 280).length,
      cjk: F.worldText(`ok ${'測'.repeat(5000)}`, 280).length, said: F.worldText('It must start with -----BEGIN PRIVATE KEY----- and that is why', 280),
      fetched: ['https://amy:hunter2hunter2@db.example.com/x', 'postgres://amy:hunter2hunter2@db.example.com/x/y', 'https://amy:hunter#2/hu?nter@db.example.com/x', 'https://amy:123/hu?nter@db.example.com/x'].map((url) => `${F.toolSummary('WebFetch', { url })} ${F.toolSummary('Read', { file_path: url })}`).join(' ') }
    ok('world.feed.window.1 a key the 2,000-character window cuts in half does not reach a card, at any place of the cut, nor does a private key longer than the window; a password in a fetched address does not show either; a whole word at the end stays, and so do one long word, a long line with no spaces and a sentence about a key',
      got.token.length === 0 && got.url.length === 0 && got.pem === 'here it is [redacted private key]' && got.ends.join('|') === 'a end|a end' && got.one === 280 && got.cjk === 280 && got.said.endsWith('and that is why') && !/hunter/.test(got.fetched) && got.fetched.includes('db.example.com') && F.toolSummary('WebFetch', { url: 'https://medium.com:443/@amy/x' }) === 'Fetch medium.com:443' && F.toolSummary('WebFetch', { url: 'https://[::1]:80/a' }) === 'Fetch [::1]:80' && F.toolSummary('WebFetch', { url: 'http://localhost:3000/@amy' }) === 'Fetch localhost:3000' && !/MIIE/.test(F.worldText(`KEY="${pem.replace(/\n/g, ' ')}"`, 280)), JSON.stringify(got).slice(0, 500))
    const res = out.find((e) => e.type === 'tool_result')
    ok('world.feed.9 a failure says why (its first line, clipped); a success says nothing of its content',
      res.payload.status === 'failed' && res.payload.detail.startsWith('401 bad credentials') && !/second line/.test(res.payload.detail))
    const { out: o2, feed: f2 } = mk()
    f2.session(sess('q', { type: 'turn', turn: { id: 'm', role: 'assistant', at: 1, blocks: [{ type: 'tool_use', id: 'c', name: 'Read', input: { file_path: '/a/b' } }] } }))
    f2.session(sess('q', { type: 'turn', turn: { id: 'u', role: 'user', at: 2, blocks: [{ type: 'tool_result', toolUseId: 'c', content: 'SECRET FILE BODY', isError: false }, { type: 'text', text: 'a person typed this' }] } }))
    ok('world.feed.10 a user\'s own words and a successful result\'s body never ride the feed', !/SECRET|person typed/.test(JSON.stringify(o2)) && o2.at(-1).payload.detail === undefined)
    const summaries = [
      ['Bash', { command: 'npm test -- auth\nmore' }, 'npm test -- auth more'],
      ['Grep', { pattern: 'refreshToken\\(' }, 'Search "refreshToken\\("'],
      ['WebFetch', { url: 'https://datatracker.ietf.org/doc/rfc9700/?x=1' }, 'Fetch datatracker.ietf.org'],
      ['Glob', { pattern: 'src/**/*.ts' }, 'Find src/**/*.ts'],
      ['mcp__x__y', { anything: 1 }, 'mcp__x__y'],
      ['Edit', {}, 'Edit']
    ]
    ok('world.feed.11 each tool is one line a person reads; a tool this does not know is its bare name, never a guess at its input',
      summaries.every(([name, input, want]) => F.toolSummary(name, input) === want), summaries.map(([n, i]) => F.toolSummary(n, i)).join(' | '))
  }

  {
    const { out, feed } = mk()
    feed.terminal({ panelId: 'T', state: 'busy' }, undefined)
    feed.terminal({ panelId: 'T', state: 'busy' }, 'claude-code')
    feed.terminal({ panelId: 'T', state: 'busy' }, 'claude-code')
    feed.terminal({ panelId: 'T', state: 'wants-you' }, 'claude-code')
    feed.terminal({ panelId: 'T', state: 'starting' }, 'claude-code')
    ok('world.feed.12 a terminal agent speaks status only — a plain shell (no agent kind) is not an agent and says nothing, a repeat changes nothing, needs-you is waiting_approval, and a CLI still booting is not live yet',
      words(out, 'T').join() === 'status:working,status:waiting_approval,status:idle' && out.every((e) => e.name === 'claude-code!'), words(out, 'T').join())
    const before = out.length
    feed.resend()
    ok('world.feed.13 resend() says every known agent\'s status again with a NEW seq (a view that just loaded is not an empty room)',
      out.length === before + 1 && out.at(-1).payload === 'idle' && out.at(-1).seq === out[before - 1].seq + 1)
    const store = [] ; const f3 = F.createWorldFeed({ emit: (e) => store.push(...e), now: () => 1, label: (id) => id, seqStart: 1_000_000 })
    f3.terminal({ panelId: 'T', state: 'busy' }, 'codex')
    ok('world.feed.14 a rebuilt feed can start its counters above the one it replaces (seqStart), the thing that lets the store hear a retry', store[0].seq === 1_000_000)
  }

  // End to end through the REAL store and the REAL liveness rule: what the room shows.
  {
    const { out, feed } = mk()
    feed.session(sess('live1', { type: 'status', status: 'streaming' }))
    feed.session(sess('live2', { type: 'status', status: 'streaming' }))
    feed.session(sess('live2', { type: 'status', status: 'ready' }))
    W.ingestAgentEvents(out)
    const live = ['live1', 'live2'].filter((id) => W.getAgent(id).status !== 'idle')
    ok('world.feed.15 through the real store, one agent working and one idle read as they are', live.join() === 'live1')
  }
}

// ── the link: main's send, its failure, and the retry ─────────────────────────
{
  const sent = []
  let loaded = true
  let throwOnEvents = false
  const reloadListeners = []
  const wc = {
    send: (channel, payload) => { if (channel === IPCC.IPC_EVENTS.WORLD_EVENTS && throwOnEvents) throw new Error('webContents destroyed'); sent.push({ channel, payload }) },
    on: (event, l) => { reloadListeners.push(l) }
  }
  let sessions = [{ id: 'k', status: 'streaming' }]
  let terminals = 0
  const link = WW.createWorldFeedLink({
    ready: () => loaded ? wc : null,
    live: () => wc,
    cwdOf: (id) => id === 'k' ? '/Users/me/work/api/' : undefined,
    sessions: () => sessions
  }, () => { terminals++ })
  const events = () => sent.filter((s) => s.channel === IPCC.IPC_EVENTS.WORLD_EVENTS).flatMap((s) => s.payload)
  link.session({ id: 'k', type: 'status', status: 'streaming' })
  ok('world.link.1 an event reaches the renderer on WORLD_EVENTS under the chat\'s folder name', events().length === 1 && events()[0].name === 'api' && link.status().state === 'live', JSON.stringify(events()))
  loaded = false
  link.session({ id: 'k', type: 'status', status: 'ready' })
  loaded = true
  ok('world.link.2 a send while the page is still loading is dropped without failing the link (it is not an error; the resend on load is how a reload catches up)', events().length === 1 && link.status().state === 'live')
  reloadListeners[0]()
  ok('world.link.3 the page finishing a load re-announces every agent\'s status', events().length === 2 && events().at(-1).payload === 'idle')

  const last = Math.max(...events().map((e) => e.seq))
  W.ingestAgentEvents(events())
  throwOnEvents = true
  link.session({ id: 'k', type: 'status', status: 'streaming' })
  const lost = link.status()
  const pushed = sent.filter((s) => s.channel === IPCC.IPC_EVENTS.WORLD_CONNECTION)
  ok('world.link.4 a feed that throws becomes a LOST connection with its reason, pushed once to the renderer — and never throws back at the agent runtime that called it',
    lost.state === 'lost' && lost.reason === 'webContents destroyed' && pushed.length === 1 && pushed[0].payload.state === 'lost')
  throwOnEvents = false
  const n = events().length
  link.session({ id: 'k', type: 'status', status: 'ready' })
  ok('world.link.5 while lost, nothing more is translated (a half-updated tracker must not keep speaking)', events().length === n)

  sessions = [{ id: 'k', status: 'streaming' }]
  const answer = link.retry()
  const after = events().slice(n)
  W.ingestAgentEvents(after)
  ok('world.link.6 retry rebuilds the feed, answers live, pushes live, asks the runtime and the PTY manager to say their agents again — and the new seqs start ABOVE the old, so the store hears them (the room is not frozen under a live banner)',
    answer.state === 'live' && link.status().state === 'live' && sent.at(-1).channel !== undefined && terminals === 1 &&
      after.length >= 1 && after.every((e) => e.seq > last) && W.getAgent('k').status === 'working',
    JSON.stringify({ last, after: after.map((e) => e.seq), status: W.getAgent('k').status }))
}

// ── wiring: every hook is a second reader, placed AFTER what it observes ─────
{
  const text = (f) => readFileSync(join(root, f), 'utf8')
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const rt = strip(text('src/main/bootstrap/agent-runtime.ts'))
  const sendAt = rt.indexOf('webContents.send(IPC_EVENTS.AGENT_EVENT, event)'), hookAt = rt.indexOf('state.worldFeed?.session(event)')
  const pty = strip(text('src/main/pty-manager.ts'))
  const ptySend = pty.indexOf('target.send(channel, payload)'), ptyHook = pty.indexOf('this.onAgentState(update, this.sessions.get(update.panelId)?.agent)')
  const idx = strip(text('src/main/index.ts'))
  ok('world.wire.1 the agent runtime hands each event to the feed AFTER the sends it already made — the runtime\'s order and timing are not changed, and the feed is a second reader',
    sendAt > 0 && hookAt > sendAt && /state\.presence\?\.agentEvent\(event\)/.test(rt.slice(0, sendAt)))
  ok('world.wire.2 the PTY manager hands each agent:state to its observer AFTER the send, inside a try/catch that swallows a throw — an agent state is never delayed or lost to the feed',
    ptySend > 0 && ptyHook > ptySend && /try \{ this\.onAgentState/.test(pty) && /catch \{/.test(pty.slice(ptyHook, ptyHook + 200)) &&
      /if \(target && !target\.isDestroyed\(\)\) target\.send\(channel, payload\)/.test(pty))
  ok('world.wire.3 main builds the feed through MainState (read at use), points the PTY observer at it, and registers the status and retry doors',
    /state\.worldFeed = createWorldFeedWiring\(state, \(\) => stores\.ptyManager\.resendStates\(\)\)/.test(idx) &&
      // M701 re-pin: the observer is one slot and now serves the local event
      // log too, so it is a block; the feed is still its FIRST reader, read at use.
      /stores\.ptyManager\.onAgentState = \(update, agent\) => \{\s*state\.worldFeed\?\.terminal\(update, agent\)/.test(idx) &&
      /status: \(\) => state\.worldFeed\?\.status\(\)/.test(idx) && /ipcMain\.handle\(IPC\.WORLD_RETRY/.test(text('src/main/ipc.ts')) && /ipcMain\.handle\(IPC\.WORLD_STATUS/.test(text('src/main/ipc.ts')))
  ok('world.wire.4 SIMULATE_AGENTS still works beside the real feed — the simulator is untouched and still gated on its own flag in main\'s env',
    /SIMULATE_AGENTS !== 'true'/.test(text('src/main/bootstrap/world-sim-wiring.ts')) && /worldSim = startWorldSimWiring\(state\)/.test(idx))
  ok('world.wire.5 the channels are declared once and carried by the bridge: WORLD_CONNECTION as an event, WORLD_STATUS and WORLD_RETRY as invokes, and the project index lists them',
    IPCC.IPC_EVENTS.WORLD_CONNECTION === 'world:connection' && IPCC.IPC.WORLD_STATUS === 'world:status' && IPCC.IPC.WORLD_RETRY === 'world:retry' &&
      ['world:events', 'world:connection', 'world:status', 'world:retry'].every((ch) => new RegExp(`(^|\\s)${ch}(\\s|$)`).test(text('CLAUDE.md'))) && /IPC_EVENTS\.WORLD_CONNECTION/.test(text('src/preload/index.ts')) && /IPC\.WORLD_RETRY/.test(text('src/preload/index.ts')))
}

// ── M425: the journal ───────────────────────────────────────────────────
{
  const e = (agentId, seq, ts, type, payload, name) => ({ agentId, seq, ts, type, payload, ...(name ? { name } : {}) })
  const raw = [
    e('a', 1, 100, 'status', 'working', 'Ana'), e('b', 1, 150, 'status', 'working', 'Ben'),
    e('a', 2, 200, 'tool_call', { tool: 'Edit', summary: 'Edit x.ts', status: 'started', callId: 'c', path: 'src/x.ts' }),
    e('b', 2, 250, 'tool_result', { tool: 'Bash', summary: 'npm test', status: 'failed', detail: '1 failed' }),
    e('a', 3, 300, 'status', 'waiting_approval'), e('b', 3, 350, 'error', { message: 'rate limited' }),
    e('a', 4, 400, 'status', 'working'), e('a', 5, 500, 'message', { text: 'Done: expiry in ms.' })
  ]
  // A journal line is the event and when the room GOT it (here: its own stamp).
  const j = raw.map((event) => ({ at: event.ts, event }))
  const at250 = RP.foldTo(j, 250)
  const stepped = RP.foldTo(j, 400, RP.foldTo(j, 250))
  const fresh = RP.foldTo(j, 400)
  ok('world.replay.1 the room as of t is the live reducer folded over the journal up to t, by ARRIVAL (what the room showed when) — forward from the last fold when t moves on, from the start when it goes back — and both roads give the same room',
    at250.records.get('a').status === 'working' && at250.records.get('b').events.length === 2 && at250.ids.join() === 'a,b' &&
      JSON.stringify([...stepped.records]) === JSON.stringify([...fresh.records]) && RP.foldTo(j, 200, fresh).next === 3 && fresh.records.get('a').status === 'working' && fresh.records.get('b').status === 'error')
  const big = Array.from({ length: 30 }, (_, i) => ({ at: i * 1000, event: e('a', i, i * 1000, 'thought', { text: `${i}` }) }))
  ok('world.replay.2 the journal keeps the last hour and at most JOURNAL_MAX, dropping from the front, and is the same array when nothing goes',
    RP.trimJournal(big, 29_000, 10).length === 10 && RP.trimJournal(big, 29_000, 10)[0].event.seq === 20 && RP.trimJournal(big, 29_500, 100, 10_000).length === 10 &&
      RP.trimJournal(big, 29_000) === big)
  // The store's past room.
  // Real arrivals, a few ms apart: the journal's arrival clock only rises.
  const spin = (ms) => { const until = Date.now() + ms; while (Date.now() < until) { /* wait */ } }
  W.ingestAgentEvents([e('replay-x', 1, Date.now(), 'status', 'working', 'Rx')])
  spin(15)
  const t0 = Date.now()
  spin(15)
  W.ingestAgentEvents([e('replay-x', 2, Date.now(), 'thought', { text: 'later' })])
  W.setReplayAt(t0)
  const past = W.getAgent('replay-x')
  W.ingestAgentEvents([e('replay-x', 3, Date.now(), 'status', 'thinking')])
  const heldStill = W.getAgent('replay-x') === past
  const nowInPast = W.worldNow()
  W.setReplayAt(null)
  ok('world.replay.4 while a person looks at the past, every read answers from the fold (the agent as it was), live events keep arriving but the past room holds still, the room\'s clock is the past moment, and Live shows everything that came meanwhile',
    past !== undefined && past.events.length === 1 && heldStill && nowInPast === t0 && W.getAgent('replay-x').status === 'thinking' && W.replayAt() === null && W.getJournal().some((x) => x.event.agentId === 'replay-x' && x.event.seq === 3))
}

// ── one subscriber ──────────────────────────────────────────────────────────
{
  const files = readdirSync(join(root, 'src/renderer'), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts'))
  const leaks = files.filter((f) => f !== join('feed', 'agent-world-store.ts') && /\.onEvents\(|canvas\.world\b/.test(readFileSync(join(root, 'src/renderer', f), 'utf8')))
  ok('world.door.3 the store is the one reader of the feed: no other renderer file subscribes to it', leaks.length === 0, leaks.join())
}

const failures = results.filter((r) => !r.pass)
console.log(`\n${results.length - failures.length}/${results.length} checks passed`)
process.exitCode = failures.length ? 1 : 0
