/* M1201. Who may use a browser of its own, and how it asks: the words of `tc browser`, the line on the socket, main's
   second reading, and the rules about rooms, turns, Stop and take-over. The engine here is a pretend one. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const ROOT = join(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const load = (source, name) => {
  const outfile = join(ROOT, 'out', 'verify', name)
  buildSync({ stdin: { contents: source, resolveDir: ROOT, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], outfile, logLevel: 'error', alias: { '@shared': join(ROOT, 'src/shared') } })
  return require(outfile)
}
const J = JSON.stringify

;(async () => {
  const M = load(`export * from './src/shared/browser-ask'; export * from './src/main/browser-doors'; export { approvalRisk } from './src/shared/approval-risk';
    export { answerRequest } from './src/shared/rooms/rule'; export { buildRequest, runCli } from './src/cli/tc'; export { parseControlLine } from './src/main/control-protocol'; export { createControlHandler } from './src/main/control-handler';
    export { headlessArgs } from './src/main/agent-session-args'; export { MCP_BROWSER_TOOL, callTool } from './src/cli/mcp'; export { USAGE } from './src/cli/tc'; export { parseEventRow } from './src/shared/run-ledger'`, 'one-browser-doors.cjs')
  const TMP = fs.mkdtempSync(join(tmpdir(), 'tc-doors-'))

  // ---- the words ----
  const plainEnv = { TC_PANEL_TOKEN: 'f'.repeat(32), PWD: '/work' }
  const env = { ...plainEnv, TC_BROWSER: '1' }
  const sent = (...argv) => { const r = M.buildRequest(['browser', ...argv], env); return r.kind === 'ok' ? JSON.parse(r.line).ask : r.error }
  const table = [
    [['open', 'localhost:3000'], { do: 'open', url: 'localhost:3000' }], [['read'], { do: 'read' }], [['click', 'e7'], { do: 'click', ref: 'e7' }], [['click', 'e7', '--ok'], { do: 'click', ref: 'e7', ok: true }],
    [['type', 'e7', 'two', 'words', '--add', '--enter'], { do: 'type', ref: 'e7', text: 'two words', add: true, enter: true }], [['type', 'e7', 'a --enter b'], { do: 'type', ref: 'e7', text: 'a --enter b' }],
    [['wait', '--gone', 'Loading', '--ms', '500'], { do: 'wait', gone: 'Loading', ms: 500 }], [['wait', 'Saved'], { do: 'wait', text: 'Saved' }], [['scroll', 'down'], { do: 'scroll', to: 'down' }],
    [['upload', 'e2', 'a.png'], { do: 'upload', ref: 'e2', path: '/work/a.png' }], [['press', 'Enter'], { do: 'press', key: 'Enter' }]
  ].filter(([argv, want]) => J(sent(...argv)) !== J(want)).map(([argv]) => `${argv.join(' ')}: ${J(sent(...argv))}`)
  const wrong = [['fly'], ['click', 'the button'], ['press', 'a'], ['open'], ['wait'], ['wait', 'x', '--ms', '99999'], ['read', 'more']].filter((a) => typeof sent(...a) !== 'string')
  ok('one-browser.words.1 tc browser reads each verb, a flag only at the end of what is typed, and a file from the folder it is run in; what makes no sense is refused with a reason', table.length === 0 && wrong.length === 0, J({ table, wrong }))
  const line = (ask, more = {}) => M.parseControlLine(J({ verb: 'browser', ask, token: 't', ...more }))
  const bad = [line({ do: 'open', url: 'x', allow: true }), line({ do: 'click', ref: 'e1; rm' }), line({ do: 'type', ref: 'e1', text: 5 }), line({ do: 'constructor' }), line('read'), line({ do: 'read' }, { token: undefined }), line({ do: 'press', key: 'toString' }), line({ do: 'type', ref: 'e1', text: 'x'.repeat(20001) })]
  ok('one-browser.words.2 main reads the request again from scratch: a field it does not know, a mark that is none and a request without a token are refused', bad.every((r) => r.kind === 'bad') && line({ do: 'read' }).kind === 'ok', J(bad))

  // ---- whose it is ----
  const calls = []
  const handler = M.createControlHandler({ panelOfToken: (t) => t === 'mine' ? 'p1' : undefined, browser: async (panel, ask) => { calls.push([panel, ask.do]); return ask.do === 'back' ? { ok: false, why: 'no', waiting: true } : { ok: true, text: 'a\nb', url: 'u', title: 't' } } })
  const by = async (token, ask = { do: 'read' }) => handler({ verb: 'browser', ask, token })
  const good = await by('mine'), alien = await by('else'), waits = await by('mine', { do: 'back' })
  const cli = async (reply) => { let out = '', err = ''; const code = await M.runCli(['browser', 'read'], { ...env, TC_CONTROL_SOCKET: '/s' }, async () => J(reply), { stdout: (s) => { out += s }, stderr: (s) => { err += s } }); return { code, out, err } }
  const shown = await cli({ ok: true, text: 'line one\nline two' }), told = await cli({ ok: false, error: 'the person said no' })
  ok('one-browser.whose.1 the panel behind the token is the one whose browser it is, and any other token has none', good.ok && good.text === 'a\nb' && !alien.ok && !waits.ok && waits.waiting === true && J(calls) === J([['p1', 'read'], ['p1', 'back']]), J({ good, alien, waits, calls }))
  ok('one-browser.whose.2 a page is printed as lines, and a refusal goes to the other stream with exit 1', shown.code === 0 && shown.out === 'line one\nline two\n' && told.code === 1 && told.out === '' && /said no/.test(told.err), J({ shown, told }))

  // ---- when ----
  const seat = (panelId, more = {}) => ({ agentId: `p:${panelId}`, role: 'builder', panelId, ...more })
  const room = (id, team, more = {}) => ({ id, name: id, goal: '', team, plan: [{ itemId: 'i1' }], handovers: [], memory: [], rule: 'go', moves: [], createdAt: 1, rev: 1, ...more })
  let rooms = [room('r1', [seat('p1'), seat('p2', { lentTo: 'r2' })]), room('r2', [seat('p2')])]
  let on = true
  const agents = { p1: { status: 'streaming' }, p2: { status: 'streaming' }, p9: { status: 'streaming' } }
  const asks = [], stops = [], ran = [], cut = []
  let browsers = [], tick = null
  const file = join(TMP, 'sites.json')
  const forgiven = []
  const make = () => {
  let drops = false
    const d = M.createBrowserDoors({ on: () => on, rooms: () => rooms, agent: (p) => agents[p], sitesFile: file, warn: () => {}, every: (_ms, look) => { tick = look; return () => { tick = null } },
      askExternal: async (...a) => { asks.push(a); if (drops) { a[5](); return false } return true } })
    d.start({ run: async (who, c) => { ran.push([who.panelId, who.roomId, c.do]); browsers = [{ ...who, url: '' }]; return { ok: true, text: '', url: '', title: '' } }, stop: async (p, why) => { stops.push([p, why]); browsers = browsers.filter((b) => b.panelId !== p) }, stopRoom: async () => {}, stopAll: async () => {}, limitsChanged: (r) => cut.push(r), forgive: (p) => forgiven.push(p), open: () => browsers })
    return d
  }
  const D = make()
  const why = async (p) => { const r = await D.run(p, { do: 'read' }); return r.ok ? 'ok' : r.why }
  const first = await why('p1'), lent = await why('p2'), nobody = await why('p9')
  ok('one-browser.when.1 an agent in a room has a browser, one lent out has it in the room it works in, and one in no room has none', first === 'ok' && lent === 'ok' && J(ran) === J([['p1', 'r1', 'read'], ['p2', 'r2', 'read']]) && /only an agent working in a room/.test(nobody), J({ first, lent, nobody, ran }))
  const cases = []
  const tryIt = async (name, change, undo) => { change(); cases.push([name, await why('p1')]); undo() }
  const was = rooms
  await tryIt('switch', () => { on = false }, () => { on = true })
  await tryIt('stopped', () => { rooms = [room('r1', [seat('p1')], { stopped: 5 })] }, () => { rooms = was })
  await tryIt('imported', () => { rooms = [room('r1', [seat('p1')], { reviewed: false })] }, () => { rooms = was })
  await tryIt('finished', () => { rooms = [room('r1', [seat('p1')], { handovers: [{ itemId: 'i1', events: [{ kind: 'dropped', at: 1, by: 'you', why: 'x' }] }] })] }, () => { rooms = was })
  await tryIt('taken', () => { agents.p1 = { status: 'streaming', withYou: { since: 1 } } }, () => { agents.p1 = { status: 'streaming' } })
  await tryIt('idle', () => { agents.p1 = { status: 'ready' } }, () => { agents.p1 = { status: 'streaming' } })
  await tryIt('gone', () => { delete agents.p1 }, () => { agents.p1 = { status: 'streaming' } })
  const after = await why('p1')
  ok('one-browser.when.2 with the switch off, in a room that was stopped, finished or sent by somebody else, while the person has taken over, and outside a turn of its own, it has none', cases.every(([, w]) => w !== 'ok') && new Set(cases.map(([, w]) => w)).size === 7 && after === 'ok', J({ cases, after }))
  stops.length = 0
  D.interrupted('p1')
  const stopped = await why('p1')
  D.heard({ type: 'status', id: 'p1', status: 'ready' })
  const next = await why('p1')
  D.heard({ type: 'status', id: 'p1', status: 'exited' })
  const closed = stops.length
  const halted = []
  for (const w of ['taken', 'correction', 'limit']) { D.interrupted('p1', w); halted.push([await why('p1'), stops.length - closed]); D.heard({ type: 'status', id: 'p1', status: 'ready' }) }
  stops.length = closed
  ok('one-browser.when.5 a person who takes it over or corrects it keeps the page, and the agent may not use it; a limit closes it, and is not said to be the person', J(halted.map((k) => k[1])) === '[0,0,1]' && /taken over/.test(halted[0][0]) && /tell you/.test(halted[1][0]) && /limit/.test(halted[2][0]), J(halted))
  ok('one-browser.when.3 Stop closes the browser at once and holds until that turn is over, and so does a no; an agent that is gone has its browser closed', /stopped you/.test(stopped) && forgiven[0] === 'p1' && next === 'ok' && J(stops.map((s) => s[0])) === J(['p1', 'p1']), J({ stopped, next, stops }))
  await why('p1')
  stops.length = 0
  tick()
  const quiet = stops.length
  rooms = [room('r1', [seat('p1')], { stopped: 5 })]
  tick()
  rooms = was
  await why('p1')
  rooms = [room('r1', []), room('r3', [seat('p1')])]
  tick()
  rooms = was
  tick()
  ok('one-browser.when.4 a room\'s Stop everybody closes its browsers without the agent asking for anything, and so does moving to another room; with none open nothing keeps looking', quiet === 0 && stops.length === 2 && /stopped this room/.test(stops[0][1]) && /another room/.test(stops[1][1]) && tick === null, J({ quiet, stops }))

  // ---- asking, and the list of sites ----
  drops = true
  const unanswered = await D.rules.ask({ panelId: 'p1', roomId: 'r1' }, { kind: 'site', site: 'https://a.test' }, new AbortController().signal)
  drops = false
  ok('one-browser.ask.4 a question that left the card unanswered is not a no', unanswered === 'dropped', J(unanswered))
  await D.rules.ask({ panelId: 'p1', roomId: 'r1' }, { kind: 'site', site: 'https://a.test' }, new AbortController().signal)
  await D.rules.ask({ panelId: 'p1', roomId: 'r1' }, { kind: 'pay', button: 'Pay', on: 'https://a.test' }, new AbortController().signal)
  ok('one-browser.ask.3 the card is given the question in words, and no field of it to read as code', asks.at(-1).length === 6 && J(Object.keys(asks.at(-1)[2])) === '["description"]' && /^Press "Pay" on https:\/\/a\.test\?/.test(asks.at(-1)[2].description), J(asks.at(-1)))
  const [q1, q2] = asks
  ok('one-browser.ask.2 every question has a name of its own and counts as high risk, so neither an earlier yes nor a room on Go ahead answers it', q1[0] === 'p1' && q1[1] !== q2[1] && asks.every((a) => M.approvalRisk(a[1], a[2]) === 'high' && ['ask', 'ask-risky', 'go'].every((rule) => M.answerRequest(rule, { tool: a[1], input: a[2] }).who === 'you')) && /a\.test/.test(q1[3]), J(asks))
  D.rules.allowSite('r1', 'https://a.test'); D.rules.allowSite('r1', 'https://b.test'); D.rules.allowSite('r1', 'https://b.test/path')
  const again = make()
  const kept = again.rules.sites('r1')
  const mode = fs.statSync(file).mode & 0o777
  again.forbid('r1', 'https://a.test')
  fs.writeFileSync(join(TMP, 'x'), '')
  const left = make().rules.sites('r1')
  fs.writeFileSync(file, '{"rooms":{"r1":["https://ok.test","https://ok.test/x","file:///etc",7]},"r2":3}')
  const read = make().rules.sites('r1')
  fs.writeFileSync(file, 'broken')
  ok('one-browser.sites.1 what was allowed is kept for that room only, in a file only the person can read; taken off it is gone and cut; a file that is damaged allows nothing', J(kept) === J(['https://a.test', 'https://b.test']) && again.rules.sites('r2').length === 0 && mode === 0o600 && J(left) === J(['https://b.test']) && J(cut) === J(['r1']) && J(read) === J(['https://ok.test']) && make().rules.sites('r1').length === 0, J({ kept, mode, left, cut, read }))

  // ---- what the agent is told, and the record ----
  const plain = M.headlessArgs({ sessionId: 's', resume: false, appendSystemPrompt: 'Be brief.' })
  const withOne = M.headlessArgs({ sessionId: 's', resume: false, appendSystemPrompt: 'Never push, never merge.', browserDir: '/pics' })
  const at = withOne.indexOf('--append-system-prompt')
  ok('one-browser.told.1 an agent with a browser is told so and may use that one command without a question for each click; one without is started as before', !plain.join(' ').includes('browser') && withOne[withOne.indexOf('--allowed-tools') + 1] === 'Bash(tc browser:*)' && withOne[withOne.indexOf('--add-dir') + 1] === '/pics' && withOne[at + 1].startsWith('Never push') && withOne[at + 1].includes(M.BROWSER_ORDER) && withOne.includes('--disallowed-tools'), J({ plain, withOne }))
  const lines = []
  const tool = await M.MCP_BROWSER_TOOL.run({ do: 'click', ref: 'e3' }, { env, send: async (l) => { lines.push(JSON.parse(l)); return { kind: 'reply', reply: { ok: true } } } })
  const refused = await M.MCP_BROWSER_TOOL.run({ do: 'click', ref: 'e3', force: true }, { env, send: async () => { lines.push('sent') } })
  ok('one-browser.told.2 the MCP tool is the same request with the panel\'s token, and one that makes no sense is refused before it is sent', tool.kind === 'reply' && J(lines) === J([{ verb: 'browser', ask: { do: 'click', ref: 'e3' }, token: env.TC_PANEL_TOKEN }]) && refused.kind === 'refused', J({ lines, refused }))
  const connect = async () => '{"ok":true,"text":"page"}'
  const [without, withIt] = [await M.callTool('browser', { do: 'read' }, { env: { ...plainEnv, TC_CONTROL_SOCKET: '/s' }, connect }), await M.callTool('browser', { do: 'read' }, { env: { ...env, TC_CONTROL_SOCKET: '/s' }, connect })]
  ok('one-browser.told.3 only an agent that was given a browser has the tool; the command\'s own help and every other client are as they were', without.isError === true && /no tool named/i.test(J(without)) && withIt.isError !== true && !/browser open/.test(M.USAGE), J({ without, withIt }))
  const kit = [M.buildRequest(['browser', 'reload'], plainEnv), M.buildRequest(['browser', 'read'], env)]
  ok('one-browser.told.4 without a browser, `tc browser …` is still a kit\'s command, as it was before', !/"ask"/.test(kit[0].line ?? '') && /"space":"browser"|browser/.test(kit[0].line ?? '') && /"ask"/.test(kit[1].line ?? ''), J(kit))
  const events = [{ kind: 'assigned', at: 1, agent: 't:ann', by: 'lead' }]
  const item = M.itemOf(room('r1', [{ agentId: 't:ann', panelId: 'p1' }], { handovers: [{ itemId: 'i1', events }, { itemId: 'i2', events: [{ ...events[0], at: 9 }] }] }), 'p1')
  const row = M.parseEventRow(M.actRow({ panelId: 'p1', roomId: 'r1', at: 5, what: 'Clicked "Save"', url: 'http://localhost:3000/', picture: '/pics/1.jpg' }, 'browser:p1', item))
  ok('one-browser.record.1 what it did is a row of the record with its address, its picture by name and the task it was for', row !== null && row.itemId === 'i2' && row.title === 'Clicked "Save"' && row.detail === 'http://localhost:3000/' && J(row.paths) === J(['/pics/1.jpg']) && row.source === 'agent', J(row))

  fs.rmSync(TMP, { recursive: true, force: true })
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})().catch((e) => { console.error(e); process.exit(1) })
