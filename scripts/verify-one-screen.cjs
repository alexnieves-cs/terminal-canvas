/* M1120. Taking over a terminal, without a terminal: who may type, what waits,
   and what goes in when it is handed back. Plain node, fakes for the bridge and
   the handle. The same promises against a real program and a real xterm are in
   verify-one-screen-hands.cjs. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync } = require('node:fs')

const ROOT = join(__dirname, '..')
const DIR = join(ROOT, 'out', 'verify')
mkdirSync(DIR, { recursive: true })
const OUT = join(DIR, 'one-screen.cjs')
buildSync({
  stdin: {
    contents: `export * from './src/renderer/session/session-registry'
export * from './src/renderer/session/hands'
export { applyAgentState } from './src/renderer/session/agent-state-store'
export * from './src/renderer/terminal/picture'
export * from './src/renderer/one/screen/moments'
export * as words from './src/renderer/one/room/words'
export { whose } from './src/renderer/one/screen/whose'
export { letterSize, readable, contrast } from './src/renderer/one/screen/paint'
export { chatRows } from './src/renderer/chat/chat-model'`,
    resolveDir: ROOT, loader: 'ts'
  },
  outfile: OUT, bundle: true, platform: 'node', format: 'cjs',
  alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
})
const { createRegistry, ENTER_AFTER_MS, ANSWERED_AFTER_MS, isTerminalReply, isPointerReport, unsentAfter, readPicture, paletteColor, moments, diffOf, lineOf, letterSize, readable, contrast, applyAgentState, chatRows, words: M_WORDS, whose } = require(OUT)
const { ok, results } = require('./lib/checks.cjs').createChecks()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function setup(slow, settleMs = 0, afterKeyMs = 0, reattached = false) {
  const calls = { create: [], write: [], resize: [] }
  let onData, onExit
  const handles = new Map()
  const bridge = { pty: {
    async create(spec) { calls.create.push(spec); return { panelId: spec.panelId, pid: 1, command: 'x', cwd: '/', reattached } },
    async write(r) { calls.write.push(r) }, async resize(r) { calls.resize.push(r) }, async kill() {},
    onData(l) { onData = l; return () => {} }, onExit(l) { onExit = l; return () => {} }
  } }
  const factory = { create(id) {
    const h = {
      id, host: { id }, cols: 80, rows: 24, at: null, typable: true, options_: {}, focused: 0, attached: 0, detached: 0, gate: null, seen: [],
      attach() { h.attached++; h.at = 'panel' }, detach() { h.detached++; h.at = null },
      measureIn(box) { h.measured = box; h.cols = Math.floor(box.width / 8); h.rows = Math.floor(box.height / 16) },
      present(slot) { h.at = slot }, withdraw() { h.at = null }, setTypable(on) { h.typable = on },
      takesBlocks: () => h.blocks === true,
      gatePaste(g) { h.gate = g },
      paste(t) { if (h.gate) h.gate(t); else h.pasteThrough(t, 'program') },
      pasteThrough(t, by) { h.input(t, by === 'program') },
      write(d, drawn) { h.seen.push(d); if (d.includes('\x1b[?2004h')) h.blocks = true; if (drawn) drawn() },
      size: () => ({ cols: h.cols, rows: h.rows }), refit() { h.refits = (h.refits ?? 0) + 1 }, tail: () => [], focus() { h.focused++ },
      onInput(l) { h.input = l }, configure(o) { Object.assign(h.options_, o) }, options: () => h.options_, dispose() {}
    }
    handles.set(id, h)
    return h
  } }
  const registry = createRegistry({ bridge, factory, settleMs, afterKeyMs })
  if (slow) bridge.pty.create = async (spec) => { calls.create.push(spec); await slow; return { panelId: spec.panelId, pid: 1, command: 'x', cwd: '/', reattached: false } }
  const open = (id) => { registry.ensure(id, { panelId: id, cwd: '/', args: [] }); registry.applyTiers(Object.fromEntries(registry.all().map((s) => [s.id, 'live']))); registry.attachSlot(id); return handles.get(id) }
  const typed = (id) => calls.write.filter((w) => w.panelId === id).map((w) => w.data).join('')
  return { registry, calls, handles, open, typed, data: (panelId, data) => onData({ panelId, data }), exit: (panelId) => onExit({ panelId, exitCode: 0 }) }
}
const slot = { contains: () => true }

;(async () => {
  {
    const t = setup(); const h = t.open('a'); await sleep(1)
    const back = t.registry.lend('a', slot)
    ok('screen.lend.1 a lent terminal moves to the new screen, and its process hears no resize', h.at === slot && t.calls.resize.length === 0)
    h.cols = 40
    t.registry.attachSlot('a'); t.registry.refit('a'); t.registry.detachSlot('a'); t.registry.focus('a')
    ok('screen.lend.2 the panel cannot fit it, focus it or take it off screen meanwhile', h.at === slot && h.attached === 1 && h.detached === 0 && !h.refits && h.focused === 0 && t.calls.resize.length === 0)
    h.cols = 80
    const second = t.registry.lend('a', { other: true, contains: () => true })
    back()
    ok('screen.lend.3 the newest screen has it, and an older one giving it back does nothing', h.at !== null && h.at !== slot && t.registry.get('a').lent)
    second()
    ok('screen.lend.4 given back, the panel can have it, and it can be typed into there', h.at === null && !t.registry.get('a').lent && h.typable)
    t.registry.attachSlot('a')
    ok('screen.lend.5 back in its panel with the grid it left with, still no resize', h.at === 'panel' && t.calls.resize.length === 0)
  }
  {
    const t = setup(); t.registry.ensure('n', { panelId: 'n', cwd: '/', args: [] }); t.registry.ensure('d', { panelId: 'd', cwd: '/', args: [] }, { dormant: true })
    ok('screen.start.1 nothing to lend before it started', t.registry.lend('n', slot) === null)
    t.registry.start('n', { width: 800, height: 480 }); t.registry.start('n', { width: 80, height: 48 }); t.registry.start('d', { width: 800, height: 480 })
    ok('screen.start.2 it starts out of sight once, with its panel\'s own grid; a dormant one never does',
      t.calls.create.length === 1 && t.calls.create[0].cols === 100 && t.calls.create[0].rows === 30, JSON.stringify(t.calls.create))
  }
  {
    const t = setup(); const h = t.open('a'); await sleep(1)
    const back = t.registry.lend('a', slot)
    h.input('x'); h.input('\x1b[<0;3;4M')
    ok('screen.watch.1 watching: a key and a click reach nobody', t.typed('a') === '' && h.typable === false)
    h.input('\x1b[12;40R'); h.input('\x1b]11;rgb:ff/ff/ff\x1b\\')
    ok('screen.watch.2 watching: what the terminal answers its program still goes', t.typed('a') === '\x1b[12;40R\x1b]11;rgb:ff/ff/ff\x1b\\')
    h.paste('context')
    ok('screen.watch.3 watching: what the app pastes still goes', t.typed('a').endsWith('context'))
    ok('screen.watch.4 watching: the person\'s own paste is refused', t.registry.pasteByHand('a', 'mine') === false && !t.typed('a').includes('mine'))
    ok('screen.watch.6 and whoever watches can see that it was', t.registry.get('a').refused === 1)
    back()
    h.input('y')
    ok('screen.watch.5 back in its panel, typing works as before', t.typed('a').endsWith('y'))
  }
  {
    const t = setup(); const h = t.open('a'); const o = t.open('b'); await sleep(1)
    t.registry.setInputTargets(['a', 'b'])
    t.registry.lend('a', slot)
    ok('screen.hold.1 a person takes it over', t.registry.hold('a') === true && t.registry.get('a').held !== null && h.typable)
    h.input('l'); h.input('s')
    ok('screen.hold.2 their keys go to this one only, even with broadcast on', t.typed('a') === 'ls' && t.typed('b') === '')
    o.input('z')
    ok('screen.hold.3 and somebody else\'s broadcast does not reach it', t.typed('a') === 'ls' && t.typed('b') === 'z')
    h.paste('one'); ok('screen.hold.4 a message waits', t.registry.tell('a', 'two') === 'waiting' && t.registry.waiting('a') === 2 && t.typed('a') === 'ls')
    ok('screen.hold.5 handing back over unsent words asks first', JSON.stringify(t.registry.release('a')) === '{"kind":"unsent","waiting":2}' && t.registry.get('a').held !== null)
    ok('screen.hold.6 the person\'s own paste goes in, and counts as something they did', t.registry.pasteByHand('a', ' -la') && t.typed('a') === 'ls -la')
    { const w = setup(); w.open('w'); await sleep(1); w.registry.hold('w'); const was = w.registry.get('w').held.typed; w.registry.pasteByHand('w', 'x'); ok('screen.hold.6b only pasting is enough to have touched it', was === undefined && w.registry.get('w').held.typed === true) }
    { let go; const w = setup(new Promise((r) => { go = r })); w.open('w'); await sleep(1); const early = w.registry.pasteByHand('w', 'early'); const unsent = w.registry.get('w').unsent, sent = w.typed('w'); go(); await sleep(20); w.data('w', '$ '); await sleep(20)
      ok('screen.hold.6c pasted while it is still starting: it goes nowhere, then or later, and does not count as words on an empty line', !early && unsent === 0 && sent === '' && w.typed('w') === '', JSON.stringify([early, unsent, sent, w.typed('w')])) }
    h.input('\r')
    const answer = t.registry.release('a')
    ok('screen.hold.7 with the line sent it is handed back, and what waited goes in, in order: the message not onto the same line as what was only pasted', answer.kind === 'released' && answer.delivered === 1 && t.typed('a') === 'ls -la\rone' && t.registry.waiting('a') === 1, t.typed('a'))
    t.registry.hold('a'); h.input('\r'); t.registry.release('a'); h.paste('three')
    await sleep(ENTER_AFTER_MS + 60)
    ok('screen.hold.8 nothing slips between a message and its Enter', t.typed('a') === 'ls -la\rone\rtwo\rthree', JSON.stringify(t.typed('a')))
  }
  {
    const t = setup(); const h = t.open('a'); await sleep(1)
    ok('screen.tell.1 told without being taken over', t.registry.tell('a', 'hi') === 'sent')
    t.registry.hold('a'); h.input('k')
    await sleep(ENTER_AFTER_MS + 60)
    ok('screen.tell.2 taking over sends the message already on the line first, once', t.typed('a') === 'hi\rk', JSON.stringify(t.typed('a')))
    h.paste('late'); let drawn = 0; t.registry.onOutput('a', () => { drawn++ }); t.exit('a')
    ok('screen.tell.3 the program ended: what waited is kept to be read, nobody has it any more, and its screen is drawn again',
      t.registry.undelivered('a').join() === 'late' && t.registry.waiting('a') === 0 && t.registry.get('a').held === null && drawn === 1)
    t.registry.forgetUndelivered('a')
    ok('screen.tell.5 and is gone once somebody has seen it', t.registry.undelivered('a').length === 0)
    ok('screen.tell.4 nothing to tell or take over then', t.registry.tell('a', 'x') === 'not-running' && t.registry.hold('a') === false)
  }
  {
    const t = setup(); const h = t.open('a'); t.open('b'); await sleep(1)
    t.registry.setInputTargets(['a', 'b'])
    t.registry.tell('a', 'only a'); t.registry.tell('a', 'next')
    h.input('k')
    ok('screen.tell.6 a message goes to the one it is for, with broadcast on, and a key typed behind it comes after its Enter', t.typed('a') === 'only a\rk' && t.typed('b') === 'k', JSON.stringify([t.typed('a'), t.typed('b')]))
    await sleep(ENTER_AFTER_MS + 60)
    ok('screen.tell.7 the next one waits while words are on the line', t.typed('a') === 'only a\rk' && t.registry.waiting('a') === 1)
    h.input('\r'); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.tell.8 and goes in once they are sent', t.typed('a') === 'only a\rk\rnext\r' && t.registry.waiting('a') === 0, JSON.stringify(t.typed('a')))
    h.input('half')
    ok('screen.tell.9 words typed in its panel and never sent refuse a message', t.registry.tell('a', 'zzz') === 'half-typed' && !t.typed('a').includes('zzz'))
    t.registry.hold('a'); h.paste('waits')
    ok('screen.tell.10 taking over later still knows about them', t.registry.release('a').kind === 'unsent')
    t.registry.release('a', { anyway: true })
    ok('screen.tell.11 handed back anyway, it goes in', t.typed('a').endsWith('halfwaits'))
  }
  {
    const t = setup(); const h = t.open('ask'); await sleep(1)
    applyAgentState('ask', 'wants-you')
    t.registry.hold('ask')
    ok('screen.ask.1 a message for one that is asking waits', t.registry.tell('ask', 'hello') === 'waiting')
    t.registry.release('ask'); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.ask.2 handing back does not answer the question with it', t.typed('ask') === '' && t.registry.waiting('ask') === 1)
    // Main calls a question over at the first byte written, whatever it was.
    const key = async (data) => { h.input(data); applyAgentState('ask', 'busy'); await sleep(ENTER_AFTER_MS + 60); applyAgentState('ask', 'idle') }
    await key('\x1b[1;2R'); await key('\x1b[B')
    ok('screen.ask.3 the terminal answering its program, or an arrow in the menu, is not an answer', t.typed('ask') === '\x1b[1;2R\x1b[B' && t.registry.asking('ask') && t.registry.tell('ask', 'more') === 'waiting', JSON.stringify(t.typed('ask')))
    h.input('\r'); await sleep(2 * ENTER_AFTER_MS + 100)
    ok('screen.ask.4 Return is, and what waited goes in behind it', t.typed('ask').endsWith('\rhello\rmore\r'), JSON.stringify(t.typed('ask')))
    applyAgentState('ask', 'wants-you'); await key('2'); t.registry.tell('ask', 'after')
    ok('screen.ask.5 a number may be the first letter of an answer in words', t.registry.waiting('ask') === 1)
    await sleep(ANSWERED_AFTER_MS + 2 * ENTER_AFTER_MS)
    ok('screen.ask.6 and when nothing follows it was the answer', t.typed('ask').endsWith('2after\r'), JSON.stringify(t.typed('ask')))
    applyAgentState('ask', 'wants-you', undefined, { ask: 'Claude is waiting for your input' })
    ok('screen.ask.7 one that only finished is not asking', !t.registry.asking('ask') && t.registry.tell('ask', 'go on') === 'sent')
    await sleep(ENTER_AFTER_MS + 60); applyAgentState('ask', 'idle')
    applyAgentState('ask', 'wants-you'); t.registry.tell('ask', 'not this one'); h.input('2'); applyAgentState('ask', 'busy')
    await sleep(100); applyAgentState('ask', 'wants-you', undefined, { ask: 'Do you want to push?' }); applyAgentState('ask', 'busy'); await sleep(ANSWERED_AFTER_MS + 100)
    ok('screen.ask.9 the number that answered one question does not close the next', t.registry.asking('ask') && t.registry.waiting('ask') === 1, JSON.stringify(t.typed('ask')))
    h.input('\r'); await sleep(ENTER_AFTER_MS + 60)
    h.input('half'); applyAgentState('ask', 'wants-you'); h.input('\x1b')
    ok('screen.ask.10 Escape closes a question, and words that were on the line still count', !t.registry.asking('ask') && t.registry.tell('ask', 'x') === 'half-typed')
    h.input('\r'); applyAgentState('ask', 'idle'); applyAgentState('ask', 'wants-you'); t.registry.tell('ask', 'other way'); applyAgentState('ask', 'busy'); await sleep(ENTER_AFTER_MS + 100)
    ok('screen.ask.11 one nobody was seen to answer stays open, however busy its agent looks', !t.typed('ask').includes('other way'))
    t.registry.sendNow('ask'); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.ask.12 until a person says to send it', t.typed('ask').endsWith('other way\r'), JSON.stringify(t.typed('ask')))
    applyAgentState('ask', 'wants-you'); t.registry.tell('ask', 'forced'); t.registry.sendNow('ask'); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.ask.8 a person can say that it may go in', t.typed('ask').endsWith('forced\r') && t.registry.waiting('ask') === 0)
  }
  {
    const t = setup(); const h = t.open('a'); t.open('b'); await sleep(1)
    h.paste('pasted')
    ok('screen.line.1 what the app pasted is on the line too, so a message does not join it', t.registry.tell('a', 'x') === 'half-typed')
    h.input('\r'); t.registry.setInputTargets(['a', 'b']); h.input('both')
    ok('screen.line.2 and so is what broadcast typed there', t.registry.tell('b', 'x') === 'half-typed')
    h.input('\r'); t.registry.setInputTargets([]); t.registry.tell('b', 'going'); t.exit('b')
    ok('screen.line.3 a message whose Enter was still to come when the program ended is not lost', t.registry.undelivered('b').join() === 'going')
    t.registry.hold('a'); h.input('rm'); t.registry.tell('a', 'hello')
    t.registry.subscribe(() => { if (t.registry.get('a').held) t.registry.release('a') })
    h.input('\r'); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.line.4 handed back the moment the line is sent, the message still comes after it', t.typed('a').endsWith('rm\rhello\r'), JSON.stringify(t.typed('a')))
  }
  {
    const t = setup(null, 150); t.registry.ensure('g', { panelId: 'g', cwd: '/', args: [], agent: 'claude-code' }); t.registry.applyTiers({ g: 'live' }); t.registry.attachSlot('g'); await sleep(1)
    t.registry.tell('g', 'early'); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.start.5 an agent that has printed nothing yet is not ready to be told anything', t.typed('g') === '')
    t.data('g', 'Welcome'); applyAgentState('g', 'busy'); await sleep(100); t.data('g', '\x1b[?2004h'); await sleep(100)
    ok('screen.start.6 nor while it is still setting up its line', t.typed('g') === '' && !t.registry.ready('g'))
    await sleep(100 + ENTER_AFTER_MS)
    ok('screen.start.7 and hears it once it is quiet', t.typed('g') === 'early\r', JSON.stringify(t.typed('g')))
  }
  {
    const t = setup(); const h = t.open('q'); await sleep(1); const ask = (text) => applyAgentState('q', 'wants-you', undefined, { ask: text })
    ask('First?'); h.input('\x1b[B'); applyAgentState('q', 'busy'); h.input('\x1b[B'); h.input('\r')
    ok('screen.ask.13 an arrow in a menu and Return leave no words on the line', t.registry.tell('q', 'one') === 'sent')
    await sleep(ENTER_AFTER_MS + 60)
    ask('Second?'); h.input('h'); h.input('e'); h.input('y'); await sleep(ANSWERED_AFTER_MS + 60)
    ok('screen.ask.14 a word that ends in y is not a yes', t.registry.asking('q'))
    h.input('\r'); applyAgentState('q', 'idle'); ask('Agent turn complete'); h.input('\x1b[A'); h.input('\x1b')
    ok('screen.ask.16 a notice may come at a line, whatever it says: Up brought words back, and Escape may have left them', t.registry.tell('q', 'x') === 'half-typed')
    h.input('\r'); h.input('half'); ask('Fourth?'); h.input('\r')
    ok('screen.ask.17 the Return that answers a question does not send what was on the line before it', t.registry.tell('q', 'x') === 'half-typed')
    h.input('\r'); h.input('half'); ask('Fifth?'); h.input('1'); await sleep(ANSWERED_AFTER_MS + 60)
    ok('screen.ask.18 and a number still answers over it', !t.registry.asking('q') && t.registry.tell('q', 'x') === 'half-typed')
    h.input('\r'); ask('Quick?'); h.input('2'); ask('And this?'); h.input('\r')
    ok('screen.ask.19 two quick questions leave nothing on the line', t.registry.tell('q', 'two') === 'sent')
    await sleep(ENTER_AFTER_MS + 60); h.input('half'); applyAgentState('q', 'idle'); applyAgentState('q', 'wants-you'); h.input('\r')
    ok('screen.ask.20 Return at a bell alone sent the line', t.registry.tell('q', 'three') === 'sent')
    await sleep(ENTER_AFTER_MS + 60); ask('Agent turn complete'); h.input('half a prompt'); ask('Run it?'); h.input('\r')
    ok('screen.ask.21 words begun after a notice are still there after the question that follows it', t.registry.tell('q', 'x') === 'half-typed')
    h.input('\r'); ask('Second?'); h.input('\r'); ask('Third?')
    ok('screen.ask.15 a question right behind another, with nothing between, is a question', t.registry.asking('q'))
  }
  {
    const t = setup(null, 0, 0, true); t.registry.ensure('n', { panelId: 'n', cwd: '/', args: [], agent: 'codex' }); t.registry.applyTiers({ n: 'live' }); t.registry.attachSlot('n'); await sleep(1)
    t.registry.tell('n', 'a\nb'); t.registry.tell('n', 'c\nd'); t.registry.sendNow('n'); await sleep(2 * ENTER_AFTER_MS + 100)
    ok('screen.start.14 a person can send them all the same', t.typed('n') === 'a\nb\rc\nd\r', JSON.stringify(t.typed('n')))
  }
  {
    const t = setup(null, 5000, 0, true); t.registry.ensure('r', { panelId: 'r', cwd: '/', args: [], agent: 'codex' }); t.registry.applyTiers({ r: 'live' }); t.registry.attachSlot('r'); await sleep(1)
    ok('screen.start.11 one that was running all along is ready at once', t.registry.ready('r') && t.registry.tell('r', 'hi') === 'sent' && t.typed('r') === 'hi')
  }
  {
    const t = setup(null, 0, 200); const h = t.open('k'); await sleep(1)
    applyAgentState('k', 'wants-you'); t.registry.tell('k', 'Message'); h.input('\x1b'); await sleep(100)
    ok('screen.key.1 a message does not come right behind a key, where a program would read the two as one', t.typed('k') === '\x1b')
    await sleep(120 + ENTER_AFTER_MS + 60)
    ok('screen.key.2 it comes a moment later', t.typed('k') === '\x1bMessage\r', JSON.stringify(t.typed('k')))
    applyAgentState('k', 'idle'); await sleep(200); t.registry.tell('k', 'between'); await sleep(ENTER_AFTER_MS / 2); applyAgentState('k', 'wants-you'); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.key.3 a question that opens before its Enter is not answered by it, and the words are kept to copy', t.typed('k').endsWith('between') && t.registry.undelivered('k').join() === 'between', JSON.stringify(t.typed('k')))
  }
  {
    const t = setup(); t.registry.ensure('m', { panelId: 'm', cwd: '/', args: [], agent: 'codex' }); t.registry.applyTiers({ m: 'live' }); t.registry.attachSlot('m'); await sleep(1)
    t.data('m', 'banner'); await sleep(50)
    ok('screen.start.8 quiet after its first words is not ready, while it has not set up its line', !t.registry.ready('m'))
    t.registry.tell('m', 'one\ntwo'); await sleep(5100)
    ok('screen.start.12 and whoever tells it more is told that it waits', t.registry.tell('m', 'three\nfour') === 'waiting')
    ok('screen.start.9 one that never does is told things after five seconds, but not several lines it would read apart', t.registry.ready('m') && t.registry.inLines('m') && t.typed('m') === '')
    t.registry.hold('m')
    ok('screen.start.13 nor is it said to have gone in on handing back', t.registry.release('m').delivered === 0)
    t.data('m', '\x1b[?2004h'); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.start.10 and those go in when it can take them', t.typed('m').startsWith('one\ntwo\r') && !t.registry.inLines('m'), JSON.stringify(t.typed('m')))
  }
  {
    let go; const t = setup(new Promise((r) => { go = r })); t.open('s')
    ok('screen.start.3 one that is starting cannot be taken over, and a message waits for it', t.registry.hold('s') === false && t.registry.tell('s', 'hi') === 'waiting' && t.typed('s') === '')
    go(); await sleep(ENTER_AFTER_MS + 60)
    ok('screen.start.4 and goes in when it has started', t.typed('s') === 'hi\r', JSON.stringify(t.typed('s')))
  }
  {
    const t = setup(); t.open('v'); await sleep(1); const all = t.registry.version(), news = t.registry.statusVersion()
    t.registry.applyTiers({ v: 'card' })
    ok('screen.news.1 a panel that only went further away is a change, and no news about its program', t.registry.version() > all && t.registry.statusVersion() === news)
    t.exit('v')
    ok('screen.news.2 a program that ended is', t.registry.statusVersion() > news)
  }
  {
    const t = setup(); t.open('a'); await sleep(1)
    let n = 0
    t.data('a', 'x'); const off = t.registry.onOutput('a', () => { n++ }); t.data('a', 'y'); off(); t.data('a', 'z')
    ok('screen.output.1 a screen hears its own output while it listens, and only then', n === 1)
    t.registry.applyTiers({ a: 'card' })
    const back = t.registry.lend('a', slot)
    const s = t.registry.get('a'); s.seenAt = 0; s.lastFocusedAt = 0
    ok('screen.memory.1 a terminal on this screen keeps its scrollback', t.registry.rationMemory().length === 0)
    back(); s.seenAt = 0
    ok('screen.memory.2 trimmed when nobody looks, whole again when lent', t.registry.rationMemory().length === 1 && (t.registry.lend('a', slot), !s.rationed))
  }

  ok('screen.reply.1 answers are told from keys', ['\x1b[?1;2c', '\x1b[>0;276;0c', '\x1b[0n', '\x1b[I', '\x1b[O', '\x1b[?2026;2$y', '\x1b[1;1R\x1b[?1;2c', '\x1bP1$r0m\x1b\\'].every(isTerminalReply))
  ok('screen.reply.2 keys are not answers', ['a', '\r', '\x1b', '\x1b[A', '\x1bOP', '\x1b[Z', '\x1b[200~c\x1b[201~', '\x1b[<0;1;1M', 'R'].every((k) => !isTerminalReply(k)) && isPointerReport('\x1b[<64;10;10M\x1b[<64;10;10M'))
  const line = (...keys) => keys.reduce(unsentAfter, 0)
  ok('screen.unsent.1 letters count, and Enter, ^C and ^U clear them', line('a', 'b') === 2 && line('a', '\r') === 0 && line('a', '\x03') === 0 && line('abc', '\x15') === 0 && line('a', '\r', 'b') === 1)
  ok('screen.unsent.2 sideways arrows and answers do not count, a backspace takes one off', line('\x1b[C', '\x1b[1;2R', '\x1bOD') === 0 && line('a', '\x7f', '\x7f') === 0)
  ok('screen.unsent.4 a line from history is on the line, and Option+Enter does not send it', line('\x1b[A') === 1 && line('\x1bOA', '\x12') === 1 && line('a', '\x1b\r') === 2 && line('\x1b[A', '\r') === 0)
  ok('screen.unsent.3 a pasted block is on the line, line breaks and all', line('\x1b[200~a\rb\x1b[201~') === 3)

  // A picture from a buffer of plain cells.
  const cell = (ch, o = {}) => ({ getChars: () => ch, getWidth: () => o.w ?? 1, isFgDefault: () => o.fg === undefined, isFgRGB: () => o.rgb === true, getFgColor: () => o.fg ?? 0,
    isBgDefault: () => o.bg === undefined, isBgRGB: () => false, getBgColor: () => o.bg ?? 0, isInverse: () => (o.inv ? 1 : 0), isBold: () => 0, isDim: () => 0, isInvisible: () => (o.hid ? 1 : 0) })
  const row = (cells) => ({ getCell: (x) => cells[x] ?? cell(''), translateToString: () => cells.map((c) => c.getChars()).join('') })
  const lines = [row([cell('o')]), row([]), row([cell('你', { w: 2 }), cell('', { w: 0 }), cell('a', { fg: 1 }), cell('b', { fg: 1 }), cell('s', { hid: true })]), row([])]
  const pic = readPicture({ cols: 6, options: { theme: { red: '#f00', background: '#000', foreground: '#fff' } }, buffer: { active: { length: 4, getLine: (y) => lines[y] } } }, 2)
  ok('screen.picture.1 anchored on the last row that holds anything, blanks inside kept', pic.rows.length === 2 && pic.rows[0].length === 0, JSON.stringify(pic))
  ok('screen.picture.2 runs are placed by their cell, so a wide letter pushes nothing', pic.rows[1][0].text === '你' && pic.rows[1][1].col === 2 && pic.rows[1][1].text === 'ab' && pic.rows[1][1].fg === '#f00')
  ok('screen.picture.3 hidden text stays hidden', !JSON.stringify(pic).includes('"s"'))
  ok('screen.picture.4 the 256 colours', paletteColor(16, {}) === '#000000' && paletteColor(196, {}) === '#ff0000' && paletteColor(231, {}) === '#ffffff' && paletteColor(232, {}) === '#080808' && paletteColor(255, {}) === '#eeeeee')

  // What a chat agent did, from its transcript.
  const use = (id, name, input) => ({ type: 'tool_use', id, name, input })
  const turn = (role, ...blocks) => ({ id: `${role}${Math.random()}`, role, at: 1, blocks })
  {
    // M1005. The room's own orders are folded to a few words and the form at the end of a report is read, for every order the runner can give.
    const W = M_WORDS, t = { id: 'i', title: 'Add two numbers', checks: ['npm test'] }, ref = W.refOf('i', 3)
    const one = (role, text) => moments(chatRows([{ id: 'x', role, blocks: [{ type: 'text', text }], at: 1 }], null))[0]
    const told = [W.buildOrder(t, ref), W.breakOrder(t, 'abc', null, ref), W.fixOrder(t, { findings: ['x'] }, false, ref), W.fixOrder(t, { findings: ['x'] }, true, ref), W.readOrder(t, 'abc', null, ref), W.settleOrder(t, 'main', ['a.js'], ref), W.goOn(ref), W.askVerdict('breaking', ref), W.askTidy('reading', ref)].map((x) => one('user', x))
    const mates = [{ id: 'ada', chats: [] }, { id: 'bo', chats: ['old'] }]
    ok('view.whose.1 a hired agent\'s chat is its agent\'s though no profile lists it, an old one is found by the list, and one that is nobody\'s is its own', whose('new', 'ada', mates).teammate?.id === 'ada' && whose('new', 'ada', mates).id === 't:ada' && whose('old', undefined, mates).id === 't:bo' && whose('x', undefined, mates).id === 'p:x' && whose('x', 'gone', mates).id === 't:gone')
    ok('view.told.1 an order from the room is told apart from a person\'s words, and says what it asks for', told.every((m) => m?.kind === 'told') && told.map((m) => m.what.split(' ').pop()).join() === 'build,break,fix,fix,cold,settle,on,again,again' && one('user', 'Build this. Please').kind === 'you', JSON.stringify(told.map((m) => m?.what)))
    const mine = ['Stop. Why were you told this?\n\nHandover i/1.', 'Please do not touch the login page.\n\nHandover notes/2.'].map((x) => one('user', x))
    ok('view.told.3 a person who writes like an order, or pastes the end of one, is still shown in full', mine.every((m) => m.kind === 'you'), JSON.stringify(mine))
    const kept = ['I never got to {"verdict" because the tests hang.', 'It breaks.\n{"verdict":"broken","findings":["Crashes on an empty', '{"verdict":"held","findings":[],"notes":"I ran half"}', '{"verdict":"broken","findings":["one",{"what":"two"}]}']
    const half = (live) => moments([{ kind: 'text', id: 'l', turnId: 't', text: 'Half.\n\n{"verdict":"cle', live }])[0].text
    ok('view.told.4 a form still being written is not shown; a report cut short, or with more in it than its form asks for, loses nothing, and a block of its own stays closed', half(true) === 'Half.' && half(false) !== 'Half.' && kept.every((x) => one('assistant', x).text === x) && one('assistant', 'It printed:\n```\nboom\n```\n{"verdict":"broken","findings":["Crashes"]}').text === 'It printed:\n```\nboom\n```\n\nCrashes', JSON.stringify(kept.map((x) => one('assistant', x))))
    const says = (x) => { const m = one('assistant', x); return [m?.text, m?.verdict] }
    const got = [says('Done.\n\n{"verdict":"held","findings":[]}'), says('It fails.\n```json\n{"verdict": "broken", "findings": ["Zero {0} fails"]}\n```'), says('The form is {"verdict": "held"} and I am not done.'), says('Plain words'), says('Read it.\n\n{"findings":["It adds {a}"],"verdict":"clean"}')]
    ok('view.told.2 a report shows its findings and its verdict in words, never the form', JSON.stringify(got) === JSON.stringify([['Done.', 'It says it could not break it'], ['It fails.\n\nZero {0} fails', 'It says it broke it'], ['The form is {"verdict": "held"} and I am not done.', undefined], ['Plain words', undefined], ['Read it.\n\nIt adds {a}', 'It says it would keep it']]), JSON.stringify(got))
  }
  const did = moments(chatRows([
    turn('user', { type: 'text', text: 'Do it' }),
    turn('assistant', { type: 'thinking', text: 'secret plan' }, { type: 'text', text: '## Now\nstarting' }, use('1', 'Bash', { command: 'npm test' }), use('2', 'Edit', { file_path: '/w/a.ts', old_string: 'a\nb\nc', new_string: 'a\nB\nc' }), use('3', 'Write', { file_path: '/w/n.ts', content: 'x\ny\n' }), use('4', 'Read', { file_path: '/w/a.ts' }), use('5', 'Edit', { file_path: '/w/z.ts' })),
    turn('user', { type: 'tool_result', toolUseId: '1', content: 'ok\n', isError: false }, { type: 'tool_result', toolUseId: '5', content: 'not found', isError: true })
  ], null))
  ok('screen.moments.1 a transcript as what happened, in order, without what it only thought', did.map((m) => m.kind).join() === 'you,said,ran,changed,changed,did,changed' && !JSON.stringify(did).includes('secret'), did.map((m) => m.kind).join())
  ok('screen.moments.2 a command with its answer; a call nobody answered is not called done', did[2].output === 'ok' && did[2].state === 'done' && did[3].state === 'no result')
  ok('screen.moments.3 a change says both sides once, and a new file is all added', did[3].lines.map((l) => l.sign + l.text).join() === ' a,-b,+B, c' && did[4].lines.map((l) => l.sign + l.text).join() === '+x,+y')
  ok('screen.moments.4 a change that failed says why', did[6].problem === 'not found' && lineOf(did) === 'Could not change z.ts', lineOf(did))
  ok('screen.moments.5 the line under a name is words, not marks', lineOf(did.slice(0, 2)) === 'Now' && lineOf([]) === '')
  ok('screen.moments.6 a passage that only grew keeps its ends', diffOf('a\na', 'a\na\na').map((l) => l.sign).join('') === '  +' && diffOf('', 'q').length === 1 && diffOf('q', '').length === 1)
  ok('screen.paint.1 letters never get smaller than can be read', letterSize({ width: 300, height: 200 }, 200) === 11 && letterSize({ width: 900, height: 200 }, 10) === 14)
  ok('screen.paint.2 yellow on white is darkened until it can be read, and a colour that can be is left alone', readable('#ffff00', '#ffffff', '#1f2430') !== '#ffff00' && readable('#aa0000', '#ffffff', '#1f2430') === '#aa0000' && readable('#ffff00', '#000000', '#ffffff') === '#ffff00' && contrast(readable('#888888', '#cc0000', '#1f2430').match(/\d+/g).map(Number), [204, 0, 0]) >= 4.5)

  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})()
