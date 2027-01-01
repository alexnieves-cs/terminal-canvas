'use strict'
/* Run with: node scripts/verify-one-agents.cjs
   M1250. A room whose agents run on different CLIs and models.

   The agents here are stand-ins that speak each vendor's own protocol: argv and
   JSONL for codex, a line on stdin for claude, JSON-RPC for gemini. The app's
   own are the session manager, the adapters, the codecs, the runner, its hands
   and the review engine, over a real repository. The canvas is not here: its
   two verbs (`startWork`, `beginNewChat`), the bridge and the rooms' file are
   small ones made below. The codex one
   keeps the real one's sandbox, which is the part that fails without a word:
   an agent that cannot write says it is done all the same. */
const { buildSync } = require('esbuild')
const { execFile, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-agents.cjs')
globalThis.window = { canvas: {}, addEventListener() {}, removeEventListener() {} }
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/rooms'
    export * from './src/shared/agent-engine'
    export { carryTeammate, emptyTeammate } from './src/shared/teammates'
    export { parseTeammates } from './src/shared/layout-schema/catalogues'
    export { BACKENDS, BACKEND_IDS } from './src/shared/agent-backends'
    export { BACKEND_ADAPTERS } from './src/main/backend-adapters'
    export { AgentSessionManager } from './src/main/agent-session'
    export { applyChatEvent, seedChat, getChat } from './src/renderer/chat/chat-store'
    export { createRunner } from './src/renderer/one/room/run'
    export { handsOf } from './src/renderer/one/room/hands'
    export { createRoomsClient } from './src/renderer/rooms/rooms-client'
    export { createReviewEngine } from './src/main/review-engine'
    export { createReviewCommitter } from './src/main/review-commit'
    export { createClashReader } from './src/main/lane-merge'
    export { createWatchRunner } from './src/main/watch-runner'
    export { indexToolFiles } from './src/shared/tool-index'
    export { toolArgument } from './src/renderer/chat/chat-model'
    export { watcherArgv } from './src/shared/task-flow'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['electron'], loader: { '.css': 'empty', '.woff2': 'empty' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const M = require(out)
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'tc-agents-')))
const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const gitRun = (args, o = {}) => new Promise((done) => execFile('git', args, { encoding: o.encoding ?? 'utf8', maxBuffer: 1 << 26, env: { ...process.env, ...(o.env ?? {}) } }, (e, stdout, stderr) => done({ ok: !e, code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, stdout, stderr })))
// One clock for the room, the conversations and the store. It runs 20 seconds ahead once a room is set up, so the
// runner's own waits (a check that just began, a turn that just ended) are over without a real 20 seconds.
const clock = Date.now
let skew = 0
Date.now = () => clock() + skew
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const say = (x) => JSON.stringify(x)?.slice(0, 1800)
const V = (verdict, ...findings) => `Done.\n${JSON.stringify({ verdict, findings })}`
const good = 'module.exports = (a, b) => a + b\n'
const check = async (id, fn) => { try { const r = await fn(); const pass = r === true || r?.pass === true; ok(id, pass, pass ? '' : say(r)) } catch (e) { ok(id, false, e.stack) } }

/* ── The stand-ins ── */

