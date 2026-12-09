/* Verifies M704's Command deck, Stage 1 prototype: lanes by state, the
   peek, ⌘] and ⌘↵, state read from an agent the canvas has no adapter for
   (OSC 9, 9;4, 99, 777 and hooks), and that no card or header shows money
   or tokens.
   Run with: npm run verify:command

   Plain node over src/shared/studio/agent-signal.ts and command-lanes.ts,
   plus reads of the deck's own files. */
const { loadStudio, code, summary } = require('./lib/studio-load.cjs')
const S = loadStudio('command')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const ESC = '\x1b'
const BEL = '\x07'
const ST = `${ESC}\\`
const agent = (id, over = {}) => ({ id, agent: 'codex', task: `Task ${id}`, folder: 'repo', state: 'busy', since: 1000, ...over })
const ask = (choices = ['Deny', 'Allow'], extra = {}) => ({ text: 'Overwrite labels.json?', choices, ...extra })

// lane.1. Each state lands in one lane, or none.
{
  const cases = [
    [agent('a', { state: 'wants-you', ask: ask() }), 'needs'],
    [agent('b', { state: 'busy' }), 'working'],
    [agent('c', { state: 'starting' }), 'working'],
    [agent('d', { state: 'idle', review: { checks: 'green', files: 1, plus: 3, minus: 1 } }), 'review'],
    [agent('e', { state: 'exited', review: { checks: 'red', files: 2, plus: 3, minus: 1 } }), 'review'],
    [agent('f', { state: 'idle' }), null],
    [agent('g', { state: 'exited' }), null],
    [agent('h', { state: 'starting', after: 'Night film export' }), 'queued'],
    [agent('i', { state: 'wants-you', ask: ask(), after: 'x' }), 'needs'],
    [agent('j', { state: 'idle', after: 'x', review: { checks: 'green', files: 1, plus: 1, minus: 0 } }), 'review']
  ]
  const bad = cases.filter(([a, want]) => S.laneOf(a) !== want).map(([a, want]) => `${a.id}: ${S.laneOf(a)} not ${want}`)
  ok('lane.1 wants-you is Needs you, busy and starting are Working, a stopped diff is Ready for review, waiting behind work is Queued, an ask beats a queue, and an idle agent with nothing to review shows nowhere', bad.length === 0, bad.join(', '))
}

// lane.2. Asks and reviews oldest first, working newest first, ties by id.
{
  const l = S.deckLanes([
    agent('n2', { state: 'wants-you', ask: ask(), since: 300 }), agent('n1', { state: 'wants-you', ask: ask(), since: 100 }), agent('n0', { state: 'wants-you', ask: ask(), since: 100 }),
    agent('w1', { since: 100 }), agent('w2', { since: 500 })
  ])
  ok('lane.2 the oldest ask is at the top of Needs you (ties by id), and the newest work is at the top of Working',
    l.needs.map((a) => a.id).join() === 'n0,n1,n2' && l.working.map((a) => a.id).join() === 'w2,w1' && S.LANES.join() === 'needs,review,working,queued' && S.LANE_WORDS.needs === 'Needs you',
    JSON.stringify({ needs: l.needs.map((a) => a.id), working: l.working.map((a) => a.id) }))
}

// keys.1. ⌘] walks the asks and wraps; from anywhere else it starts at the oldest.
{
  const l = S.deckLanes([agent('a', { state: 'wants-you', ask: ask(), since: 1 }), agent('b', { state: 'wants-you', ask: ask(), since: 2 }), agent('c', { since: 3 })])
  const none = S.deckLanes([agent('c')])
  ok('keys.1 ⌘] goes a to b, wraps b to a, starts at the oldest ask from a working card or no focus, and does nothing when nothing asks',
    S.nextAsk(l, 'a') === 'b' && S.nextAsk(l, 'b') === 'a' && S.nextAsk(l, 'c') === 'a' && S.nextAsk(l, null) === 'a' && S.nextAsk(none, null) === null,
    JSON.stringify([S.nextAsk(l, 'a'), S.nextAsk(l, 'b'), S.nextAsk(l, 'c'), S.nextAsk(l, null)]))
}

