/* Verifies M704 in the app: a terminal's own words become agent state (OSC 9,
   9;4, 99 and 777, read in main's scanner), and the Command page shows every
   agent in four lanes by what it needs, with keys that never send a
   standing allow.
   Run with: npm run verify:app-command

   Plain node. The scanner, the state machine and the event log's writer are
   pure or node-only; PtyManager is driven through a FAKE backend (a fake PTY
   whose output this suite pushes), so no shell, no node-pty and no Electron
   are involved; node-pty is aliased to a stub that throws if anything
   reaches it. The page's model is pure. What only a running app can show
   (the page in a window) is scripts/app-command-live.cjs (npm run app-command:live). */
'use strict'
const { buildSync } = require('esbuild')
const { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')
const OUT_DIR = join(ROOT, 'out', 'verify')
mkdirSync(OUT_DIR, { recursive: true })
const NO_PTY = join(OUT_DIR, 'app-command-no-pty.cjs')
writeFileSync(NO_PTY, "module.exports = { spawn() { throw new Error('verify:app-command: no PTY in this tier') } }\n")
const OUT = join(OUT_DIR, 'app-command.cjs')
buildSync({
  entryPoints: [join(__dirname, 'app-command-entry.cjs')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'error',
  external: ['electron'],
  alias: { 'node-pty': NO_PTY, '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
})
const M = require(OUT)
const L = M.lanes
const C = M.model
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { readStyles } = require('./lib/styles.cjs')

const read = (rel) => { try { return readFileSync(join(ROOT, rel), 'utf8') } catch { return '' } }
/* Code without comments, so a sentence explaining a rule does not satisfy it. */
const code = (rel) => read(rel).replace(/(^|\s)\/\*[\s\S]*?\*\//g, '$1').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1')

const ESC = '\x1b'
const BEL = '\x07'
const ST = `${ESC}\\`
const FIVE = ['starting', 'busy', 'idle', 'wants-you', 'exited']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, ms = 2000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (fn()) return true; await sleep(10) }
  return fn()
}

/* ── The scanner, pure ───────────────────────────────────────────────── */

/* The same text, once as one chunk and once a byte at a time, the way a 16ms
   flush can cut any sequence. */
function scan(text, split = false) {
  let pos = M.INITIAL_POS
  const out = { bells: 0, marks: [], signals: [] }
  for (const part of split ? [...text] : [text]) {
    const r = M.scanChunk(pos, part)
    pos = r.pos
    out.bells += r.bells
    out.marks.push(...r.marks)
    out.signals.push(...r.signals)
  }
  return { ...out, pos }
}
const events = (text, split) => scan(text, split).signals.map((s) => M.signalEvent(s)).filter((e) => e !== null)

const OSC9 = `${ESC}]9;Allow edit to labels.json?${BEL}`
const OSC777 = `${ESC}]777;notify;Aider;Run the migration?${ST}`
const OSC99 = `${ESC}]99;i=1:d=0;Run the${ST}${ESC}]99;i=1:d=1; tests now?${ST}`
const PROGRESS = `${ESC}]9;4;1;40${BEL}`
const CLEARED = `${ESC}]9;4;0;0${BEL}`

// osc.1. OSC 9 is a notification: wants you, with the terminal's own words.
{
  const e = events(`output ${OSC9} more`)
  ok('appcmd.osc.1 OSC 9 reads as a notify event carrying its text, the kind that makes wants-you',
    e.length === 1 && e[0].kind === 'notify' && e[0].ask === 'Allow edit to labels.json?', JSON.stringify(e))
}
// osc.2. OSC 99 (kitty): its chunks join into one notification.
{
  const e = events(OSC99)
  ok('appcmd.osc.2 OSC 99 reads as one notify event once its last chunk (d=1) arrives, the chunks joined',
    e.length === 1 && e[0].kind === 'notify' && /Run the\s*tests now\?/.test(e[0].ask), JSON.stringify(e))
}
// osc.3. OSC 777;notify.
{
  const e = events(OSC777)
  ok('appcmd.osc.3 OSC 777;notify reads as a notify event naming its body',
    e.length === 1 && e[0].kind === 'notify' && /Run the migration\?/.test(e[0].ask), JSON.stringify(e))
}
// osc.4. 9;4 is progress: busy while it runs, cleared otherwise. Not a notification.
{
  const on = events(PROGRESS)
  const off = events(CLEARED)
  ok('appcmd.osc.4 OSC 9;4 with a value is progress (active), 9;4;0 is progress cleared, and neither is a notification',
    on.length === 1 && on[0].kind === 'progress' && on[0].active === true &&
      off.length === 1 && off[0].kind === 'progress' && off[0].active === false, JSON.stringify({ on, off }))
}
// osc.5. Other numbered OSC 9 commands (ConEmu's 9;9 is a working directory),
// titles and OSC 7 are not asks.
{
  const e = events(`${ESC}]9;9;"C:\\work"${BEL}${ESC}]0;my title${BEL}${ESC}]7;file://host/tmp${BEL}${ESC}]9;12${BEL}`)
  ok('appcmd.osc.5 a numbered OSC 9 command (9;9 cwd, 9;12), a window title and OSC 7 make no event', e.length === 0, JSON.stringify(e))
}

// split.1. A split OSC parses: byte by byte, and cut at every position.
{
  const text = `a${OSC9}b${PROGRESS}c${OSC777}d${OSC99}e`
  const whole = JSON.stringify(events(text))
  const bytes = JSON.stringify(events(text, true))
  const cuts = []
  for (let i = 1; i < text.length; i++) {
    let pos = M.INITIAL_POS
    const got = []
    for (const part of [text.slice(0, i), text.slice(i)]) {
      const r = M.scanChunk(pos, part)
      pos = r.pos
      for (const s of r.signals) { const ev = M.signalEvent(s); if (ev) got.push(ev) }
    }
    if (JSON.stringify(got) !== whole) cuts.push(i)
  }
  ok('appcmd.split.1 OSC 9, 9;4, 777 and a chunked 99 give the same four events whole, a byte at a time, and cut at every one of their positions',
    whole === bytes && cuts.length === 0 && JSON.parse(whole).length === 4, JSON.stringify({ whole, bytes: bytes === whole, badCuts: cuts.slice(0, 8) }))
}

// osc133.1. OSC 133 still marks, and is never mistaken for a notification.
{
  const text = `${ESC}]133;A${BEL}$ ${ESC}]133;B${BEL}ls${ESC}]133;C${BEL}out${OSC9}${ESC}]133;D;0${BEL}`
  const w = scan(text)
  const b = scan(text, true)
  const kinds = (r) => r.marks.map((m) => m.kind ?? m.type ?? JSON.stringify(m)).join()
  ok('appcmd.osc133.1 OSC 133 A, B, C and D still come out as four marks, whole and split, beside one OSC 9 notification and no other signal',
    w.marks.length === 4 && b.marks.length === 4 && kinds(w) === kinds(b) && w.signals.length === 1 && b.signals.length === 1,
    JSON.stringify({ whole: w.marks, split: b.marks.length, signals: w.signals.length }))
}

// bel.1. A BEL that ends an OSC is not a bell; a bare BEL still is.
{
  const ended = scan(`${OSC9}${PROGRESS}${ESC}]0;title${BEL}${ESC}]133;A${BEL}`)
  const split = scan(`${OSC9}${PROGRESS}`, true)
  const bare = scan(`ding${BEL}${OSC9}`)
  ok('appcmd.bel.1 the BEL ending OSC 9, 9;4, a title and 133 counts no bell (whole or split), and a bare BEL beside them counts one',
    ended.bells === 0 && split.bells === 0 && bare.bells === 1, JSON.stringify({ ended: ended.bells, split: split.bells, bare: bare.bells }))
}

// state.1. The machine: notify wants you and keeps the ask; progress keeps
// wants-you sticky; acknowledge drops the ask; progress cleared settles idle.
{
  const t0 = 1_000_000
  let d = M.initialDetector(t0)
  const step = (ev, at) => { d = M.nextState(d, ev, at); return d.state }
  const a = step({ kind: 'output' }, t0 + 1)
  const b = step({ kind: 'notify', ask: 'Proceed?' }, t0 + 2)
  const askKept = d.ask
  const c = step({ kind: 'progress', active: true }, t0 + 3)
  const e = step({ kind: 'acknowledge' }, t0 + 4)
  const askGone = d.ask === undefined
  const f = step({ kind: 'progress', active: false }, t0 + 5)
  ok('appcmd.state.1 output is busy, notify is wants-you with the ask kept, progress leaves wants-you alone, acknowledge is busy with the ask dropped, progress cleared is idle',
    a === 'busy' && b === 'wants-you' && askKept === 'Proceed?' && c === 'wants-you' && e === 'busy' && askGone && f === 'idle',
    JSON.stringify([a, b, askKept, c, e, askGone, f]))
}

/* ── PtyManager, through a fake backend ─────────────────────────────── */

function fakeBackend() {
  const ptys = []
  return {
    ptys,
    backend: {
      kind: 'direct', reason: 'verify:app-command fake', sessionEnv: true,
      spawn(spec) {
        const data = []; const exit = []
        const p = {
          pid: 90000 + ptys.length, cols: spec.cols, rows: spec.rows, process: 'sh', handleFlowControl: false,
          onData: (cb) => { data.push(cb); return { dispose() {} } },
          onExit: (cb) => { exit.push(cb); return { dispose() {} } },
          write() {}, resize() {}, pause() {}, resume() {}, clear() {},
          kill() { for (const cb of exit) cb({ exitCode: 0 }) },
          emit: (s) => { for (const cb of data) cb(s) }
        }
        ptys.push(p)
        return p
      },
      list: () => null, hasSession: () => false, exitCodeFor: () => null, destroy() {}, shutdown() {},
      hostReport: () => ({ kind: 'direct', lastPanes: [], paused: [], ended: [] }), reconnectHost() {}
    }
  }
}
function harness(opts = {}) {
  const sent = []
  const fake = fakeBackend()
  let bell = opts.bell ?? true
  const manager = new M.PtyManager(
    () => ({ isDestroyed: () => false, send: (channel, payload) => sent.push({ channel, payload }) }),
    () => fake.backend,
    () => opts.idleAfterMs ?? 1500,
    () => bell
  )
  return {
    manager, sent, fake,
    setBell: (v) => { bell = v },
    states: (id) => sent.filter((e) => e.channel === 'agent:state' && e.payload.panelId === id).map((e) => e.payload),
    data: (id) => sent.filter((e) => e.channel === 'pty:data' && e.payload.panelId === id).map((e) => e.payload.data).join('')
  }
}
const spec = (panelId) => ({ panelId, command: '/bin/sh', args: [], cwd: tmpdir(), cols: 80, rows: 24 })

async function main() {
  const quiet = console.log
  // PtyManager narrates spawns and the login-shell probe; the suite's own lines are what matter.
  console.log = (...a) => { if (typeof a[0] === 'string' && /^\[(pty|shell-env|startup|agent)/.test(a[0])) return; quiet(...a) }

  // pty.1. OSC 9, 99 and 777 through the real manager: wants-you with the ask on the wire.
  {
    const h = harness()
    const want = {}
    for (const [id, text] of [['n9', OSC9], ['n99', OSC99], ['n777', OSC777]]) {
      await h.manager.create(spec(id))
      h.fake.ptys[h.fake.ptys.length - 1].emit(`hello ${text}`)
    }
    await waitFor(() => ['n9', 'n99', 'n777'].every((id) => h.states(id).some((s) => s.state === 'wants-you')))
    for (const id of ['n9', 'n99', 'n777']) want[id] = h.states(id).filter((s) => s.state === 'wants-you').map((s) => s.ask)
    ok('appcmd.pty.1 through PtyManager, OSC 9, 99 and 777 each send wants-you on agent:state with the terminal’s words as ask',
      want.n9[0] === 'Allow edit to labels.json?' && /tests now\?/.test(want.n99[0] ?? '') && /migration\?/.test(want.n777[0] ?? ''), JSON.stringify(want))
    for (const id of ['n9', 'n99', 'n777']) h.manager.kill(id)
  }

  // pty.2. 9;4 makes busy; cleared settles idle; and wants-you is not undone
  // by progress. The idle clock is a minute here, so only 9;4;0 can say idle.
  {
    const h = harness({ idleAfterMs: 60_000 })
    await h.manager.create(spec('pg'))
    const p = h.fake.ptys[0]
    p.emit(PROGRESS)
    const busy = await waitFor(() => h.states('pg').some((s) => s.state === 'busy'))
    p.emit(CLEARED)
    const idle = await waitFor(() => h.states('pg').some((s) => s.state === 'idle'))
    p.emit(OSC9)
    await waitFor(() => h.states('pg').some((s) => s.state === 'wants-you'))
    const before = h.states('pg').length
    p.emit(PROGRESS + CLEARED)
    await sleep(60)
    const after = h.states('pg').slice(before).map((s) => s.state)
    ok('appcmd.pty.2 through PtyManager, OSC 9;4 sends busy, 9;4;0 then sends idle at once (the idle clock is a minute away), and progress arriving while it wants you changes nothing',
      busy && idle && after.every((s) => s === 'wants-you'), JSON.stringify({ busy, idle, after, all: h.states('pg').map((s) => s.state) }))
    h.manager.kill('pg')
  }

  // split.2. A split OSC across PTY reads still parses in the manager.
  {
    const h = harness()
    await h.manager.create(spec('sp'))
    const p = h.fake.ptys[0]
    for (const ch of `x${OSC777}y`) p.emit(ch)
    const got = await waitFor(() => h.states('sp').some((s) => s.state === 'wants-you'))
    ok('appcmd.split.2 OSC 777 written a byte per PTY read still reaches wants-you with its text',
      got && /migration\?/.test(h.states('sp').find((s) => s.state === 'wants-you')?.ask ?? ''), JSON.stringify(h.states('sp')))
    h.manager.kill('sp')
  }

  // gate.1. The decided gate: a terminal notification obeys agent.bell, as a
  // bell does. Off: no wants-you from OSC 9/99/777 (nor from a bell);
  // progress still reads. Turned on under the running manager: the next one does.
  {
    const h = harness({ bell: false })
    await h.manager.create(spec('g'))
    const p = h.fake.ptys[0]
    p.emit(`${OSC9}${OSC99}${OSC777}${BEL}`)
    await sleep(80)
    const offWants = h.states('g').some((s) => s.state === 'wants-you')
    p.emit(PROGRESS)
    const progress = await waitFor(() => h.states('g').some((s) => s.state === 'busy'))
    h.setBell(true)
    p.emit(OSC9)
    const onWants = await waitFor(() => h.states('g').some((s) => s.state === 'wants-you'))
    ok('appcmd.gate.1 with agent.bell off, OSC 9, 99, 777 and a bell make no wants-you while 9;4 still makes busy; turned on under the running manager, the next OSC 9 does',
      !offWants && progress && onWants, JSON.stringify({ offWants, progress, onWants, states: h.states('g').map((s) => s.state) }))
    h.manager.kill('g')
  }

  // flush.1. The bytes still reach the renderer exactly as written: reading
  // a notification consumes nothing from the terminal's output.
  {
    const h = harness()
    await h.manager.create(spec('f'))
    const text = `before ${OSC9} ${OSC777} ${PROGRESS} after`
    h.fake.ptys[0].emit(text)
    const got = await waitFor(() => h.data('f').includes('after'))
    ok('appcmd.flush.1 the PTY output carrying OSC 9, 777 and 9;4 reaches pty:data byte for byte',
      got && h.data('f') === text, JSON.stringify({ got, same: h.data('f') === text }))
    h.manager.kill('f')
  }

  // ask.1. A second question while it already wants you re-sends the ask
  // (same state, new words) and never invents a sixth state on the wire.
  let wire = []
  {
    const h = harness()
    await h.manager.create(spec('q'))
    const p = h.fake.ptys[0]
    p.emit(`${ESC}]9;First?${BEL}`)
    await waitFor(() => h.states('q').some((s) => s.ask === 'First?'))
    p.emit(`${ESC}]9;Second?${BEL}`)
    const second = await waitFor(() => h.states('q').some((s) => s.ask === 'Second?'))
    h.manager.acknowledge?.('q')
    await sleep(30)
    h.manager.kill('q')
    await sleep(30)
    wire = h.states('q')
    ok('appcmd.ask.1 a new OSC 9 while it wants you re-sends wants-you with the new ask; every state on the wire is one of the five',
      second && wire.every((s) => FIVE.includes(s.state)), JSON.stringify(wire))
  }

  // log.1. The event log sees the same five states and records only the
  // state: the ask's words, the since and the repeat from an ask change are
  // not records.
  {
    const parent = mkdtempSync(join(tmpdir(), 'tc-appcmd-log-'))
    const dir = join(parent, 'event-log')
    let t = Date.UTC(2026, 10, 2, 9, 0, 0)
    const log = M.createEventLog({ dir, enabled: () => true, focused: () => true, now: () => t, salt: '0123456789abcdef0123456789abcdef', schedule: () => {} })
    const updates = [
      ...wire,
      { panelId: 'q2', state: 'wants-you', ask: 'Ship it?', since: 5 },
      { panelId: 'q2', state: 'wants-you', ask: 'Ship it now?', since: 5 },
      { panelId: 'q2', state: 'notify' },
      { panelId: 'q2', state: 'progress' }
    ]
    for (const u of updates) { t += 1000; log.terminal(u, 'claude-code') }
    log.flushSync()
    const text = existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.jsonl')).map((n) => readFileSync(join(dir, n), 'utf8')).join('') : ''
    const records = M.parseEventLog(text).records.filter((r) => r.e === 'state')
    const keys = [...new Set(records.flatMap((r) => Object.keys(r)))].sort().join()
    const q2 = records.filter((r) => r.panel === records[records.length - 1]?.panel)
    ok('appcmd.log.1 every state record is one of the five with only v, t, e, panel, agent and state; no ask text is on disk; an ask change and an unknown state are not records',
      records.length > 0 && records.every((r) => FIVE.includes(r.state)) && keys === 'agent,e,panel,state,t,v' &&
        !/First\?|Second\?|Ship it/.test(text) && q2.length === 1,
      JSON.stringify({ keys, states: records.map((r) => r.state), q2: q2.length }))
  }
  // log.2. Source: the log's five are still five, and the wiring hands it the update unchanged.
  {
    const FIVE_SET = /const STATES = new Set(?:<string>)?\(\['starting', 'busy', 'idle', 'wants-you', 'exited'\]\)/
    const five = FIVE_SET.test(code('src/main/event-log.ts')) && FIVE_SET.test(code('src/shared/event-log.ts'))
    const wired = /state\.eventLog\?\.terminal\(update, agent\)/.test(code('src/main/index.ts'))
    const types = /export type AgentState =\s*'starting'\s*\|\s*'busy'\s*\|\s*'idle'\s*\|\s*'wants-you'\s*\|\s*'exited'/.test(code('src/shared/types.ts'))
    ok('appcmd.log.2 the event log’s writer and its parser still accept exactly the five states, AgentState is still those five, and main still hands the log each update',
      five && wired && types, JSON.stringify({ five, wired, types }))
  }

  console.log = quiet

  /* ── The Command page's model ─────────────────────────────────────── */

  const NOW = 10_000_000
  const reads = (over = {}) => ({
    state: (id) => over.state?.[id],
    ask: (id) => over.ask?.[id],
    since: (id) => over.since?.[id],
    command: (id) => over.command?.[id] ?? '',
    incoming: (id) => over.incoming?.[id] ?? [],
    seen: () => NOW - 1000
  })
  const session = (id, over = {}) => ({ id, kind: 'terminal', name: `Panel ${id}`, agent: 'claude', folder: 'repo', shell: false, taskId: null, taskTitle: null, ...over })
  const item = (panelId, kind, since = NOW - 60_000) => ({ id: `${kind}:${panelId}`, kind, panelId, taskId: null, sentence: `${panelId} is waiting for you`, since, verb: 'Open' })
  const fixture = () => C.commandCards({
    sessions: [
      session('chat1', { kind: 'chat' }),
      session('chatHigh', { kind: 'chat', agent: 'codex' }),
      session('term', { shell: true }),
      session('work', { agent: 'codex' }),
      session('rev', { taskId: 't1', taskTitle: 'Fix the parser' }),
      session('q', { agent: 'claude' })
    ],
    attention: [item('chat1', 'approval', NOW - 300_000), item('chatHigh', 'approval', NOW - 200_000), item('term', 'shell-prompt', NOW - 100_000)],
    approvals: [
      { id: 'chat1', requestId: 'r1', toolName: 'Edit', argument: 'labels.json' },
      { id: 'chatHigh', requestId: 'r2', toolName: 'Bash', argument: 'rm -rf build', risk: 'high' }
    ],
    reviews: [{ itemId: 't1', title: 'Fix the parser', severity: 'review', verdict: 'checked', oldest: NOW - 50_000 }, { itemId: 't2', title: 'Orphan task', severity: 'failed', oldest: NOW - 40_000 }],
    reads: reads({
      state: { chat1: 'wants-you', chatHigh: 'wants-you', term: 'wants-you', work: 'busy', rev: 'idle', q: 'idle' },
      ask: { term: 'Allow edit to labels.json?' },
      since: { work: NOW - 5000 },
      command: { term: 'aider --model x' },
      incoming: { q: ['work'] }
    })
  })

  // lanes.1. Lane order and sort are command-lanes.ts's, and the page renders LANES in order.
  {
    const cards = fixture()
    const lanes = C.commandLanes(cards)
    const same = JSON.stringify(lanes) === JSON.stringify(L.deckLanes(cards))
    const ids = Object.fromEntries(L.LANES.map((k) => [k, lanes[k].map((c) => c.id)]))
    const host = code('src/renderer/command/CommandHost.tsx')
    const rendersLanes = /LANES\.map\(\(lane\)/.test(host) && /import \{[^}]*\bLANES\b[^}]*\} from '@shared\/studio\/command-lanes'/.test(host) && /LANE_WORDS\[lane\]/.test(host)
    ok('appcmd.lanes.1 commandLanes is deckLanes, Needs you is oldest first (chat1, chatHigh, term), review holds the task and the orphan, the page maps command-lanes’ LANES in order with LANE_WORDS',
      same && L.LANES.join() === 'needs,review,working,queued' && ids.needs.join() === 'chat1,chatHigh,term' &&
        ids.review.join() === 'rev,review:t2' && ids.working.join() === 'work' && ids.queued.join() === 'q' && rendersLanes,
      JSON.stringify({ same, ids, rendersLanes }))
  }

  // model.1. What each card says: an approval asks Deny / Allow once; a high
  // risk one Deny / Open; a terminal Open with its own words; an unknown
  // agent in a shell is named by its program; a shell at its prompt is a shell.
  {
    const cards = Object.fromEntries(fixture().map((c) => [c.id, c]))
    const shellOnly = C.commandCards({ sessions: [session('s', { shell: true })], attention: [], approvals: [], reviews: [], reads: reads({ state: { s: 'busy' }, command: { s: '-zsh' } }) })[0]
    ok('appcmd.model.1 approvals ask Deny then Allow once (high risk: Deny then Open), a terminal asks Open in its own words, aider is named by its program, -zsh is a shell, the queued card starts after its source',
      cards.chat1.ask.choices.join() === 'Deny,Allow once' && /^Wants to /.test(cards.chat1.ask.text) &&
        cards.chatHigh.ask.choices.join() === 'Deny,Open' &&
        cards.term.ask.choices.join() === 'Open' && cards.term.ask.text === 'Allow edit to labels.json?' && cards.term.agent === 'aider' &&
        shellOnly.agent === 'shell' && cards.q.after === 'Panel work' && cards['review:t2'].review.checks === 'red' && cards.rev.review.checks === 'green',
      JSON.stringify({ chat1: cards.chat1.ask, chatHigh: cards.chatHigh.ask, term: [cards.term.ask, cards.term.agent], shell: shellOnly.agent, q: cards.q.after }))
  }

  // allow.1. ⌘↵ never sends a standing allow: over every card in focus, the
  // default is an approval answered once (no scope), Open, or nothing.
  {
    const cards = fixture()
    const lanes = C.commandLanes(cards)
    const results = [null, ...cards.map((c) => c.id)].map((id) => C.defaultAction(lanes, id))
    const everyAction = cards.flatMap((c) => Object.values(c.actions))
    const scoped = everyAction.filter((a) => 'scope' in a || /always|session/i.test(JSON.stringify(a)))
    const chatDefault = C.defaultAction(lanes, 'chat1')
    const highDefault = C.defaultAction(lanes, 'chatHigh')
    const termDefault = C.defaultAction(lanes, 'term')
    ok('appcmd.allow.1 ⌘↵ on an approval is allow once with no scope, on a high-risk one and on a terminal it is Open; no action anywhere on the page carries a scope or an always',
      scoped.length === 0 && results.every((a) => a === null || a.kind === 'approval' || a.kind === 'open' || a.kind === 'review') &&
        chatDefault.kind === 'approval' && chatDefault.allow === true && Object.keys(chatDefault).sort().join() === 'allow,kind,panelId,requestId' &&
        highDefault.kind === 'open' && termDefault.kind === 'open' && termDefault.panelId === 'term',
      JSON.stringify({ chatDefault, highDefault, termDefault, scoped }))
  }
  // allow.2. And in the wiring: three arguments to answerApproval, never a
  // fourth; Shift+A stays ApprovalPrompt's.
  {
    const host = code('src/renderer/command/CommandHost.tsx')
    const pages = code('src/renderer/canvas/CenterPages.tsx')
    const cmdBlock = (/centerView === 'command' && \([\s\S]*?<\/div>\s*\)\}/.exec(pages) || [''])[0]
    const three = /onAnswer=\{\(panelId, requestId, allow\) => paletteActions\.answerApproval\(panelId, requestId, allow\)\}/.test(cmdBlock)
    const noFourth = !/answerApproval\([^)]*,[^)]*,[^)]*,/.test(cmdBlock) && !/'session'|always/i.test(cmdBlock + host)
    const hostCalls = /p\.onAnswer\(action\.panelId, action\.requestId, action\.allow\)/.test(host)
    const prompt = code('src/renderer/supervision/ApprovalPrompt.tsx')
    const shiftA = /key === 'a' && e\.shiftKey && session\) onAllow\('session'\)/.test(prompt)
    ok('appcmd.allow.2 the page answers through answerApproval with exactly (panelId, requestId, allow), names no session or always scope, and Shift+A is still ApprovalPrompt’s standing allow',
      three && noFourth && hostCalls && shiftA, JSON.stringify({ three, noFourth, hostCalls, shiftA }))
  }

  // focus.1. A terminal's Open goes to its panel and focuses it there.
  {
    const pages = code('src/renderer/canvas/CenterPages.tsx')
    const cmdBlock = (/centerView === 'command' && \([\s\S]*?<\/div>\s*\)\}/.exec(pages) || [''])[0]
    const open = /onOpenPanel=\{\(id\) => \{\s*leaveForCanvas\(\)\s*goToPanelOrRequest\(id\)\s*requestAnimationFrame\(\(\) => focusPanel\(id\)\)/.test(cmdBlock)
    const passed = /focusPanel=\{onFocusPanel\}/.test(code('src/renderer/canvas/Canvas.tsx'))
    ok('appcmd.focus.1 Open (⌘↵ on a terminal’s ask) leaves for the canvas, goes to the panel and gives it the keyboard through Canvas’s onFocusPanel',
      open && passed, JSON.stringify({ open, passed }))
  }

  // words.1. Every word on the page comes from deckWords, LANE_WORDS or the
  // model's fixed words, and none of them is money or tokens.
  {
    const host = code('src/renderer/command/CommandHost.tsx')
    // Text between tags that is not an expression: any letter there is a literal the page invented.
    // (Not after `=` or `-`, which is an arrow; and code, not words, has = ( ) ; : or quotes.)
    const literal = [...host.matchAll(/(?<![=-])>([^<>{}]*)</g)].map((m) => m[1].trim()).filter((s) => /[A-Za-z]/.test(s) && !/[=();:'"`]/.test(s))
    const attrs = [...host.matchAll(/\b(?:aria-label|title|placeholder)="([^"]*)"/g)].map((m) => m[1])
    const usesDeck = /const w = deckWords\(card, now\)/.test(host) && (host.match(/deckWords\(/g) || []).length >= 2
    const fixed = [
      ...Object.values(C.COMMAND_WORDS), ...C.COMMAND_KEYS.flatMap((k) => [k.key, k.does]),
      ...Object.values(L.LANE_WORDS), C.ALLOW_ONCE, C.DENY, C.OPEN
    ]
    const generated = fixture().flatMap((card) => { const w = L.deckWords(card, NOW); return [w.who, w.age, w.meta, w.buttons.join(' '), card.ask ? '' : w.line] })
    const money = [...fixed, ...generated].filter((s) => L.NO_COST.test(String(s)))
    const imports = [...host.matchAll(/from '([^']+)'/g), ...code('src/renderer/command/command-model.ts').matchAll(/from '([^']+)'/g)].map((m) => m[1])
    const costly = imports.filter((m) => /cost|usage|pricing|spend|token|last-line|usd/i.test(m))
    ok('appcmd.words.1 the page has no literal text of its own (only deckWords, LANE_WORDS and the model’s words), none of its fixed or generated words is a $, token or cost, and it imports nothing about usage or cost',
      literal.length === 0 && attrs.length === 0 && usesDeck && money.length === 0 && costly.length === 0,
      JSON.stringify({ literal, attrs, usesDeck, money, costly }))
  }

  // keys.1. ⌘⇧K is Command's, registered with a handler, and no other row has it.
  {
    const rows = M.shortcuts.SHORTCUTS ?? []
    const mine = rows.filter((r) => r.chord === '⌘⇧K')
    const handler = (M.shortcuts.SHORTCUT_HANDLERS ?? {}).command
    const chrome = code('src/renderer/shell/useShellChrome.ts')
    const bound = /event\.shiftKey && event\.code === 'KeyK'[\s\S]{0,200}setCenterView\(centerRef\.current === 'command' \? 'canvas' : 'command'\)/.test(chrome)
    const palette = /id: 'canvas\.command'[\s\S]{0,400}setCenterView\('command'\)/.test(code('src/renderer/palette/commands/canvas-rows.ts'))
    ok('appcmd.keys.1 ⌘⇧K is one registry row (command) with a handler, the shell toggles Command on it, and the palette’s Show Command opens it',
      mine.length === 1 && mine[0].id === 'command' && typeof handler === 'string' && bound && palette,
      JSON.stringify({ mine, handler, bound, palette }))
  }
  // keys.2. The page's own keys: capture phase, ⌘↵ through defaultAction, ⌘] through nextAsk, Space peeks.
  {
    const host = code('src/renderer/command/CommandHost.tsx')
    const capture = /window\.addEventListener\('keydown', onKey, true\)/.test(host)
    const enter = /cmd && event\.key === 'Enter'[\s\S]{0,300}runRef\.current\(defaultAction\(l, f\?\.id \?\? null\)\)/.test(host)
    const next = /cmd && event\.code === 'BracketRight'[\s\S]{0,200}nextAsk\(l, f\?\.id \?\? null\)/.test(host)
    const peek = /event\.code === 'Space'[\s\S]{0,200}setPeek\(/.test(host)
    const arrows = /deckOrder\(lanes\)/.test(host) && /event\.key === 'ArrowDown' \|\| event\.key === 'ArrowUp'/.test(host)
    ok('appcmd.keys.2 the page takes its keys in the capture phase: ⌘↵ runs defaultAction, ⌘] nextAsk, Space the peek, the arrows deckOrder',
      capture && enter && next && peek && arrows, JSON.stringify({ capture, enter, next, peek, arrows }))
  }

  // keys.3 (M746). The ⌘↵ hint is drawn on the one card the key answers.
  {
    const host = code('src/renderer/command/CommandHost.tsx')
    const target = /const keyTarget = answerTarget\(lanes, focused\?\.id \?\? null\)/.test(host)
    const gated = /i === primary && keyed && <kbd className="command-card__kbd">/.test(host)
    ok('appcmd.keys.3 the ⌘↵ hint is drawn only on the card answerTarget names, never on every needs-you card',
      target && gated, JSON.stringify({ target, gated }))
  }

  // css.1. The page's styles sit in one st:command fence.
  {
    const css = readStyles()
    const open = css.indexOf('/* ── st:command ── */')
    const close = css.indexOf('/* ── /st:command ── */')
    const outside = (css.slice(0, Math.max(0, open)) + css.slice(close)).match(/\.command-(host|lane|card|peek)\b/g) || []
    ok('appcmd.css.1 every .command-host/-lane/-card/-peek rule in the stylesheet is inside the st:command fence, opened once and closed once',
      open > 0 && close > open && css.split('/* ── st:command ── */').length === 2 && outside.length === 0, JSON.stringify({ open, close, outside: outside.slice(0, 4) }))
  }

  const failed = results.filter((r) => !r.pass)
  console.log('\n' + '='.repeat(60))
  console.log(`${results.length - failed.length}/${results.length} passed`)
  if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
  process.exit(failed.length ? 1 : 0)
}
main().catch((e) => { console.error(e); process.exit(1) })