/** `turn(cli, cwd, words, canWrite)` answers with what the agent says. */
function runnerOf(turn, spawns) {
  return (spec) => {
    const cli = spec.command.split('/').pop(), data = [], exits = []
    const emit = (o) => { for (const f of data) f(`${JSON.stringify(o)}\n`) }
    const exit = (code) => { for (const f of exits) f({ code, signal: null }) }
    const rec = { cli, args: spec.args, cwd: spec.cwd, prompts: [], wrote: [] }
    spawns.push(rec)
    const go = async (words, can) => { rec.prompts.push(words); rec.wrote = []; await sleep(2); return turn(cli, spec.cwd, words, can, rec) }
    if (cli === 'codex') void (async () => {
      const at = spec.args.indexOf('resume'), resumed = at !== -1
      const flag = (n) => (spec.args.includes(n) ? spec.args[spec.args.indexOf(n) + 1] : undefined)
      // As 0.180.0 does it: `exec resume` has no --sandbox and refuses it, and without the setting it is read-only again.
      if (resumed && spec.args.includes('--sandbox')) { await sleep(1); exit(2); return }
      // And in a folder that is no repository it starts nothing without this, in any turn.
      if (!fs.existsSync(join(spec.cwd, '.git')) && !spec.args.includes('--skip-git-repo-check')) { await sleep(1); exit(1); return }
      const sandbox = resumed ? /sandbox_mode="([^"]*)"/.exec(spec.args.join(' '))?.[1] : flag('--sandbox')
      const text = await go(spec.args.at(-1), sandbox === 'workspace-write')
      let k = 0 // codex counts from 0 in every process
      emit({ type: 'thread.started', thread_id: resumed ? spec.args.at(-2) : `thread-${spawns.length}` }); emit({ type: 'turn.started' })
      if (rec.wrote.length > 0) emit({ type: 'item.completed', item: { id: `item_${k++}`, type: 'file_change', changes: rec.wrote.map((path) => ({ path, kind: 'update' })), status: 'completed' } })
      emit({ type: 'item.completed', item: { id: `item_${k++}`, type: 'agent_message', text } })
      emit({ type: 'turn.completed', usage: { input_tokens: 9, cached_input_tokens: 0, output_tokens: 1 } }); exit(0)
    })()
    return {
      pid: spawns.length, onData: (f) => data.push(f), onExit: (f) => exits.push(f), kill: () => setTimeout(() => exit(null), 1),
      write: (text) => { for (const line of text.split('\n').filter(Boolean)) {
        const m = JSON.parse(line)
        if (cli === 'claude' && m.type === 'user') void (async () => {
          const words = m.message.content.map((b) => b.text ?? '').join('')
          const id = 'claude-session', said = await go(words, true)
          emit({ type: 'system', subtype: 'init', session_id: id, model: 'm', cwd: spec.cwd, tools: [] })
          emit({ type: 'assistant', session_id: id, message: { id: `m${Math.random()}`, model: 'm', role: 'assistant', content: [...rec.wrote.map((file_path, i) => ({ type: 'tool_use', id: `t${i}-${Math.random()}`, name: 'Write', input: { file_path, content: 'x' } })), { type: 'text', text: said }], usage: { input_tokens: 1, output_tokens: 1 } } })
          emit({ type: 'result', subtype: 'success', is_error: false, session_id: id, result: said, num_turns: 1, total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 } })
        })()
        if (cli === 'gemini' && m.method !== undefined) void (async () => {
          const answer = (result) => emit({ jsonrpc: '2.0', id: m.id, result })
          await sleep(1)
          if (m.method === 'initialize') answer({ protocolVersion: 1, agentCapabilities: { loadSession: true } })
          if (m.method === 'session/new') answer({ sessionId: 'gemini-session' })
          if (m.method === 'session/prompt') {
            const said = await go(m.params.prompt.map((p) => p.text ?? '').join(''), true)
            emit({ jsonrpc: '2.0', method: 'session/update', params: { sessionId: 'gemini-session', update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: said } } } })
            answer({ stopReason: 'end_turn' })
          }
        })()
      } }
    }
  }
}