// keys.2. ⌘↵ answers the focused ask with its default, otherwise the oldest; never a typed ask.
{
  const l = S.deckLanes([
    agent('a', { state: 'wants-you', ask: ask(['Deny', 'Allow']), since: 1 }),
    agent('b', { state: 'wants-you', ask: ask(['Skip', 'Run', 'Run all'], { primary: 1 }), since: 2 }),
    agent('t', { state: 'wants-you', ask: ask([]), since: 3 }),
    agent('w')
  ])
  const typedOnly = S.deckLanes([agent('t', { state: 'wants-you', ask: ask([]) })])
  const r = [S.answerTarget(l, 'a'), S.answerTarget(l, 'b'), S.answerTarget(l, 'w'), S.answerTarget(l, null), S.answerTarget(typedOnly, 't')]
  ok('keys.2 ⌘↵ picks the last choice by default and the named primary when set, falls back to the oldest ask from a working card, and leaves an ask that wants typed words alone',
    r[0].id === 'a' && r[0].choice === 'Allow' && r[1].choice === 'Run' && r[2].id === 'a' && r[3].id === 'a' && r[4] === null, JSON.stringify(r))
}

// keys.3. The page binds those keys to those functions, and ⌘↵ moves on to the next ask.
{
  const app = code('src/web/studio/app/App.tsx')
  const next = /mod && e\.key === '\]'[^\n]*nextAsk\(l, s\.focus\)/.test(app)
  const enter = /mod && e\.key === 'Enter' && t\.tagName !== 'TEXTAREA'/.test(app) && /answerTarget\(l, s\.focus\)/.test(app) && /answer\(a\.id, a\.choice\); const id = nextAsk\(deckLanes\(studio\.get\(\)\.agents\), null\)/.test(app)
  const arrows = /e\.key === 'ArrowDown' \|\| e\.key === 'ArrowUp'[\s\S]{0,120}deckOrder\(l\)/.test(app)
  ok('keys.3 ⌘] calls nextAsk, ⌘↵ calls answerTarget (not inside a text area) then focuses the next ask, and the arrows walk deckOrder', next && enter && arrows, JSON.stringify({ next, enter, arrows }))
}

// peek.1. The peek shows the focused agent, where its state came from, and takes a typed answer.
{
  const cmd = code('src/web/studio/app/Command.tsx')
  const shows = /<Peek a=\{focused\} \/>/.test(cmd) && /State from \$\{SOURCE_WORDS\[a\.source\]\}/.test(cmd)
  const typed = /aria-label="Answer"[\s\S]{0,200}e\.key === 'Enter' && typed\.trim\(\)\) \{ answer\(a\.id, typed\.trim\(\)\)/.test(cmd)
  const empty = /Nothing needs you\./.test(cmd)
  ok('peek.1 the peek renders the focused card, says which signal its state came from, answers a typed ask on Return, and says so plainly when nothing needs you', shows && typed && empty, JSON.stringify({ shows, typed, empty }))
}

const scan = (chunk, pos = S.START) => S.scanSignals(pos, chunk)

// osc.1. OSC 9 asks; OSC 9;4 is progress and never clears an ask.
{
  const a = scan(`${ESC}]9;Overwrite labels.json?${BEL}`).signals[0]
  const p = scan(`${ESC}]9;4;1;40${BEL}`).signals[0]
  const c = scan(`${ESC}]9;4;0${BEL}`).signals[0]
  let live = S.FRESH(0)
  live = S.foldSignal(live, a, 10)
  const held = S.foldSignal(live, p, 20)
  ok('osc.1 OSC 9 text is an ask with that text; 9;4;1;40 is working at 40%; 9;4;0 clears progress; progress arriving during an ask leaves the ask standing',
    a.state === 'wants-you' && a.ask === 'Overwrite labels.json?' && p.state === 'busy' && p.detail === '40%' && c.state === 'idle' && held.state === 'wants-you' && held.ask === a.ask && held.since === 10,
    JSON.stringify({ a, p, c, held }))
}

