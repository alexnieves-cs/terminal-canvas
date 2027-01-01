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

let ids = 0
const did = (at, name, input, content = 'ok', isError = false) => { const id = `u${(ids += 1)}`; return [{ id: `a${id}`, role: 'assistant', at: at - 4, blocks: [{ type: 'tool_use', id, name, input }] }, { id: `r${id}`, role: 'user', at, blocks: [{ type: 'tool_result', toolUseId: id, content, isError }] }] }
const sh = (at, command, content) => did(at, 'Bash', { command }, content)

/* A row exactly as main writes it (`actRow`, src/main/browser-doors.ts), read back the way the record reads it. */
const row = (at, what, { url = 'http://localhost:5173/', refused, picture, itemId = 't', panelId = '2', key = 'browser:web', event = 'tool' } = {}) =>
  T.parseEventRow(JSON.parse(say({ kind: 'event', runId: `browser:${panelId}`, at, event, source: 'agent', title: what, detail: refused === undefined ? url : `${url}\n${refused}`.trim(), panelId, key, ...(itemId === null ? {} : { itemId }), ...(picture === undefined ? {} : { paths: [picture] }) })))
const read = (rows, reachedStart = true) => ({ entries: [...rows].reverse().map((r) => ({ kind: 'event', row: r })), reachedStart })
const got = T.browsedOf(read([row(1, 'Opened a', { picture: '/p/001.jpg' }), row(2, 'Tried to open', { url: '', refused: 'that is not an address' }), row(3, 'Tried to click', { refused: 'the person said no\nask again later' }), row(4, 'Clicked "x"', { url: 'about:blank' })]), '2', 't')
ok('one-browse.row.1 a row main wrote is told oldest first, with its page, its picture and why it was refused', say(got) === say([
  { at: 1, what: 'Opened a', url: 'http://localhost:5173/', picture: '/p/001.jpg' }, { at: 2, what: 'Tried to open', refused: 'that is not an address' },
  { at: 3, what: 'Tried to click', url: 'http://localhost:5173/', refused: 'the person said no\nask again later' }, { at: 4, what: 'Clicked "x"' }]), say(got))
const hid = T.browsedOf(read([row(1, 'Clicked "Save"', { url: 'http://localhost/?key=[redacted github token]' }), row(2, 'Tried to click', { url: 'http://localhost/?t=[redacted jwt]', refused: 'no' })]), '2', 't')
ok('one-browse.row.4 an address with a secret taken out of it is still the address, and the press still worked', hid[0].refused === undefined && hid[0].url.endsWith('token]') && hid[1].refused === 'no' && hid[1].url.endsWith('jwt]'), say(hid))
const others = [row(1, 'a', { itemId: 'u' }), row(2, 'b', { panelId: '3' }), row(3, 'c', { key: 'ask:1' }), row(4, 'd', { event: 'check' }), row(5, 'e', { itemId: null })]
ok('one-browse.row.2 what it did for another piece, what another agent did and what was no browser is left out', say(T.browsedOf({ ...read(others), entries: [...read(others).entries, { kind: 'gap', row: { at: 1 } }] }, '2', 't').map((b) => b.what)) === '["e"]', '')
ok('one-browse.row.3 it says that older steps are missing only when they could have been of this work', T.cutShort(read([row(9, 'a')], false), 5) && !T.cutShort(read([row(4, 'a')], false), 5) && !T.cutShort(read([row(9, 'a')]), 5) && !T.cutShort(read([], false), 5), '')
const trimmed = (at) => ({ entries: [...read([row(9, 'a')]).entries, { kind: 'gap', row: { kind: 'gap', at, dropped: 1000 } }], reachedStart: true })
ok('one-browse.row.5 a record that was cut while the work went on may have lost steps, and one cut before it has not', T.cutShort(trimmed(7), 5) && !T.cutShort(trimmed(4), 5) && T.browses(sh(1, 'tc browser read', '')) && !T.browses(sh(1, 'ls', '')), '')
const words = got.map(T.browsedWords)
ok('one-browse.words.1 what was refused is never told as done', words[0] === 'opened a' && words[1] === 'tried to open a page, and was refused or stopped' && T.browsedWords({ what: 'Tried to wait', refused: 'x' }) === 'waited on the page, and that did not end as it asked', say(words))