/* ── A room in the app, without its window ── */
let n = 0
async function world({ mates, script, item = {}, binaries = ['claude', 'codex', 'gemini'] }) {
  const id = `r${n += 1}`, root = join(base, id), lane = join(base, `${id}-lane`)
  fs.mkdirSync(root)
  git(root, 'init', '-q', '-b', 'main'); git(root, 'config', 'user.name', 't'); git(root, 'config', 'user.email', 't@example.invalid')
  fs.writeFileSync(join(root, 'add.js'), 'module.exports = () => 0\n'); fs.writeFileSync(join(root, 'ok.test.sh'), 'node -e "process.exit(require(\'./add.js\')(1,2)===3?0:1)"\n')
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'first')
  skew = 0
  const now = () => Date.now()
  const spawns = [], panels = [], items = [{ id: `${id}t`, title: 'Add two numbers', checks: ['sh ok.test.sh'], ...item }]
  const itemId = items[0].id, steps = {}; for (const [k, v] of Object.entries(script)) steps[k] = [...v]
  const roster = mates.map(([name, engine]) => ({ ...M.emptyTeammate(name, name), places: [root], ...(engine === undefined ? {} : { engine: { by: 'lead', at: 1, ...engine } }) }))
  const turn = (_cli, cwd, words, can, rec) => {
    const whose = panels.find((p) => p.busy)?.chat.teammateId
    const step = steps[whose]?.shift()
    return step === undefined ? 'I have nothing to say.' : step({ words, put: (f, t) => { if (can) { fs.writeFileSync(join(cwd, f), t); rec.wrote.push(join(cwd, f)) } } })
  }
  const manager = new M.AgentSessionManager({
    runner: runnerOf(turn, spawns), command: '/bin/claude', env: {}, coalesceMs: 0, newSessionId: () => crypto.randomUUID(), now,
    binaries: Object.fromEntries(binaries.map((b) => [b, { command: `/bin/${b}` }]))
  })
  manager.subscribe((e) => M.applyChatEvent(e))
  const engine = M.createReviewEngine({ run: gitRun, baselineOf: () => undefined, peersInRepo: () => 0 })
  const commit = M.createReviewCommitter({ run: gitRun, tempIndexPath: () => join(base, `i${Math.random()}`), removeTempIndex: (p) => fs.rmSync(p, { force: true }), identityOf: (r, b) => engine.identityOf(r, b) })
  const watchers = new Map()
  const watch = M.createWatchRunner({ now, ledger: { append() {} }, onState() {}, identityOf: (c) => engine.identityAtHead(c), spawn: (spec, h) => { const c = execFile(spec.command, [...spec.args], { cwd: spec.cwd }); c.stdout.on('data', h.onData); c.on('exit', (code, sig) => h.onExit(code, sig)); return { kill() {} } } })
  const open = ({ cwd, teammateId, ...o }) => {
    if (o.backend !== undefined && o.appendSystemPrompt !== undefined && !M.BACKENDS[o.backend].appendsPrompt) return { kind: 'refused', reason: M.BACKENDS[o.backend].reasons.noPrompt }
    const panelId = `${id}c${panels.length + 1}`
    const spec = { cwd, teammateId, ...(o.backend === undefined ? {} : { backend: o.backend }), ...(o.agentOptions === undefined ? {} : { agentOptions: o.agentOptions }) }
    panels.push({ kind: 'chat', rect: { id: panelId }, chat: spec })
    M.seedChat(panelId, { snapshot: manager.create({ id: panelId, ...spec, ...(o.appendSystemPrompt === undefined ? {} : { appendSystemPrompt: o.appendSystemPrompt }) }), turns: [] })
    return { kind: 'spawned', id: panelId }
  }
  // One agent has the work at a time, so whoever was told last is whoever is asked.
  const send = async (panelId, text) => { for (const p of panels) p.busy = p.rect.id === panelId; return manager.send(panelId, text, []) }
  const made = M.newRoom({ id, name: 'Adding', goal: 'Add', at: 1 }).value
  let stored = M.makeMove([made], { kind: 'plan', roomId: id, work: [{ itemId }] }, { id: 'p', at: 1, by: 'you' }).value
  for (const [a] of mates) stored = M.makeMove(stored, { kind: 'hire', roomId: id, agentId: `t:${a}` }, { id: `h${a}`, at: 1, by: 'you' }).value
  const rooms = M.createRoomsClient({ list: async () => structuredClone(stored), save: async (_w, s) => { stored = stored.map((r) => { const x = s.rooms.find((y) => y.id === r.id); return x === undefined ? r : { ...x, rev: r.rev + 1 } }); return { kind: 'saved', rooms: structuredClone(stored) } } }, 'w')
  await rooms.load()
  const doors = {
    worktree: { list: async () => (fs.existsSync(lane) ? [{ id: 'wt', path: lane, root, panelId: panels[0]?.rect.id }] : []) },
    review: {
      across: async () => ({ kind: 'across', root, sections: [{ panelId: panels[0]?.rect.id, path: lane, base: git(lane, 'merge-base', 'HEAD', git(root, 'rev-parse', 'HEAD')) }] }),
      at: (s) => engine.reviewAt({ root: s.repoRoot, sha: s.baselineSha }, ''), diff: async () => ({ kind: 'none' }),
      identity: async (r) => (await engine.identityOf(r.root, r.base)) ?? null, commit
    },
    lane: { clashes: M.createClashReader({ run: gitRun, commonRootOf: (p) => engine.commonRootOf(p) }), update: async () => ({ kind: 'current' }) },
    board: { laneStatus: async (r) => ({ kind: 'lane', ...(await engine.laneStatus(r.path, r.root)) }) },
    agentSession: { send, interrupt: async (p) => manager.interrupt(p), terminate: async (p) => manager.terminate(p), cancelQueued: async (p) => manager.cancelQueued(p) },
    watcher: { list: async () => [...watchers.keys()].map((w) => ({ id: w, ...watch.stateOf(w) })), run: async (w) => watch.fire(w) }
  }
  const live = { current: {
    workspaceId: 'w', rooms, teammates: roster, workItemsRef: { current: items }, panelsRef: { current: panels },
    taskContextFor: () => ({ watchers: [...watchers].map(([w, a]) => ({ id: w, cwd: lane, ...a })), onRunChecks: async (_i, command) => { const a = M.watcherArgv(command), w = `${id}w${watchers.size + 1}`; watchers.set(w, a); watch.add({ id: w, cwd: lane, trigger: { kind: 'manual' }, ...a }); watch.fire(w); return null } }),
    // The canvas's verb, as far as this goes: a folder, and a conversation started on the agent's own engine.
    paletteActions: { startWork: async (_i, teammateId) => {
      git(root, 'worktree', 'add', '-q', '-b', id, lane)
      const r = open({ cwd: lane, teammateId, ...M.startOn(live.current.teammates.find((t) => t.id === teammateId), items[0], true) })
      Object.assign(items[0], { panelId: r.id, worktreeId: 'wt' })
      await send(r.id, 'Add two numbers')
      return { kind: 'started', panelId: r.id }
    } },
    beginNewChat: async (o) => open(o)
  } }
  const w = {
    id, root, lane, spawns, panels, items, live, manager,
    state: () => M.handoverState(stored[0].handovers.find((h) => h.itemId === itemId)), events: () => stored[0].handovers.find((h) => h.itemId === itemId)?.events ?? [],
    kinds: () => w.events().map((e) => e.kind).join(' '), chatOf: (mate) => panels.filter((p) => p.chat.teammateId === mate).pop()?.chat,
    you: async (event) => { const r = await rooms.change((rs) => { const x = M.recordHandover(rs[0], itemId, { at: now(), ...event }, []); return x.ok ? { ok: true, value: [x.value] } : x }); if (!r.ok) throw new Error(r.reason) },
    until: async (test, tries = 400) => { for (let i = 0; i < tries; i += 1) { globalThis.window.canvas = doors; await runner.look(); if (test(w.state())) return true; await sleep(10) } return false }
  }
  const runner = M.createRunner({ ...M.handsOf(live, 'w', rooms), now })
  skew = 20_000
  return w
}
const over = (s) => s.stage === 'deciding' || s.blocked !== undefined
const said = (w) => ({ kinds: w.kinds(), blocked: w.state().blocked, spawns: w.spawns.map((s) => [s.cli, s.args.filter((a) => a.length < 60)]) })