// osc.2. OSC 777 notify: the body is the ask and the title rides along; a title alone still asks.
{
  const both = scan(`${ESC}]777;notify;Aider;Apply 3 edits to main.py?${ST}`).signals[0]
  const title = scan(`${ESC}]777;notify;Apply edits?;${BEL}`).signals[0]
  const other = scan(`${ESC}]777;preexec${BEL}`).signals
  ok('osc.2 OSC 777 notify with a title and body asks the body, keeps the title, takes the ST terminator; a title alone asks the title; other 777 codes say nothing',
    both.source === 'osc777' && both.ask === 'Apply 3 edits to main.py?' && both.detail === 'Aider' && title.ask === 'Apply edits?' && other.length === 0, JSON.stringify({ both, title, other }))
}

// osc.3. OSC 99 (kitty): d=0 pieces join until the last; e=1 is base64.
{
  let pos = S.START
  const r1 = scan(`${ESC}]99;i=1:d=0;Run the${BEL}`, pos); pos = r1.pos
  const r2 = scan(`${ESC}]99;i=1:d=0:p=body;migration${BEL}`, pos); pos = r2.pos
  const r3 = scan(`${ESC}]99;i=1:p=body;now?${BEL}`, pos)
  const b64 = scan(`${ESC}]99;i=2:e=1;${Buffer.from('Ship it?').toString('base64')}${BEL}`).signals[0]
  ok('osc.3 three OSC 99 chunks become one ask, "Run the migration now?", only on the last chunk; a base64 payload decodes',
    r1.signals.length === 0 && r2.signals.length === 0 && r3.signals[0]?.ask === 'Run the migration now?' && b64.ask === 'Ship it?' && r3.pos.kitty === '',
    JSON.stringify({ r3: r3.signals, b64 }))
}

// osc.4. An OSC body split across two PTY flushes still reads as one signal, and nothing inside it counts as printed.
{
  const s1 = scan(`working...\n${ESC}]9;Allow wr`)
  const s2 = scan(`ite to out/?${BEL}`, s1.pos)
  const st1 = scan(`${ESC}]777;notify;T;Pick a`)
  const st2 = scan(`n option${ESC}`, st1.pos)
  const st3 = scan(`\\`, st2.pos)
  ok('osc.4 an OSC 9 split mid-word across two chunks gives one ask "Allow write to out/?"; an OSC 777 whose ESC and backslash land in different chunks still ends; the second chunk prints nothing',
    s1.signals.length === 0 && s1.printed && s2.signals[0]?.ask === 'Allow write to out/?' && !s2.printed && st3.signals[0]?.ask === 'Pick an option', JSON.stringify({ s2: s2.signals, st3: st3.signals }))
}

// osc.5. An agent with no adapter: only bytes, and the state follows.
{
  let live = S.FRESH(0)
  let pos = S.START
  const feed = (chunk, t) => { const f = S.foldChunk(live, pos, chunk, t); live = f.live; pos = f.pos; return live.state }
  const seq = [
    feed('aider v0.9\n> ', 1),
    feed(`Editing main.py\n${ESC}]9;4;1;20${BEL}`, 2),
    feed(`${ESC}]777;notify;aider;Apply 3 edits?${BEL}`, 3),
    feed(`${ESC}]9;4;1;60${BEL}`, 4)
  ]
  const askText = live.ask
  live = S.foldSignal(live, { source: 'input', state: 'busy' }, 5); seq.push(live.state)
  feed('Applied.\n', 6); seq.push(live.state)
  live = S.foldSignal(live, { source: 'exit', state: 'exited' }, 7); seq.push(live.state)
  feed(`${ESC}]9;Still there?${BEL}`, 8); seq.push(live.state)
  ok('osc.5 bytes alone take an unknown agent from starting to working, to Needs you with its ask, hold through progress, back to working when you type, and exited stays exited',
    seq.join() === 'busy,busy,wants-you,wants-you,busy,busy,exited,exited' && askText === 'Apply 3 edits?', JSON.stringify({ seq, askText }))
}