const E = [{ kind: 'assigned', at: 10, by: 'lead', agent: 'p:2', panelId: '2' }, { kind: 'found', at: 100, change: { base: 'a'.repeat(40), content: '1'.repeat(32) }, findings: ['x'], agent: 'p:2', panelId: '2' }]
/* One of these is a second, so an ask takes four. */
const S = (of) => of.map((x) => ({ ...x, at: x.at * 1000 }))
const walk = (turns, rows) => T.walkOf(S(E), () => S(turns), 200_000, () => T.browsedOf(read(S(rows)), '2', 't'))
const line = (steps) => steps.map((s) => (s.kind === 'browse' ? `${s.did.what}: ${s.said ?? '-'}` : s.kind === 'run' ? `$ ${s.command}` : s.kind === 'event' ? s.event.kind : s.kind))
const one = walk([...sh(20, 'tc browser open localhost:5173', 'Opened a'), ...sh(30, 'tc browser read', 'a page'), ...did(40, 'mcp__terminal-canvas__browser', { do: 'click', ref: 'e1' }, say({ ok: true, text: 'Clicked "x"\nIt saved a.csv.' })), ...sh(50, 'npm test', 'fine')], [row(18, 'Opened a'), row(38, 'Clicked "x"')])
ok('one-browse.step.1 a step seen by the app and told in the conversation is one step, with what the page said back, asked either way', say(line(one)) === say(['assigned', 'Opened a: Opened a', 'Read the page: a page', 'Clicked "x": Clicked "x"\nIt saved a.csv.', '$ npm test', 'found']), say(line(one)))
ok('one-browse.step.2 a command that does more than ask the browser stays a command, and the browser\'s own step stays too', say(line(walk(sh(20, 'tc browser open a && npm run seed', 'x'), [row(18, 'Opened a')]))) === say(['assigned', 'Opened a: -', '$ tc browser open a && npm run seed', 'found']) && T.askedOf('Bash', {}, 'echo tc browser read') === null && T.askedOf('Bash', {}, 'tc browser open $(cat key)') === null, '')
ok('one-browse.step.3 with no row it is the command that was run, and a read that failed is not told as a read', say(line(walk([...sh(20, 'tc browser open a', 'x'), ...did(30, 'mcp__terminal-canvas__browser', { do: 'read' }, 'no', true)], []))) === say(['assigned', '$ tc browser open a', 'found']), '')
ok('one-browse.step.4 a conversation that was not kept does not lose what the app saw', say(line(T.walkOf(E, () => null, 200, () => T.browsedOf(read([row(18, 'Opened a')]), '2', 't')))) === say(['assigned', 'Opened a: -', 'found']), '')
ok('one-browse.step.5 what it did before it was given this work, or after, is not here', say(line(walk([], [row(5, 'early'), row(150, 'late'), row(60, 'in time')]))) === say(['assigned', 'in time: -', 'found']), '')
const two = walk([...sh(20, 'tc browser click e1', 'Clicked "x"\n1'), ...sh(30, 'tc browser click e1', 'Clicked "x"\n2')], [row(18, 'Clicked "x"'), row(28, 'Clicked "x"')])
ok('one-browse.step.6 the same press twice is two steps, each with its own answer', say(line(two)) === say(['assigned', 'Clicked "x": Clicked "x"\n1', 'Clicked "x": Clicked "x"\n2', 'found']), say(line(two)))
const both = walk([{ id: 'a', role: 'assistant', at: 15, blocks: [['x', 'tc browser click e1'], ['y', 'tc browser read'], ['z', 'tc browser click e2']].map(([id, command]) => ({ type: 'tool_use', id, name: 'Bash', input: { command } })) },
  { id: 'r', role: 'user', at: 30, blocks: [['x', 'Clicked "a"\nA'], ['y', 'page'], ['z', 'Saved it\nB']].map(([toolUseId, content]) => ({ type: 'tool_result', toolUseId, content, isError: false })) }], [row(18, 'Clicked "a"'), row(24, 'Saved it')])
