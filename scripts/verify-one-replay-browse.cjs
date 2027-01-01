/* Run with: node scripts/verify-one-replay-browse.cjs
   M1215. What an agent did in its browser, as steps of the slider: only what main
   recorded, once each, in its own piece of work, and a refusal never told as done. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-replay-browse.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export { parseEventRow } from './src/shared/run-ledger'
    export * from './src/renderer/one/proof/browse'
    export * from './src/renderer/one/proof/stops'
    export * from './src/renderer/one/proof/steps'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', loader: { '.css': 'empty', '.svg': 'empty', '.woff2': 'empty' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const T = require(out)
const say = (x) => JSON.stringify(x)

/* A row exactly as main writes it (`actRow`, src/main/browser-doors.ts), read back the way the record reads it. */
const row = (at, what, { url = 'http://localhost:5173/', refused, picture, itemId = 't', panelId = '2', key = 'browser:web', event = 'tool' } = {}) =>
  T.parseEventRow(JSON.parse(say({ kind: 'event', runId: `browser:${panelId}`, at, event, source: 'agent', title: what, detail: refused === undefined ? url : `${url}\n${refused}`.trim(), panelId, key, ...(itemId === null ? {} : { itemId }), ...(picture === undefined ? {} : { paths: [picture] }) })))
const read = (rows, reachedStart = true) => ({ entries: [...rows].reverse().map((r) => ({ kind: 'event', row: r })), reachedStart })
const got = T.browsedOf(read([row(1, 'Opened a', { picture: '/p/001.jpg' }), row(2, 'Tried to open', { url: '', refused: 'that is not an address' }), row(3, 'Tried to click', { refused: 'the person said no\nask again later' }), row(4, 'Clicked "x"', { url: 'about:blank' })]), '2', 't')
ok('one-browse.row.1 a row main wrote is told oldest first, with its page, its picture and why it was refused', say(got) === say([
  { at: 1, what: 'Opened a', url: 'http://localhost:5173/', picture: '/p/001.jpg' }, { at: 2, what: 'Tried to open', refused: 'that is not an address' },
  { at: 3, what: 'Tried to click', url: 'http://localhost:5173/', refused: 'the person said no\nask again later' }, { at: 4, what: 'Clicked "x"' }]), say(got))
const others = [row(1, 'a', { itemId: 'u' }), row(2, 'b', { panelId: '3' }), row(3, 'c', { key: 'ask:1' }), row(4, 'd', { event: 'check' }), row(5, 'e', { itemId: null })]
ok('one-browse.row.2 what it did for another piece, what another agent did and what was no browser is left out', say(T.browsedOf({ ...read(others), entries: [...read(others).entries, { kind: 'gap', row: { at: 1 } }] }, '2', 't').map((b) => b.what)) === '["e"]', '')
ok('one-browse.row.3 it says that older steps are missing only when they could have been of this work', T.cutShort(read([row(9, 'a')], false), 5) && !T.cutShort(read([row(4, 'a')], false), 5) && !T.cutShort(read([row(9, 'a')]), 5) && !T.cutShort(read([], false), 5), '')
const words = got.map(T.browsedWords)
ok('one-browse.words.1 what was refused is never told as done', words[0] === 'opened a' && words[1] === 'tried to open a page, and could not', say(words))

const E = [{ kind: 'assigned', at: 10, by: 'lead', agent: 'p:2', panelId: '2' }, { kind: 'found', at: 100, change: { base: 'a'.repeat(40), content: '1'.repeat(32) }, findings: ['x'], agent: 'p:2', panelId: '2' }]
let ids = 0
const did = (at, name, input, content = 'ok', isError = false) => { const id = `u${(ids += 1)}`; return [{ id: `a${id}`, role: 'assistant', at: at - 4, blocks: [{ type: 'tool_use', id, name, input }] }, { id: `r${id}`, role: 'user', at, blocks: [{ type: 'tool_result', toolUseId: id, content, isError }] }] }
const sh = (at, command, content) => did(at, 'Bash', { command }, content)
const walk = (turns, rows) => T.walkOf(E, () => turns, 200, () => T.browsedOf(read(rows), '2', 't'))
const line = (steps) => steps.map((s) => (s.kind === 'browse' ? `${s.did.what}: ${s.said ?? '-'}` : s.kind === 'run' ? `$ ${s.command}` : s.kind === 'event' ? s.event.kind : s.kind))
const one = walk([...sh(20, 'tc browser open localhost:5173', 'Opened it'), ...sh(30, 'tc browser read', 'a page'), ...did(40, 'mcp__terminal-canvas__browser', { do: 'click', ref: 'e1' }, 'Clicked it'), ...sh(50, 'npm test', 'fine')], [row(18, 'Opened a'), row(38, 'Clicked "x"')])
ok('one-browse.step.1 a step seen by the app and told in the conversation is one step, with what the page said back, asked either way', say(line(one)) === say(['assigned', 'Opened a: Opened it', 'Read the page: a page', 'Clicked "x": Clicked it', '$ npm test', 'found']), say(line(one)))
ok('one-browse.step.2 a command that does more than ask the browser stays a command, and the browser\'s own step stays too', say(line(walk(sh(20, 'tc browser open a && npm run seed', 'x'), [row(18, 'Opened a')]))) === say(['assigned', 'Opened a: -', '$ tc browser open a && npm run seed', 'found']) && T.askedOf('Bash', {}, 'echo tc browser read') === null && T.askedOf('Bash', {}, 'tc browser open $(cat key)') === null, '')
ok('one-browse.step.3 with no row it is the command that was run, and a read that failed is not told as a read', say(line(walk([...sh(20, 'tc browser open a', 'x'), ...did(30, 'mcp__terminal-canvas__browser', { do: 'read' }, 'no', true)], []))) === say(['assigned', '$ tc browser open a', 'found']), '')
ok('one-browse.step.4 a conversation that was not kept does not lose what the app saw', say(line(T.walkOf(E, () => null, 200, () => T.browsedOf(read([row(18, 'Opened a')]), '2', 't')))) === say(['assigned', 'Opened a: -', 'found']), '')
ok('one-browse.step.5 what it did before it was given this work, or after, is not here', say(line(walk([], [row(5, 'early'), row(150, 'late'), row(60, 'in time')]))) === say(['assigned', 'in time: -', 'found']), '')
const two = walk([...sh(20, 'tc browser click e1', 'first'), ...sh(30, 'tc browser click e1', 'second')], [row(18, 'Clicked "x"'), row(28, 'Clicked "x"')])
ok('one-browse.step.6 the same press twice is two steps, each with its own answer', say(line(two)) === say(['assigned', 'Clicked "x": first', 'Clicked "x": second', 'found']), say(line(two)))
const long = walk([], Array.from({ length: 90 }, (_, i) => row(11 + i * 0.5, 'Clicked "x"', { picture: '/p.jpg' })).concat(row(80, 'Tried to click', { refused: 'no' })))
const pace = T.paceOf(long)
ok('one-browse.play.1 a long time in the browser goes by in strides, and a refusal is always stood on', pace.length < 24 && pace.some((p) => long[p.at].did?.refused === 'no') && T.partOf(long[1]) === 'Test', String(pace.length))

const failed = results.filter((r) => !r.pass).length
console.log(`${results.length - failed}/${results.length} checks passed`)
process.exit(failed === 0 ? 0 : 1)