// osc.6. OSC 133 prompt marks: a shell at its prompt is idle, a running command is busy.
{
  const a = scan(`${ESC}]133;A${BEL}`).signals[0]
  const c = scan(`${ESC}]133;C${BEL}`).signals[0]
  const b = scan(`${ESC}]133;B${BEL}`).signals
  ok('osc.6 133;A is idle at the prompt, 133;C is busy running a command, and 133;B says nothing', a.state === 'idle' && c.state === 'busy' && b.length === 0, JSON.stringify({ a, c, b }))
}

// hook.1. Hooks map to states, through the same socket line an agent sends.
{
  const states = Object.entries(S.HOOK_STATE).map(([ev, st]) => S.hookSignal(ev)?.state === st)
  const noMsg = S.hookSignal('Notification')
  const unknown = S.hookSignal('Teleport')
  const line = S.parseStudioLine('tc agent signal --panel a-film --event Notification --message "Run verify:visual?"')
  const sig = line.ok ? S.hookSignal(line.req.event, line.req.message) : null
  const badLine = S.parseStudioLine('tc agent signal --panel a-film')
  ok('hook.1 every hook event gives its state; Notification without a message asks "Waiting for you"; an unknown event says nothing; the tc agent signal line parses to the same ask',
    states.every(Boolean) && noMsg.ask === 'Waiting for you' && unknown === null && sig?.ask === 'Run verify:visual?' && sig?.source === 'hook' && !badLine.ok,
    JSON.stringify({ noMsg, sig, badLine }))
}

// clean.1. An ask is shown to a person: no control characters, no escapes, one line, capped.
{
  const dirty = `Allow\u0007 ${ESC}[31mwrite\u009b\tto\n\nout/?`
  const long = 'x'.repeat(500)
  const c = S.cleanText(dirty)
  const l = S.cleanText(long)
  const viaOsc = scan(`${ESC}]9;Run\trm\u0001 -rf?${BEL}`).signals[0]
  ok('clean.1 cleanText drops control characters and collapses whitespace to one line; a 500-character ask is cut to 200 with an ellipsis; an OSC 9 ask is cleaned the same way',
    !/[\u0000-\u001f\u007f-\u009f]/.test(c) && c === 'Allow [31mwrite to out/?' && l.length === 200 && l.endsWith('…') && viaOsc.ask === 'Run rm -rf?', JSON.stringify({ c, viaOsc }))
}

// cost.1. Every string a card can show, in every lane, carries no money and no tokens.
{
  const words = []
  const states = ['starting', 'busy', 'idle', 'wants-you', 'exited']
  const extras = [{}, { ask: ask() }, { ask: ask([]) }, { review: { checks: 'green', files: 1, plus: 2, minus: 3 } }, { review: { checks: 'red', files: 4, plus: 2, minus: 3 } }, { review: { checks: 'running', files: 4, plus: 2, minus: 3 } }, { after: 'Night film export' }, { doing: 'ffmpeg trimming 14 clips' }]
  const kinds = ['claude', 'codex', 'shell', 'aider', 'mystery-agent']
  for (const st of states) for (const ex of extras) for (const k of kinds) for (const age of [0, 90_000, 7_200_000, 200_000_000]) {
    const w = S.deckWords(agent('z', { state: st, agent: k, ...ex }), 1000 + age)
    words.push(w.who, w.age, w.line, w.meta, ...w.buttons)
  }
  words.push(...Object.values(S.LANE_WORDS), ...Object.values(S.SOURCE_WORDS))
  const hits = [...new Set(words.filter((t) => S.NO_COST.test(t)))]
  const catches = ['$4.20', '12k tokens', '1 token', 'cost so far', 'spent today', 'credits left', 'USD'].every((t) => S.NO_COST.test(t))
  ok(`cost.1 ${words.length} card strings across every state, lane, agent kind and age carry no money or token words, and the pattern catches $, tokens, cost, spend and credits`, hits.length === 0 && catches, hits.join(' | '))
}