ok('one-browse.step.7 several asks answered at once keep their own answers', say(line(both)) === say(['assigned', 'Clicked "a": Clicked "a"\nA', 'Saved it: Saved it\nB', 'Read the page: page', 'found']), say(line(both)))
const waits = walk([...sh(20, 'tc browser click e1', 'tc: the person has been asked and has not answered yet'), ...did(30, 'Bash', { command: 'tc browser click e1' }, 'Exit code 1\ntc: the person said no\nA note', true)], [row(18, 'Clicked "a"'), row(28, 'Tried to click', { refused: 'the person said no' })])
ok('one-browse.step.8 an answer that is not about a row is not put under it, and a refusal keeps what came with it', say(line(waits)) === say(['assigned', 'Clicked "a": -', '$ tc browser click e1', 'Tried to click: the person said no\nA note', 'found']), say(line(waits)))
const late = walk([{ id: 'c', role: 'assistant', at: 19.998, blocks: [{ type: 'tool_use', id: 'c', name: 'shell', input: { command: "bash -lc 'tc browser click e1'" } }] }, { id: 'd', role: 'user', at: 20, blocks: [{ type: 'tool_result', toolUseId: 'c', content: 'Clicked "a"', isError: false }] }], [row(12, 'Clicked "a"'), row(18, 'Clicked "a"')])
ok('one-browse.step.9 a conversation that writes the asking down with its answer is one step too, and it is the last one', say(line(late)) === say(['assigned', 'Clicked "a": -', 'Clicked "a": Clicked "a"', 'found']), say(line(late)))
const old = walk([...sh(20, 'tc browser click e1', 'no such thing'), ...sh(50, 'tc browser open x', 'tc: no')], [row(18, 'Tried to click', { refused: 'no' })]), olds = walk(sh(50, 'tc browser click e1', 'Clicked "a"'), [row(18, 'Clicked "a"')])
ok('one-browse.step.10 an answer whose own row is missing is not put under an older one with the same words', say(line(old)) === say(['assigned', 'Tried to click: -', '$ tc browser click e1', '$ tc browser open x', 'found']) && say(line(olds)) === say(['assigned', 'Clicked "a": -', '$ tc browser click e1', 'found']), say([line(old), line(olds)]))
const forms = ['tc browser open "http://a/?x=1&y=2"', "tc browser type e1 'a; b > c'", 'tc browser read\n', 'tc browser read 2>&1', "/bin/zsh -lc 'tc browser read'", '/bin/zsh -lc "tc browser open \\"http://a/?x&y\\""', 'bash -lc \'tc browser type e1 \'\\\'\'a; b\'\\\'\'\'', String.raw`tc browser open http://a/?x\&y`, '/Applications/T/bin/tc browser click e1 --ok']
const more = ['tc browser read; ls', 'tc browser read | head', 'tc browser open "$(cat key)"', 'tc browser read\nls', "bash -lc 'tc browser read && ls'", 'echo "tc browser read"', 'tc browser read > f', 'tc browser read & ls']
ok('one-browse.ask.1 every way of asking is known, and nothing that does more', forms.every((c) => T.askedOf('Bash', {}, c) !== null) && more.every((c) => T.askedOf('Bash', {}, c) === null) && T.askedOf('terminal-canvas.browser', { do: 'read' }, null) === 'read' && T.askedOf('mcp__other__browser', { do: 'read' }, null) === null, say([forms.filter((c) => T.askedOf('Bash', {}, c) === null), more.filter((c) => T.askedOf('Bash', {}, c) !== null)]))
const slow = Date.now(); T.askedOf('Bash', {}, `tc browser type e1 ${'a '.repeat(50000)};`); T.askedOf('Bash', {}, `bash -c "${'\\a'.repeat(50000)}`)
ok('one-browse.ask.2 a very long line is read in no time', Date.now() - slow < 500, `${Date.now() - slow} ms`)
const long = walk([], Array.from({ length: 90 }, (_, i) => row(11 + i * 0.5, 'Clicked "x"', { picture: '/p.jpg' })).concat(row(80, 'Tried to click', { refused: 'no' })))
const pace = T.paceOf(long)
ok('one-browse.play.1 a long time in the browser goes by in strides, and a refusal is always stood on', pace.length < 24 && pace.some((p) => long[p.at].did?.refused === 'no') && T.partOf(long[1]) === 'Test', String(pace.length))

const failed = results.filter((r) => !r.pass).length
console.log(`${results.length - failed}/${results.length} checks passed`)
process.exit(failed === 0 ? 0 : 1)
