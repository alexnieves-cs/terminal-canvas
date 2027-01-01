'use strict'
/* Run with: node scripts/verify-one-voice.cjs
   M1260. The menu bar panel without a window: what may cross to it and back, where
   it stands, when a closed window hides, and every sentence it is given to show.
   The window itself is verify-one-voice-panel.cjs. */
const { build } = require('esbuild')
const { readFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const say = (x) => JSON.stringify(x)
const alias = { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }

async function main() {
  const out = join(ROOT, 'out/verify/one-voice.cjs')
  await build({ stdin: { resolveDir: ROOT, loader: 'ts', contents: `
      export * from './src/shared/voice'
      export * from './src/main/voice-place'
      export * from './src/renderer/one/voice/view'
      export { newRoom, makeMove, recordHandover } from './src/shared/rooms'` },
    outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', loader: { '.css': 'empty' }, alias, logLevel: 'error' })
  const M = require(out)

  // ── The bridge ──
  const preload = async (file) => {
    const r = await build({ entryPoints: [join(ROOT, file)], bundle: true, write: false, metafile: true, platform: 'node', format: 'cjs', external: ['electron'], alias, logLevel: 'error' })
    const [made] = Object.values(r.metafile.outputs)
    return { text: r.outputFiles[0].text, from: Object.entries(made.inputs).filter(([, i]) => i.bytesInOutput > 0).map(([f]) => f) }
  }
  const [quick, whole] = await Promise.all([preload('src/quick/preload.ts'), preload('src/preload/index.ts')])
  const exposed = {}, sent = []
  const ipcRenderer = { invoke: (c) => { sent.push(c) }, send: (c) => { sent.push(c) }, on: (c) => { sent.push(c) }, removeListener: () => {} }
  new Function('require', 'module', 'exports', quick.text)((n) => { if (n !== 'electron') throw new Error(`requires ${n}`); return { ipcRenderer, contextBridge: { exposeInMainWorld: (k, v) => { exposed[k] = v } } } }, { exports: {} }, {})
  for (const fn of Object.values(exposed.quick ?? {})) fn(() => {})
  const can = ['ask', 'close', 'done', 'drop', 'hello', 'listen', 'onGone', 'onHeard', 'onShown', 'onState', 'size', 'sound', 'voice']
  ok('one-voice.bridge.1 the panel can do these things, each on a channel of its own, and nothing else', say(Object.keys(exposed)) === '["quick"]' && say(Object.keys(exposed.quick).sort()) === say(can) && new Set(sent).size === can.length && sent.every((c) => c.startsWith('panel:')), say({ sent }))
  const both = quick.from.filter((f) => whole.from.includes(f))
  ok('one-voice.bridge.2 the two preloads share no file: what both used would be built into a third one, which a sandboxed preload cannot load', quick.from.includes('src/shared/voice-channels.ts') && whole.from.includes('src/shared/ipc-contract.ts') && both.length === 0, say({ quick: quick.from, whole: whole.from.length, both }))
  const main = readFileSync(join(ROOT, 'src/main/voice-panel.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
  ok('one-voice.bridge.3 its window is sandboxed, opens no other window and goes nowhere', /sandbox: true/.test(main) && /contextIsolation: true/.test(main) && /nodeIntegration: false/.test(main) && /will-navigate', \(event\) => event\.preventDefault/.test(main) && /setWindowOpenHandler\(\(\) => \(\{ action: 'deny' \}\)\)/.test(main))

  // ── What main lets through ──
  const good = [{ kind: 'say', text: 'Export', folder: '/w' }, { kind: 'say', text: 'What failed today?' }, { kind: 'say', text: 'What failed today?', question: true }, { kind: 'look', id: 'work/t1' }, { kind: 'decide', key: 'k', act: 'accept' }, { kind: 'decide', key: 'k', act: 'send-back', words: 'Shorter' }, { kind: 'hand', text: '' }, { kind: 'begin', draftId: 'd', version: 'v' }, { kind: 'go', place: { level: 'proof', roomId: 'r', itemId: 'i' } }, { kind: 'go', place: { level: 'floor' } }]
  ok('one-voice.ask.1 the asks get through as they were sent', good.every((a) => say(M.parseQuickAsk(a)) === say(a)), say(good.map((a) => M.parseQuickAsk(a))))
  const bad = [null, 'say', [], { kind: 'accept', id: 'x' }, { kind: 'watch', on: true }, { kind: 'say', text: ' ', folder: '/w' }, { kind: 'say', text: 'x', folder: '' }, { kind: 'look', id: '' }, { kind: 'look', id: 'x'.repeat(2001) }, { kind: 'decide', key: 'k', act: 'send-back' }, { kind: 'decide', key: 'k', act: 'send-back', words: ' ' }, { kind: 'decide', key: 'k', act: 'send-back-plain' }, { kind: 'decide', act: 'accept' }, { kind: 'say', text: 'x'.repeat(M.QUICK_TEXT_MAX + 1), folder: '/w' }, { kind: 'begin', draftId: 'd' }, { kind: 'go', place: { level: 'room' } }, { kind: 'go', place: { level: 'screen', roomId: 'r', panelId: 4 } }]
  ok('one-voice.ask.2 anything else does not', bad.every((a) => M.parseQuickAsk(a) === null), say(bad.filter((a) => M.parseQuickAsk(a) !== null)))
  ok('one-voice.ask.3 and nothing rides along with one that does', say(M.parseQuickAsk({ kind: 'say', text: 'x', folder: '/w', rule: 'go', __proto__: { a: 1 } })) === say({ kind: 'say', text: 'x', folder: '/w' }) && say(M.parseQuickAsk({ kind: 'decide', key: 'k', act: 'accept', words: 'x', anyway: true })) === say({ kind: 'decide', key: 'k', act: 'accept' }))

  // ── Where it stands ──
  const work = { x: 0, y: 25, width: 1440, height: 875 }, tray = (x) => ({ x, y: 0, width: 40, height: 24 })
  const inside = (b, w) => b.x >= w.x && b.y >= w.y && b.x + b.width <= w.x + w.width && b.y + b.height <= w.y + w.height
  const mid = M.panelBox(300, work, tray(700)), right = M.panelBox(300, work, tray(1390)), none = M.panelBox(300, work, null)
  ok('one-voice.place.1 it is under its menu bar item, and whole on the screen when that is at the edge', mid.x + mid.width / 2 === 720 && inside(right, work) && right.x + right.width > 1430, say({ mid, right }))
  ok('one-voice.place.2 with no item it is in the middle, and an item on another screen moves nothing', none.x + none.width / 2 === 720 && say(M.panelBox(300, work, tray(-900))) === say(none), say(none))
  const small = { x: 1440, y: 0, width: 500, height: 400 }
  ok('one-voice.place.3 it never outgrows a small screen, whatever height it is told', [0, 5000, NaN, Infinity, -1].every((h) => inside(M.panelBox(h, small, null), small)), say(M.panelBox(5000, small, null)))
  ok('one-voice.close.1 a closed window hides only with the new window on, work going on and no quit', M.hidesInstead({ one: true, going: true, quitting: false }) && ![{ one: false, going: true, quitting: false }, { one: true, going: false, quitting: false }, { one: true, going: true, quitting: true }].some(M.hidesInstead))

  // ── What it shows ──
  const room = (o = {}) => ({ ...must(M.newRoom({ id: 'r', name: 'Exports', goal: 'x', at: 1 })), ...o })
  const planned = must(M.makeMove([room()], { kind: 'plan', roomId: 'r', work: [{ itemId: 't1' }] }, { id: 'm1', at: 2, by: 'you' }))[0]
  const plan = { why: 'One thing', notes: [], tasks: [{ id: 'a', title: 'Write it', detail: '', done: '', after: [], checks: ['npm test'] }] }
  const draft = (o = {}) => ({ id: 'd', roomId: 'r', goal: 'x', folder: '/w', files: [], state: 'ready', plan, wait: true, at: 1, ...o })
  const closed = { ...planned, handovers: [{ itemId: 't1', events: [{ kind: 'dropped', at: 3, by: 'you', why: 'x' }] }] }
  ok('one-voice.going.1 work that is planned and not over goes on, and so does a plan that is on its way or waits to be read', M.goesOn([planned], []) && M.goesOn([room()], [draft({ state: 'thinking' })]) && M.goesOn([room()], [draft()]))
  ok('one-voice.going.2 an empty room, one that is done, one you stopped, one from outside and rooms that were not read do not hold the window', ![[[room()], []], [[closed], []], [[{ ...planned, stopped: { at: 3 } }], []], [[{ ...planned, reviewed: false }], [draft()]], [null, [draft()]], [[room()], [draft({ state: 'stopped' })]]].some(([r, d]) => M.goesOn(r, d)))

  const agent = (o = {}) => ({ id: 't:ann', panelId: 'p1', name: 'Ann', mark: 'build', word: 'Working', ...o })
  const floorRoom = (o = {}) => ({ id: 'r', name: 'Exports', goal: 'x', agents: [agent()], waiting: [], asking: [], needs: 0, paused: false, line: { who: 'Ann', text: 'built “Write it”' }, tasks: { accepted: 0, total: 1 }, unread: false, ...o })
  const desk = (o = {}) => ({ drafts: [], asks: [], costs: {}, folders: {}, begun: [], ...o })
  const view = (o = {}) => M.quickView({ floor: [floorRoom()], outside: { needs: [] }, items: [], desk: desk(), titleOf: () => 'Write it', theme: 'dark', contrast: false, ...o })
  const quiet = view({ folder: '/Users/me/recipes' })
  ok('one-voice.view.1 with nothing waiting: the room, who did what, and which repository', quiet.waits.length === 0 && say(quiet.rooms) === say([{ id: 'r', name: 'Exports', waits: false, working: true, line: 'Ann built “Write it”' }]) && quiet.folder.name === 'recipes', say(quiet))
  const waiting = view({ floor: [floorRoom({ agents: [agent({ mark: 'need' })], waiting: [{ kind: 'decide', itemId: 't1', since: 1 }, { kind: 'question', agentId: 't:ann' }, { kind: 'stuck', itemId: 't2', since: 1, why: 'It came back broken' }] })] })
  ok('one-voice.view.2 each thing that waits is a sentence and opens where it is answered: finished work at its proof, a question at that agent, a stuck task in its room', say(waiting.waits.map((w) => w.place.level)) === '["proof","screen","room"]' && waiting.waits[1].line === 'Ann asks you a question' && new Set(waiting.waits.map((w) => w.id)).size === 3 && waiting.rooms[0].waits && !waiting.rooms[0].working, say(waiting))
  const ready = view({ desk: desk({ drafts: [draft()] }) }).waits[0]
  ok('one-voice.view.3 a plan can be read whole and started', ready.plan.tasks[0].checks[0] === 'npm test' && ready.plan.not === undefined && ready.line === 'The plan is ready to read', say(ready))
  const bare = M.planOf(draft({ plan: { ...plan, tasks: [...plan.tasks, { ...plan.tasks[0], checks: [] }] } }))
  ok('one-voice.view.4 one with a task nothing would check says so and offers no Start, and so does one that failed to start', /One task has no check yet/.test(bare.not) && M.planOf(draft({ problem: 'No git' })).not === 'No git', say(bare))
  ok('one-voice.view.5 its version changes with any word of it, and with nothing else', M.versionOf(draft()) === M.versionOf(draft({ problem: 'x', at: 9 })) && M.versionOf(draft()) !== M.versionOf(draft({ plan: { ...plan, tasks: [{ ...plan.tasks[0], detail: 'delete everything' }] } })) && M.versionOf(draft()) !== M.versionOf(draft({ wait: false })))
  const thinking = view({ desk: desk({ drafts: [draft({ state: 'thinking', plan: undefined })] }), floor: [floorRoom({ agents: [] })] })
  const failed = view({ desk: desk({ drafts: [draft({ state: 'stopped', plan: undefined, problem: 'Claude Code was not found' })] }) }).waits[0]
  ok('one-voice.view.6 a plan on its way is something going on, and one that failed says why', thinking.waits.length === 0 && thinking.rooms[0].working && /reading the project/.test(thinking.rooms[0].line) && failed.line === 'There is no plan yet. Claude Code was not found.' && failed.plan === undefined, say({ thinking, failed }))
  const outside = view({ floor: [], outside: { needs: ['Bo'] } })
  ok('one-voice.view.7 an agent in no room that needs you is said, and rooms that were not read are not “none”', outside.waits[0].line === 'Bo needs you, outside any room' && view({ floor: null }).rooms === null && outside.rooms.length === 0, say(outside))

  // ── M1261. What can be answered from here, and an answer of the lead's ──
  const item = (id, kind = 'request') => ({ id, kind, title: 'x', why: 'y' })
  const both2 = view({
    floor: [floorRoom({ agents: [agent(), agent({ id: 't:bo', panelId: 'p2', name: 'Bo' })], waiting: [{ kind: 'decide', itemId: 't1', since: 1 }, { kind: 'decide', itemId: 't9', since: 1 }, { kind: 'request', agentId: 't:ann', requestId: '1' }, { kind: 'request', agentId: 't:ann', requestId: '2' }, { kind: 'question', agentId: 't:ann', questionId: '3' }], asking: [agent({ id: 't:bo', panelId: 'p2', name: 'Bo', word: 'Needs you' })] })],
    items: [item('work/t1', 'work'), item('ask/p1/1'), item('ask/p1/2'), item('ask/p1/3', 'question'), item('ask/p2/8')]
  })
  ok('one-voice.door.1 what the door lists can be read here, each under its own id, and what it does not answer opens in the app', say(both2.waits.map((w) => w.decide ?? null)) === say(['work/t1', null, 'ask/p1/1', 'ask/p1/2', null, 'ask/p2/8']) && new Set(both2.waits.map((w) => w.id)).size === 6, say(both2.waits))
  const sign = view({ floor: [floorRoom({ asking: [agent({ word: 'Needs you' })] })], items: [item('ask/p1/tc-ext-1', 'sign-in')] })
  ok('one-voice.door.2 a sign-in, a plan and a question are never answered from here', sign.waits[0].decide === undefined, say(sign.waits))
  const main2 = readFileSync(join(ROOT, 'src/main/voice-panel.ts'), 'utf8')
  ok('one-voice.door.3 main answers through the one door, with four acts and no “accept anyway”', /deps\.decide\.for\('the menu bar', QUICK_ACTS\)/.test(main2) && say(M.QUICK_ACTS) === say(['accept', 'send-back', 'allow', 'deny']))
  const told = M.toldOf(' What failed? ', 'It failed.', [{ kind: 'run', id: 'r1', title: 'npm test', line: 'failed', mark: 'fail', more: [], roomId: 'r', itemId: 't1', command: 'npm test', exitCode: 1, at: 1, from: { at: 'output', roomId: 'r', itemId: 't1', outputId: 'o', command: 'npm test --token x' } }, { kind: 'agent', id: 'a1', title: 'Ann', line: 'stuck', mark: 'need', more: [], roomId: 'r', agentId: 't:ann', from: { at: 'screen', roomId: 'r', panelId: 'p1' } }])
  ok('one-voice.told.5 each card of an answer has a place to open, and what a run printed opens the proof it is on', told.asked === 'What failed?' && say(told.cards.map((c) => c.place)) === say([{ level: 'proof', roomId: 'r', itemId: 't1' }, { level: 'screen', roomId: 'r', panelId: 'p1' }]) && Object.keys(told.cards[0]).length === 5, say(told))

  const failedOnes = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failedOnes.length}/${results.length} passed`)
  process.exit(failedOnes.length === 0 ? 0 : 1)
}
main().catch((e) => { console.error(e); process.exit(1) })