// cost.2. The deck, the bay and Airspace name no money or tokens in their own text.
{
  const files = ['Command.tsx', 'Bay.tsx', 'Airspace.tsx', 'air-scene.ts', 'agents.ts']
  const WORDS = /\btokens?\b|\busd\b|\bcost\b|\bspend\b|\bspent\b|\bcredits?\b|\$\s?\d/i
  const hits = []
  for (const f of files) {
    const text = code(`src/web/studio/app/${f}`).replace(/\$\{/g, '{').replace(/\$ /g, '> ')
    const strings = text.match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|>[^<>{}\n]+</g) || []
    for (const s of strings) if (WORDS.test(s)) hits.push(`${f}: ${s.slice(0, 60)}`)
  }
  ok('cost.2 no string or JSX text in Command, Bay, Airspace or the scripted agents names a dollar amount, tokens, cost, spend or credits', hits.length === 0, hits.join(' | '))
}

// source.1. Every signal source has words, so an unfamiliar agent's state is never a mystery.
{
  const sources = ['osc9', 'osc9-progress', 'osc99', 'osc777', 'osc133', 'hook', 'output', 'input', 'exit']
  const missing = sources.filter((s) => !S.SOURCE_WORDS[s] || S.SOURCE_WORDS[s].length < 6)
  ok('source.1 each of the nine signal sources has plain words for the peek ("its notify code (OSC 777)")', missing.length === 0 && S.SOURCE_WORDS.osc777 === 'its notify code (OSC 777)', missing.join(', '))
}

// state.1. The scripted agents only print; no script sets a state or an ask directly.
{
  const ag = code('src/web/studio/app/agents.ts')
  const sets = (ag.match(/set: \{[^}]*\}/g) || []).filter((s) => /\b(state|ask|source|since)\s*:/.test(s))
  const fromLive = /state: r\.live\.state, since: r\.live\.since/.test(ag)
  ok('state.1 every deck card takes its state from the fold over its bytes and hooks; no script step sets state, ask, source or since', sets.length === 0 && fromLive, sets.join(' | '))
}

// median.1. The deck's "median from ask to answer" line, and card ages.
{
  ok('median.1 median of none is 0, of [5,1,3] is 3, of [4,1,3,2] is 2.5; ages read now, 3m, 2h and 2d',
    S.median([]) === 0 && S.median([5, 1, 3]) === 3 && S.median([4, 1, 3, 2]) === 2.5 &&
    S.age(30_000) === 'now' && S.age(180_000) === '3m' && S.age(7_200_000) === '2h' && S.age(2 * 86_400_000) === '2d', '')
}

// restate.1 (M754). A needs-you card whose ask is only its state word shows no line; a real question still does.
{
  const bare = S.deckWords(agent('b', { state: 'wants-you', ask: { text: 'needs you', choices: ['Open'] } }), 1000)
  const named = S.deckWords(agent('n', { state: 'wants-you', ask: { text: 'shell — infra wants you', choices: ['Open'] } }), 1000)
  const real = S.deckWords(agent('r', { state: 'wants-you', ask: { text: 'Overwrite tests/api.test.ts?', choices: ['Open'] } }), 1000)
  ok('restate.1 an ask that only repeats the Needs you column is left off the card; a real question is kept, and the Open button stays',
    bare.line === '' && named.line === '' && real.line === 'Overwrite tests/api.test.ts?' && bare.buttons.join() === 'Open',
    JSON.stringify({ bare, named, real }))
}

summary(results)
