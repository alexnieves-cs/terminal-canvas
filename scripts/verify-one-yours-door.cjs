/* M1303. NO AGENT SEES A TERMINAL YOU KEEP IN A ROOM, asked the way an agent asks: an MCP client, over the real control
   socket, through the real plan runner and the app's own executor (canvas/palette-actions/executor.ts), against rooms
   made by the real moves. Plain node. The silent failure: a second door that answers. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync, mkdtempSync, rmSync, readFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const net = require('node:net')
const ROOT = join(__dirname, '..'), DIR = join(ROOT, 'out', 'verify')
mkdirSync(DIR, { recursive: true })
const { ok, results } = require('./lib/checks.cjs').createChecks()
const eq = (id, got, want) => ok(id, require('node:util').isDeepStrictEqual(got, want), JSON.stringify({ got, want }))

const OUT = join(DIR, 'one-yours-door.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
export { createMcpServer } from './src/cli/mcp'
export { createControlServer } from './src/main/control-server'
export { createControlHandler } from './src/main/control-handler'
export { executorActions } from './src/renderer/canvas/palette-actions/executor'
export { seedAfter } from './src/renderer/panels/recover'
export { namedInRooms, yoursRefusal } from './src/renderer/canvas/yours-guard'
export { answerWireAsk } from './src/renderer/wires/wire-answer'
export { makeMove, newRoom } from './src/shared/rooms'
export { makePanel } from './src/renderer/panels/panels'
` },
  outfile: OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error', external: ['electron', 'node-pty', '@modelcontextprotocol/sdk'],
  loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl' }, jsx: 'automatic',
  alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
})

const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }
const SECRET = 'the words on my screen'

;(async () => {
  const touched = []
  let stored = [], broken = false, active = 'w'
  globalThis.window = { canvas: {
    workspace: { list: async () => ['other', 'w'].map((id) => ({ id, active: id === active })) },
    room: { list: async (w) => { if (broken) throw new Error('The disk is full'); return w === 'w' ? structuredClone(stored) : [] }, save: async () => ({ kind: 'refused', reason: 'not here' }) },
    scrollback: { tail: async ({ panelId }) => { touched.push(`tail ${panelId}`); return [`${panelId}: ${SECRET}`] } }
  } }
  const M = require(OUT)
  stored = [must(M.newRoom({ id: 'web', name: 'Web app', goal: 'Recipes', at: 1 }))]
  stored = must(M.makeMove(stored, { kind: 'bring', roomId: 'web', panelIds: ['mine'] }, { id: 'b', at: 2, by: 'you' }))

  const panels = ['mine', 'loose', 'late'].map((id) => M.makePanel(id, { x: 0, y: 0 }, 1, { cwd: '/w', args: [] }))
  const handle = (id) => ({ paste: (t) => touched.push(`paste ${id} ${t}`), write: (t) => touched.push(`write ${id} ${JSON.stringify(t)}`) })
  let line = null
  // Said to run an agent, because a plan may not type in a plain shell at all: without that, door.2 would pass on the older rule.
  const ctx = {
    panelsRef: { current: panels }, registry: { get: (id) => ({ spec: { agent: 'claude' }, handle: handle(id) }) }, templateRowsRef: { current: [] }, presetRows: [], worktreeRows: [],
    switchWorkspace: async (id) => { active = id; return true }, onSelectPanel: (id) => touched.push(`start ${id}`),
    restartWithSpec: (id) => touched.push(`restart ${id}`), palette: { openPalette: () => {} }, setInputMode: (m) => { line = m }, self: {}
  }
  const actions = M.executorActions(ctx)

  const dir = mkdtempSync(join(tmpdir(), 'tc-yours-')), path = join(dir, 'control.sock')
  const never = () => { throw new Error('not asked here') }
  const server = await M.createControlServer({ path, handle: M.createControlHandler({
    presets: () => [], defaultId: () => null, exists: () => true, spawn: never, list: () => [], focus: () => true, plan: (l, caller) => actions.runAgentPlan(l, caller),
    panelOfToken: (t) => (t === 'tok' ? 'loose' : undefined)
  }) })
  const connect = (p, l) => new Promise((resolve, reject) => { const s = net.createConnection(p); let b = ''; s.setEncoding('utf8'); s.on('data', (d) => { b += d }); s.on('end', () => resolve(b)); s.on('error', reject); s.write(l) })
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js')
  const mcp = M.createMcpServer({ env: { TC_CONTROL_SOCKET: path }, connect, version: 'test' })
  const [a, b] = InMemoryTransport.createLinkedPair(); await mcp.connect(b)
  const client = new Client({ name: 'verify-one-yours', version: '0' }); await client.connect(a)
  const ask = async (panel) => { const r = await client.callTool({ name: 'read_panel', arguments: { panel } }); return { refused: r.isError === true, text: r.content.map((c) => c.text).join('\n') } }

  const loose = await ask('loose'), mine = await ask('mine')
  ok('yours.door.1 over MCP an agent reads a terminal on the canvas and is refused the one kept in a room, in a plain sentence, and nothing of it was even fetched',
    !loose.refused && loose.text.includes(SECRET) && mine.refused && !mine.text.includes(SECRET) && /keeps for themselves/.test(mine.text) && touched.join() === 'tail loose', JSON.stringify({ loose, mine, touched }))

  touched.length = 0
  const plan = async (l, caller) => { const r = await actions.runAgentPlan(l, caller); return `${r.kind} ${/keeps for themselves/.test(r.reason)}` }
  const tried = []
  for (const l of ['read mine', 'type mine ls', 'submit mine', 'interrupt mine', 'restart mine']) tried.push(await plan(l), await plan(l, { panelId: 'loose' }))
  eq('yours.door.2 it is not typed in, sent, stopped or started again either, whether or not the line says who asked', [new Set(tried).size, tried[0], touched], [1, 'refused true', []])
  const sent = await connect(path, `${JSON.stringify({ verb: 'plan', line: 'type mine ls', token: 'tok' })}\n`)
  ok('yours.door.3 the same by the command line, from a panel that has its token', JSON.parse(sent).ok === false && /keeps for themselves/.test(sent) && touched.length === 0, sent)

  const before = await ask('late')
  stored = must(M.makeMove(stored, { kind: 'bring', roomId: 'web', panelIds: ['late'] }, { id: 'c', at: 3, by: 'you' }))
  const after = await ask('late')
  stored = must(M.makeMove(stored, { kind: 'take-out', roomId: 'web', panelIds: ['late'] }, { id: 'd', at: 4, by: 'you' }))
  const again = await ask('late')
  eq('yours.door.4 the rule holds from the moment it is brought in to the moment it is taken out', [before.refused, after.refused, again.refused], [false, true, false])

  broken = true
  const unknown = await ask('loose')
  broken = false
  const known = await ask('loose')
  ok('yours.door.5 rooms that cannot be read refuse and say that this is why, and once they read an agent reads the others again',
    unknown.refused && /rooms could not be read.*The disk is full/.test(unknown.text) && !known.refused && known.text.includes(SECRET), JSON.stringify({ unknown, known }))

  touched.length = 0
  actions.beginRunVerb('read'); line.submit('read mine')
  for (let i = 0; i < 50 && touched.length === 0; i += 1) await new Promise((r) => setTimeout(r, 10))
  eq('yours.door.6 your own palette still reads it', touched, ['tail mine'])

  // One plan may change the workspace and then name a panel of the one it left.
  touched.length = 0
  const hop = []
  for (const l of ['workspace other; read mine', 'workspace other; type mine ls', 'start mine']) { active = 'w'; hop.push(await plan(l, { panelId: 'loose' })) }
  active = 'w'
  eq('yours.door.7 nor after the same plan has switched to another workspace, and it is not woken', [hop, touched], [['refused true', 'refused true', 'refused true'], []])

  stored = must(M.makeMove(stored, { kind: 'bring', roomId: 'web', panelIds: ['n7'] }, { id: 'e', at: 5, by: 'you' }))
  // A wire is the other way in: out of a terminal its lines, into one its keys.
  const made = []
  const wireCtx = () => ({ panels, portsOf: () => null, titleOf: (id) => id, by: () => 'Claude', takes: () => true, remove: () => true, tryAdd: (from, to) => { made.push(`${from.panel}>${to.panel}`); return { ok: true, wire: { id: 'x1', from, to } } } })
  const wire = async (from, to) => (await M.answerWireAsk({ op: 'add', from: { panel: from, port: 'lines' }, to: { panel: to, port: 'in' }, caller: 'loose' }, wireCtx, M.yoursRefusal)).kind
  eq('yours.door.8 a wire an agent asks for is refused at either end, and made between two others', [await wire('mine', 'loose'), await wire('loose', 'mine'), await wire('loose', 'late'), made], ['refused', 'refused', 'ok', ['loose>late']])
  ok('yours.door.9 the canvas answers every such wire through that', /onAsk\(\(req\) => answerWireAsk\(req, [\s\S]{0,400}yoursRefusal\)\)/.test(readFileSync(join(ROOT, 'src/renderer/wires/useWires.ts'), 'utf8')))

  eq('yours.door.10 a new panel never gets the id of one a room still names, closed or not', [M.seedAfter(['n1', ...await M.namedInRooms(['other', 'w'])], 1), /allPanelIds = \[\.\.\.allPanelIds, \.\.\.await namedInRooms\(/.test(readFileSync(join(ROOT, 'src/renderer/main.tsx'), 'utf8'))], [8, true])
  await client.close(); await server.close?.(); rmSync(dir, { recursive: true, force: true })
  const bad = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - bad}/${results.length} passed`)
  process.exit(bad === 0 ? 0 : 1)
})().catch((e) => { console.log(`FAIL  yours.door.run ${e.stack}`); process.exit(1) })