;(async () => {
  await check('one-agents.mixed.1 one room, three makers: claude builds, codex breaks, gemini reads, claude fixes, each on its own CLI and model', async () => {
    const w = await world({
      mates: [['ann', { model: 'small-1' }], ['bob', { backend: 'codex', model: 'other-2' }], ['cat', { backend: 'gemini' }]],
      script: {
        ann: [(x) => { x.put('add.js', 'module.exports = (a, b) => a + Math.abs(b)\n'); return 'It adds.' }, (x) => { x.put('add.js', good); return 'It ignored the sign of b.' }],
        bob: [(x) => { x.put('neg.test.sh', 'node -e "process.exit(require(\'./add.js\')(1,-2)===-1?0:1)"\n'); return V('broken', 'add(1, -2) gives 3') }, () => V('held')],
        cat: [() => V('clean', 'It adds.')]
      }
    })
    await w.until(over)
    const by = (c) => w.spawns.filter((s) => s.cli === c), ann = by('claude'), bob = by('codex'), cat = by('gemini')
    const found = w.events().find((e) => e.kind === 'found')
    return {
      pass: w.kinds() === 'assigned built assigned found assigned fixed assigned held assigned read' && found.agent === 't:bob' && git(w.lane, 'ls-files').includes('neg.test.sh') &&
        ann.length === 1 && ann[0].args[ann[0].args.indexOf('--model') + 1] === 'small-1' &&
        bob.length === 2 && bob.every((s) => s.args[s.args.indexOf('--model') + 1] === 'other-2') && cat.length === 1 && cat[0].args.join() === '--acp',
      ...said(w), files: git(w.lane, 'ls-files')
    }
  })
  await check('one-agents.mixed.2 codex builds and fixes: it can write in its first turn and in the turns after it', async () => {
    const w = await world({
      mates: [['ann', { backend: 'codex' }], ['bob', {}], ['cat', {}]],
      script: { ann: [(x) => { x.put('add.js', 'module.exports = () => 3\n'); return 'Done.' }, (x) => { x.put('add.js', good); return 'It always said 3.' }], bob: [() => V('broken', 'add(2, 2) gives 3'), () => V('held')], cat: [() => V('clean', 'fine')] }
    })
    await w.until(over)
    const turns = M.getChat(w.panels[0].rect.id).turns.map((t) => t.role + t.blocks.map((b) => b.text ?? b.type).join('|'))
    const texts = ['Done.', 'It always said 3.'].map((x) => turns.findIndex((t) => t.startsWith('assistant') && t.endsWith(x)))
    return { pass: w.state().stage === 'deciding' && w.state().blocked === undefined && !w.kinds().includes('changed') && fs.readFileSync(join(w.lane, 'add.js'), 'utf8') === good && texts[0] >= 0 && texts[1] > texts[0] && w.spawns.filter((s) => s.cli === 'codex').every((s) => s.args.includes('approval_policy="never"')), turns: turns.map((t) => t.slice(0, 60)), ...said(w) }
  })
  await check('one-agents.keep.1 a change is for the next piece of work: whoever is in the middle of one goes on with what it began with', async () => {
    const w = await world({
      mates: [['ann', { model: 'small-1' }], ['bob', {}], ['cat', {}]],
      script: { ann: [(x) => { x.put('add.js', 'module.exports = () => 3\n'); return 'Done.' }, (x) => { x.put('add.js', good); return 'Fixed.' }], bob: [() => V('broken', 'add(2, 2) gives 3'), () => V('held')], cat: [() => V('clean', 'fine')] }
    })
    await w.until((s) => s.stage === 'breaking')
    w.live.current.teammates = w.live.current.teammates.map((t) => (t.id === 'bob' || t.id === 'ann' ? M.changeEngine(t, { backend: 'codex', model: 'other-2' }, { by: 'you', at: 5 }).teammate : t))
    await w.until(over)
    return { pass: w.state().stage === 'deciding' && w.chatOf('ann').backend === undefined && w.chatOf('ann').agentOptions.model === 'small-1' && w.panels.filter((p) => p.chat.teammateId === 'ann').length === 1 && w.chatOf('bob').backend === 'codex' && w.chatOf('bob').agentOptions.model === 'other-2', ann: w.chatOf('ann'), bob: w.chatOf('bob'), ...said(w) }
  })
  await check('one-agents.task.1 an agent nobody chose anything for runs on what the task says, or on the default', () => {
    const plain = M.startOn({}, {}, true), task = M.startOn(undefined, { backend: 'copilot' }, true), own = M.startOn({ engine: { backend: 'claude', by: 'you', at: 1 } }, { backend: 'copilot' }, true)
    return { pass: say(plain) === '{}' && task.backend === 'copilot' && say(own) === '{}', plain, task, own }
  })
  await check('one-agents.model.1 every CLI that is said to take a model is told it, on its first turn and after it', () => {
    const bad = M.BACKEND_IDS.filter((b) => {
      const { agentOptions } = M.startOn({ engine: { backend: b, model: 'some-model', by: 'you', at: 1 } }, {}, true), a = M.BACKEND_ADAPTERS[b]
      const told = [false, true].map((resume) => [...a.args({ cwd: '/w', text: 'x', sessionId: 's', resume, agentOptions }), a.openSession?.({ sessionId: 's', cwd: '/w', carry: '', agentOptions }, resume) ?? ''].join(' ').includes('some-model'))
      return told.some((t) => t !== M.BACKENDS[b].takesModel)
    })
    return { pass: bad.length === 0, bad }
  })
  await check('one-agents.sandbox.1 a codex chat with no folder stays read-only after its first message, by a flag codex has there', () => {
    const args = (resume) => M.BACKEND_ADAPTERS.codex.args({ cwd: '/w', text: 'x', sessionId: 's', resume, sandbox: true, agentOptions: { sandbox: 'workspace-write' } }).join(' ')
    return { pass: args(false).includes('--sandbox read-only -- x') && !args(false).includes('workspace-write') && args(true).includes('-c sandbox_mode="read-only"') && !args(true).includes('--sandbox') && args(true).includes('--skip-git-repo-check'), first: args(false), later: args(true) }
  })

  await check('one-agents.dash.1 a message that begins with a dash reaches codex as words, and one that is only a dash is not taken for stdin', () => {
    const args = (text, resume) => M.BACKEND_ADAPTERS.codex.args({ cwd: '/w', text, sessionId: 's', resume })
    const got = [false, true].flatMap((r) => ['--help me', '-'].map((t) => args(t, r)))
    return { pass: got.every((a) => a.at(-1) !== '-' && a.indexOf('--') >= 0 && a.indexOf('--') < a.length - 1) && got[0].at(-1) === '--help me' && got[2].at(-1) === '--help me', got }
  })

  await check('one-agents.record.2 what codex changed, called and did not say is in its conversation, and its second answer does not take the place of its first', () => {
    const line = (item) => `${JSON.stringify({ type: 'item.completed', item })}\n`
    const read = (item, run = 'a') => M.BACKEND_ADAPTERS.codex.parseChunk(line(item), '', { sessionId: 's', run }).events
    const edit = read({ id: 'item_0', type: 'file_change', changes: [{ path: '/w/a.js', kind: 'add' }], status: 'completed' })
    const tool = read({ id: 'item_1', type: 'mcp_tool_call', server: 'gh', tool: 'merge', arguments: { pr: 1 }, status: 'completed', result: { content: [{ type: 'text', text: 'ok' }] } })
    const helper = read({ id: 'item_2', type: 'collab_tool_call', tool: 'spawn_agent' })[0], thought = read({ id: 'item_3', type: 'reasoning', text: 'x' })[0]
    const failed = [{ type: 'file_change', changes: [], status: 'failed' }, { type: 'mcp_tool_call', status: 'failed' }].every((x) => read(x)[1].blocks[0].isError === true) && edit[1].blocks[0].isError === false
    const looked = read({ type: 'web_search', query: 'q' })[0].blocks[0], two = { changes: [{ path: '/w/a.js' }, { path: '/w/b.js' }] }
    const touched = M.indexToolFiles([{ id: 't', at: 1, role: 'assistant', blocks: [{ type: 'tool_use', id: 'u', name: 'edit', input: two }] }]).map((t) => t.path).join()
    const ids = ['a', 'b'].map((run) => read({ id: 'item_0', type: 'agent_message', text: 'x' }, run)[0].messageId)
    return { pass: edit[0].blocks[0].name === 'edit' && edit[0].blocks[0].input.changes[0].path === '/w/a.js' && edit[1].blocks[0].content === '' && tool[0].blocks[0].name === 'gh.merge' && tool[1].blocks[0].content === 'ok' && helper.blocks[0].type === 'unknown' && thought.type === 'ignored' && ids[0] !== ids[1] && failed && looked.name === 'WebSearch' && touched === '/w/a.js,/w/b.js' && M.toolArgument(two) === '/w/a.js and 1 more', arg: M.toolArgument(two), failed, looked, touched, edit, tool, helper, ids }
  })

  const ann = M.emptyTeammate('ann', 'Ann'), on = (t, to, how = {}) => M.changeEngine(t, to, { by: 'lead', at: 2, ...how })
  await check('one-agents.change.1 a change says who made it and why, and one step back is always there', () => {
    const a = on(ann, { backend: 'codex', model: 'big' }, { why: 'It breaks what claude builds' }).teammate, b = on(a, { model: 'small' }).teammate, back = M.undoEngine(b, 9).teammate
    return { pass: a.engine.why === 'It breaks what claude builds' && a.engine.by === 'lead' && back.engine.backend === 'codex' && back.engine.model === 'big' && back.engine.by === 'you' && !M.undoEngine(back, 9).ok && say(M.startOn(M.undoEngine(a, 9).teammate, {}, true)) === '{}' && M.startOn(M.undoEngine(a, 9).teammate, { backend: 'codex' }, true).backend === 'codex' && M.startOn(on(ann, { backend: 'claude' }).teammate, { backend: 'codex' }, true).backend === undefined, a, b, back }
  })
  await check('one-agents.change.2 the lead leaves alone what you fixed, and you may still change it', () => {
    const fixed = on(ann, { model: 'big' }, { by: 'you', fixed: true }).teammate, no = on(fixed, { model: 'small' }), kept = on(on(ann, { model: 'big' }).teammate, { model: 'big' }, { by: 'you', fixed: true }).teammate
    const back = M.undoEngine(on(fixed, { model: 'small' }, { by: 'you' }).teammate, 9).teammate, cheat = on(ann, { model: 'big' }, { fixed: true }).teammate
    return { pass: back.engine.model === 'big' && back.engine.fixed === true && cheat.engine.fixed === undefined && !no.ok && /You fixed/.test(no.reason) && on(fixed, { model: 'small' }, { by: 'you' }).ok && kept.engine.fixed === true && say(kept.engine.before) === '{}', no, kept, back, cheat }
  })
  await check('one-agents.change.3 a model a CLI cannot be told, and a name that would be a flag, are refused in words', () => {
    const acp = on(ann, { backend: 'gemini', model: 'big' }), flag = on(ann, { model: '--yolo' })
    return { pass: !acp.ok && /gemini chooses its own model/.test(acp.reason) && !flag.ok, acp, flag }
  })
  await check('one-agents.record.1 what an agent runs on survives the file, and a bad one costs only itself', () => {
    const t = on(on(ann, { backend: 'codex', model: 'big' }, { why: 'w' }).teammate, { model: 'small' }, { by: 'you', fixed: true, why: 'mine' }).teammate, warnings = []
    const read = (engine) => M.parseTeammates([{ ...ann, engine }], warnings)[0]
    const bad = [{ backend: 'nobody', by: 'you', at: 1 }, { model: '--yolo', by: 'you', at: 1 }, { by: 'me', at: 1 }, 'codex', null].map(read)
    return { pass: say(read(JSON.parse(JSON.stringify(t.engine))).engine) === say(t.engine) && say(M.carryTeammate(t).engine) === say(t.engine) && bad.every((b) => b.name === 'Ann' && !('engine' in b)) && warnings.length === 5 && !('engine' in M.carryTeammate(ann)), read: read(t.engine), bad, warnings }
  })
  await check('one-agents.lane.1 only a step in its task\'s lane may write without asking: with no lane, a lane that is gone, or a folder of its own it starts as Codex would', () => {
    const at = (lane, cwd) => M.startStep(undefined, { backend: 'codex' }, lane, cwd)
    const free = [at('/w/lane', '/w/lane'), at('/w/lane', '/w/lane/src')], held = [at(undefined, undefined), at('', undefined), at('', '/'), at('/w/lane', undefined), at('/w/lane', '/w'), at('/w/lane', '/w/lane-2'), at('/w/lane', '/w/lane/../main'), at('/w/lane', '/home/me')]
    return { pass: free.every((o) => o.agentOptions?.sandbox === 'workspace-write') && held.every((o) => o.backend === 'codex' && o.agentOptions === undefined), free, held }
  })
  await check('one-agents.lane.2 a folder that is gone becomes the home folder, and the right to write does not go along', () => {
    const spec = { id: 'p', cwd: '/w/lane/nope', agentOptions: { ...M.BACKENDS.codex.laneOptions, model: 'm' } }, moved = M.optionsWhere(spec, false)
    const main = fs.readFileSync(join(ROOT, 'src/main/bootstrap/agent-handlers.ts'), 'utf8')
    return { pass: moved.agentOptions.sandbox === 'read-only' && moved.agentOptions.model === 'm' && M.optionsWhere(spec, true) === spec && !('agentOptions' in M.optionsWhere({ id: 'p' }, false)) && main.includes('manager.create({ ...optionsWhere(spec, spec.sandbox === true || cwd === expandTilde(spec.cwd)), cwd, ...brief })'), moved }
  })
  await check('one-agents.door.2 a plan step\'s new agent and a tournament\'s entrant get what a lane needs too (read from their source)', () => {
    const read = (f) => fs.readFileSync(join(ROOT, 'src', f), 'utf8'), pages = read('renderer/canvas/CenterPages.tsx')
    return { pass: (pages.match(/\bstartStep\(teammates/g) ?? []).length === 1 && (pages.match(/startOf: stepStart,|\.\.\.stepStart\(item, opts\.cwd\)/g) ?? []).length === 2 && !/backend: item\.backend/.test(pages + read('renderer/focus/useTeamAutopilot.ts')) && read('renderer/focus/useTeamAutopilot.ts').includes('...startOf(item, cwd)') && read('main/tournament-runner.ts').includes('...BACKENDS[s.backend].laneOptions') }
  })
  await check('one-agents.door.1 the canvas\'s dispatch, which starts the building, asks the agent first (read from its source: the stand-in for it above does not run it)', () => {
    const verbs = fs.readFileSync(join(ROOT, 'src/renderer/canvas/useBoardVerbs.ts'), 'utf8').split('const dispatchWorkItemAttempt')[1].split('const dispatchWorkItem =')[0]
    return { pass: verbs.includes('backendOf(standingPanel === undefined ? start : standingPanel.chat)') && /const start = startOn\(teammatesRef/.test(verbs) && (verbs.match(/\.\.\.start,/g) ?? []).length === 2 && !/carryBackend\(item\)|backendOf\((item|current)\)/.test(verbs) }
  })
  // Last: what it says of the plan stays known to every room after it.
  await check('one-agents.limit.1 the hands a real room is given ask about the plan, before work and after a turn that failed', async () => {
    const w = await world({ mates: [['ann', { by: 'you', fixed: true }]], script: {} }), since = Date.now(), h = M.handsOf(w.live, 'w', w.live.current.rooms)
    const window = { name: '7 days', used: 1, resetsAt: since + 3_600_000 }
    globalThis.window.canvas = { env: { engines: async () => [{ backend: 'claude', installed: true, signIn: 'found', signedIn: true, models: { kind: 'none', why: '' }, plan: { kind: 'reported', at: since, windows: [window] } }] } }
    const first = h.full('ann', w.items[0], since); await sleep(5)
    const then = h.full('ann', w.items[0], since), next = h.ready('ann', w.items[0], w.state())
    return { pass: first === 'asking' && then === 'full' && next.kind === 'wait' && next.why.includes('no more of your 7 days'), first, then, next }
  })
  fs.rmSync(base, { recursive: true, force: true })
  const bad = results.filter((r) => !r.pass)
  console.log(`\n${results.length - bad.length}/${results.length} checks passed`)
  process.exit(bad.length ? 1 : 0)
})()
