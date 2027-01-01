/* M1212, M1213. The slider on a proof: where it stops, what it shows there, what it says when the record has a hole,
   how it plays, and that a long history is still quick. Run with
   `npm run affected -- scripts/verify-one-replay-player.cjs`. The page to look at it is src/web/one-proof. */
'use strict'
const { buildSync } = require('esbuild')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path')
const ROOT = join(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(tmpdir(), `tc-one-replay-player-${process.pid}.cjs`)
buildSync({
  stdin: { resolveDir: ROOT, loader: 'tsx', contents: `
    export { historyOf } from './src/renderer/one/proof/history'
    export * from './src/renderer/one/proof/stops'
    export { walkOf, typedOf, withHoles, writingNow, goes, safe, opensAt } from './src/renderer/one/proof/steps'
    export { hopsOf, trustOf } from './src/renderer/one/proof/hops'
    export { FileSheet } from './src/renderer/one/proof/FileSheet'
    export { createElement } from 'react'
    export { renderToStaticMarkup } from 'react-dom/server'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['electron'], loader: { '.css': 'empty', '.svg': 'dataurl', '.woff2': 'empty', '.png': 'dataurl' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, logLevel: 'error'
})
globalThis.window = globalThis.window ?? { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), addEventListener() {}, removeEventListener() {}, canvas: {} }
const T = require(out)
const say = (x) => JSON.stringify(x)
const C = (n) => ({ base: 'a'.repeat(40), content: String(n).repeat(32) })
const who = (n) => ({ agent: `p:${n}`, panelId: String(n) })
const same = (p) => p
let ids = 0
const did = (at, name, input, content = 'ok', isError = false) => { const id = `u${(ids += 1)}`; return [{ id: `a${id}`, role: 'assistant', at: at - 1, blocks: [{ type: 'tool_use', id, name, input }] }, { id: `r${id}`, role: 'user', at, blocks: [{ type: 'tool_result', toolUseId: id, content, isError }] }] }
const edit = (at, path, a, b) => did(at, 'Edit', { file_path: path, old_string: a, new_string: b })

/* A builder, somebody who breaks it, the fix, and a file a command wrote. */
const S = 1000, T0 = 1_800_000_000_000, t = (n) => T0 + n * S
const files = { 'a.ts': ['one\ntwo\n', 'one\n2\n', 'one\n2\nthree\n'], 'gen.ts': [null, 'made\n', 'made\n'] }
const ran = { key: 'k', panelId: 'w', command: 'npm test', exitCode: 1, startedAt: t(21), at: t(22), tested: C(1), change: C(1) }
const events = [
  { kind: 'assigned', at: t(1), by: 'lead', ...who(1) }, { kind: 'built', at: t(12), change: C(1), ...who(1) },
  { kind: 'assigned', at: t(13), by: 'lead', ...who(2) }, { kind: 'found', at: t(24), change: C(1), findings: ['it breaks'], check: ran, ...who(2) },
  { kind: 'assigned', at: t(25), by: 'lead', ...who(1) }, { kind: 'fixed', at: t(36), change: C(2), ...who(1) },
  { kind: 'assigned', at: t(37), by: 'lead', ...who(2) }, { kind: 'held', at: t(40), change: C(2), checks: [{ ...ran, exitCode: 0 }], required: [], ...who(2) },
  { kind: 'assigned', at: t(41), by: 'lead', ...who(3) }, { kind: 'read', at: t(44), change: C(2), clean: true, said: 'fine', ...who(3) },
  { kind: 'accepted', at: t(50), by: 'you', change: C(2), merged: { into: 'main', sha: 'd'.repeat(40), at: t(50) } }
]
const turns = { 1: [...edit(t(4), 'a.ts', 'two', '2'), ...did(t(5), 'Bash', { command: 'npm run gen' }), ...edit(t(28), 'a.ts', '2\n', '2\nthree\n')], 2: did(t(20), 'Bash', { command: 'click' }), 3: [] }
const blobs = {}, id = (x) => { if (x === null) return null; blobs[`b:${x}`] = { text: x }; return `b:${x}` }
const git = { kind: 'read', base: 'a', tip: 'c1', squashed: false, folders: ['/'], files: Object.fromEntries(Object.entries(files).map(([p, v]) => [p, id(v[0])])),
  commits: [11, 35].map((n, i) => ({ sha: `c${i}`, at: t(n), files: Object.fromEntries(Object.entries(files).map(([p, v]) => [p, id(v[i + 1])])) })), blobs }
const plain = T.walkOf(events, (p) => turns[p] ?? null, t(60)), history = T.historyOf(git, T.typedOf(plain).typed, same)
const gos = T.goes(events, t(60)), steps = T.withHoles(plain, history.holes, gos), orders = T.ordersOf(steps, history)
const names = steps.map((s) => (s.kind === 'event' ? s.event.kind : s.kind)), at = (n) => names.indexOf(n)
const shown = (path, i) => { const s = i < 0 ? history.base(path, 0) : history.stood(path, orders[i]); return s === null ? null : s.text ?? s.not }

ok('one-replay.stops.1 it goes from the empty change to the accepted one, with a file nobody recorded in its own stop before the hand-over that has it',
  say(names) === say(['assigned', 'edit', 'run', 'hole', 'built', 'run', 'found', 'edit', 'fixed', 'held', 'read', 'accepted']), say(names))
ok('one-replay.stops.2 at the first stop every file is as the work found it, and at the last as git has it', say(Object.keys(files).map((f) => [shown(f, 0), shown(f, steps.length - 1)])) === say(Object.values(files).map((v) => [v[0], v[2]])), say(orders))
ok('one-replay.stops.3 a file is as it stood at each stop between, and a file a command wrote is not there before its hole', shown('a.ts', 1) === files['a.ts'][1] && shown('gen.ts', 2) === null && shown('gen.ts', 3) === 'made\n' && shown('a.ts', at('found')) === files['a.ts'][1] && shown('a.ts', 7) === files['a.ts'][2], say(orders))
ok('one-replay.stops.4 a hole names its files and stands in nobody\'s go', say(steps[3].paths) === '["gen.ts"]' && T.phaseOf(steps[3]) === null && steps[3].silent === undefined, say(steps[3]))
ok('one-replay.stops.5 each step says which part of the work it is', say(steps.map(T.phaseOf)) === say([null, 'build', 'build', null, 'build', 'break', 'break', 'fix', 'fix', 'break', 'read', null]), say(steps.map(T.phaseOf)))
ok('one-replay.stops.6 what was handed over is compared with the hand-over before it, and an edit with the step before', T.comparedWith(steps, at('fixed')) === at('found') && T.comparedWith(steps, 7) === 6 && say(T.filesAt(steps, at('built'), same)) === '["a.ts","gen.ts"]' && say(T.filesAt(steps, at('fixed'), same)) === '["a.ts"]', '')
ok('one-replay.break.1 the break and the fix that answered it point at each other, and a break nobody answered has no fix', say(T.breaksOf(steps)) === say([{ at: at('found'), fix: at('fixed') }]) && say(T.breaksOf(steps.slice(0, 8))) === say([{ at: at('found') }]), say(T.breaksOf(steps)))
ok('one-replay.open.1 it opens on the last thing that was made', T.opensAt(steps) === 7, String(T.opensAt(steps)))

/* An agent whose record has the name of the file and not what was typed in it (codex, M1250) */
const named = T.walkOf(events, (p) => (p === '1' ? did(t(4), 'edit', { changes: [{ path: 'a.ts', kind: 'update' }] }, '') : null), t(60)), nh = T.historyOf(git, T.typedOf(named).typed, same), no = T.ordersOf(T.withHoles(named, nh.holes), nh)
const typedStep = named.find((s) => s.kind === 'edit')
ok('one-replay.stops.7 an edit recorded without its lines is a step with nothing made up: the file is not known there, and is again at the hand-over', typedStep?.path === 'a.ts' && typedStep.lines.length === 0 && nh.stood('a.ts', no[1])?.not === 'lost' && nh.stood('a.ts', no.at(-1)).text === files['a.ts'][2], say([typedStep, no, nh.stood('a.ts', no[1])]))

ok('one-replay.hole.4 an edit recorded without its text is not said to be somebody else\'s doing: the hole says which files that is', say(nh.holes.map((h) => h.blind)) === say([['a.ts'], undefined]) && say(T.withHoles(named, nh.holes).find((s) => s.kind === 'hole').blind) === say(['a.ts']), say(nh.holes))
ok('one-replay.stops.8 trying to break it and not being able to is not called a break', T.partOf(steps[at('found')]) === 'Break' && T.partOf(steps[at('held')]) === 'Test' && T.partOf(steps[at('found') - 1]) === 'Test', '')
const asks = (at, id, path) => ({ id: `q${id}`, role: 'assistant', at, blocks: [{ type: 'tool_use', id, name: 'Write', input: { file_path: path, content: 'x' } }] }), gives = (at, id) => ({ id: `w${id}`, role: 'user', at, blocks: [{ type: 'tool_result', toolUseId: id, content: 'ok', isError: false }] })
const openGo = T.goes([events[0]], t(60)), writing = (turns, gos = openGo) => T.writingNow(gos, t(60), () => turns)
ok('one-replay.now.1 a file somebody is writing at this moment is known to be, and one whose writing was broken off or is done is not', say(writing([asks(t(3), 'x', 'a.ts')])) === '["a.ts"]' && writing([asks(t(3), 'x', 'a.ts'), gives(t(4), 'x')]).length === 0 && writing([asks(t(3), 'x', 'a.ts'), { id: 's', role: 'user', at: t(4), blocks: [{ type: 'text', text: 'stop' }] }, asks(t(4), 'y', 'b.ts'), gives(t(5), 'y')]).length === 0 && say(writing([asks(t(3), 'x', 'a.ts'), asks(t(3), 'y', 'b.ts'), gives(t(4), 'x')])) === '["b.ts"]' && writing([asks(t(3), 'x', 'a.ts')], T.goes(events, t(60))).length === 0, '')

/* Playing */
const pace = T.paceOf(steps), held = (i) => pace.find((p) => p.at === i)?.ms ?? 0
ok('one-replay.play.1 every hand-over and every hole is a stop, in order, and it ends at the end', steps.every((s, i) => (s.kind !== 'event' && s.kind !== 'hole') || held(i) > 0) && pace.every((p, i) => i === 0 || p.at > pace[i - 1].at) && pace.at(-1).at === steps.length - 1, say(pace))
ok('one-replay.play.2 the break is held longest, then the fix', pace.every((p) => p.at === at('found') || p.ms < held(at('found'))) && held(at('fixed')) > held(at('built')), say(pace))
const many = [...Array(3000)].flatMap((_, i) => edit(t(2) + i * 3, 'a.ts', i === 0 ? 'two' : `v${i - 1}`, `v${i}`))
const longPace = T.paceOf(T.walkOf(events, (p) => (p === '1' ? many : null), t(60)))
ok('one-replay.play.3 three thousand edits still play in about a minute, and the last of them is a stop', longPace.reduce((n, p) => n + p.ms, 0) < 80_000 && longPace.length < 40 && longPace.some((p) => p.at === 3000), say([longPace.length, longPace.reduce((n, p) => n + p.ms, 0)]))

/* One file */
const F = (text) => ({ text })
const row = (r) => `${r.is === 'add' ? '+' : r.is === 'del' ? '-' : r.is === 'mine' ? '|' : ' '}${r.n ?? ''}:${r.text}`
const sheet = T.sheetOf(F('one\n2\nthree\n'), F('one\n2\n'), F('one\ntwo\n'))
ok('one-replay.sheet.1 a file shows what this step added, what the change had already added, and what it left alone', say(sheet.rows.map(row)) === say([' 1:one', '|2:2', '+3:three']) && sheet.added === 1 && sheet.removed === 0 && say(sheet.all) === '{"added":2,"removed":1}' && sheet.first === 2, say(sheet))
const cut = T.sheetOf(F('a\nc\nX\n'), F('a\nb\nc\nd\n'), F('a\nb\nc\nd\n'))
ok('one-replay.sheet.2 what went out stands where it was, before what came in its place', say(cut.rows.map(row)) === say([' 1:a', '-:b', ' 2:c', '-:d', '+3:X']), say(cut.rows.map(row)))
ok('one-replay.sheet.3 a file that is not known is not drawn, and nothing is called new beside one that is not known', T.sheetOf({ not: 'lost' }, F('a\n'), F('a\n')) === null && T.sheetOf(F('a\nb\n'), { not: 'lost' }, F('a\n')).added === 0, '')
const rnd = (seed) => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
let bad = 0
for (let k = 0; k < 400; k++) {
  const r = rnd(k + 1), a = Array.from({ length: Math.floor(r() * 14) }, () => 'abc'[Math.floor(r() * 3)]), b = Array.from({ length: Math.floor(r() * 14) }, () => 'abc'[Math.floor(r() * 3)])
  const m = [...T.matchLines(a, b)], hit = m.filter((i) => i !== -1), L = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0))
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) L[i][j] = a[i - 1] === b[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1])
  if (hit.length !== L[a.length][b.length] || m.some((i, j) => i !== -1 && a[i] !== b[j]) || hit.some((i, j) => j > 0 && i <= hit[j - 1])) bad++
  const s = T.sheetOf(F(b.map((x) => `${x}\n`).join('')), F(a.map((x) => `${x}\n`).join('')), null).rows
  if (say(s.filter((x) => x.is !== 'del').map((x) => x.text)) !== say(b) || say(s.filter((x) => x.is === 'del' || x.is === 'same' || x.is === 'mine').map((x) => x.text)) !== say(a)) bad++
}
ok('one-replay.sheet.4 for four hundred pairs of files the difference is the shortest there is, and both files can be read back out of it', bad === 0, String(bad))

/* A secret that was in a file for one step */
const token = `ghp_${'aB3dE5'.repeat(6)}`, pem = ['-----BEGIN RSA PRIVATE KEY-----', ...Array.from({ length: 6 }, (_, i) => `MIIsecret${i}${'A'.repeat(50)}`), '-----END RSA PRIVATE KEY-----'].join('\n')
const held1 = T.sheetOf(F(`const k = "${token}"\n${pem}\nend\n`), F('end\n'), F('end\n')), after = T.sheetOf(F('end\n'), F(`const k = "${token}"\n${pem}\nend\n`), F('end\n'))
ok('one-replay.scrub.1 a secret that stood in a file for one step is shown neither while it is there nor on its way out', !/ghp_|MIIsecret/.test(say([held1, after])) && held1.added > 0 && after.removed > 0, say([held1, after]))
const one = { ...history, paths: ['k.ts'], stood: () => F(`const k = "${token}"\n`), base: () => null, doubt: () => false }
const html = T.renderToStaticMarkup(T.createElement(T.FileSheet, { path: 'k.ts', history: one, order: 0, before: -1, since: 'in this step', calm: true }))
ok('one-replay.scrub.2 nor by the page that draws the file', html.length > 100 && !/ghp_/.test(html), html)

ok('one-replay.scrub.3 a file whose name is a secret is not named, not even where nobody looks', !/ghp_/.test(T.renderToStaticMarkup(T.createElement(T.FileSheet, { path: `${token}.txt`, history: { ...one, stood: () => F('a\n') }, order: 0, before: -1, since: '', calm: true }))), '')
const body = pem.split('\n').slice(1), pgp = ['-----BEGIN PGP PRIVATE KEY BLOCK-----', 'Version: x', '', `lQOYsecret${'A'.repeat(50)}`, '=aB3d', '-----END PGP PRIVATE KEY BLOCK-----']
const forms = { commented: body.map((l) => `# ${l}`), slashes: body.map((l) => `  // ${l}`), joined: body.map((l) => `  "${l}\\n" +`), python: body.map((l) => `    '${l}\\n' \\`), pgp, 'pgp without its start': pgp.slice(3), 'pgp without its end': pgp.slice(0, 5) }
const leaks = Object.entries(forms).filter(([, l]) => /secret/.test(T.safe(['before', ...l, 'after'].join('\n'))))
ok('one-replay.scrub.4 a private key is hidden when its start is missing, commented out, joined from strings, or of the other kind', leaks.length === 0 && T.safe(['before', ...forms.commented, 'after'].join('\n')).startsWith('before\n') && T.safe('a plain file\nwith two lines') === 'a plain file\nwith two lines', say(leaks))
const swap = (a, b) => T.renderToStaticMarkup(T.createElement(T.FileSheet, { path: 'k.ts', history: { ...one, stood: (_, o) => F(o === 0 ? a : b) }, order: 0, before: -1, since: '', calm: true }))
ok('one-replay.scrub.5 one secret put in the place of another is not said to be no change', swap(`${token}\n`, `${token}x\n`).includes('hidden') && swap('a\n', 'a\n').includes('Not changed'), '')

/* Whose hole it is, and what is said of a file in doubt */
const late = [{ kind: 'assigned', at: t(1), by: 'lead', ...who(1) }, { kind: 'built', at: t(5), change: C(1), ...who(1) }, { kind: 'assigned', at: t(6), by: 'lead', ...who(2) }, { kind: 'found', at: t(10), change: C(1), findings: ['x'], ...who(2) }, { kind: 'assigned', at: t(11), by: 'lead', ...who(1) }, { kind: 'fixed', at: t(20), change: C(2), ...who(1) }]
const whose = T.withHoles(T.walkOf(late, () => null, t(30)), [{ at: t(20) - 1, order: 0, paths: ['a'] }], T.goes(late, t(30)), () => true).find((s) => s.kind === 'hole')
ok('one-replay.hole.1 a hole is in the go of whoever had the work then, and not of the last one who said something, and says when that conversation was not kept', whose.silent?.agent === 'p:1', say(whose))
const soon = [late[0], { ...late[1], at: t(5) - 500 }, { ...late[2], at: t(5) + 400 }]
ok('one-replay.hole.3 where the second cannot say who had it, nobody is named', T.withHoles(T.walkOf(soon, () => null, t(30)), [{ at: t(5) + 999, order: 0, paths: ['a'] }], T.goes(soon, t(30)), () => true).find((s) => s.kind === 'hole').silent === undefined, '')
ok('one-replay.hole.2 a file in doubt is shown with the reason', T.renderToStaticMarkup(T.createElement(T.FileSheet, { path: 'k.ts', history: { ...one, stood: () => F('a\n'), doubt: () => true }, order: 0, before: -1, since: '', calm: true })).includes('may have looked different'), '')

/* What it says at a glance */
const receipt = { change: C(2), checks: [{ command: 'npm test', outcome: 'passed', how: 'witnessed', at: 2, onThisChange: true }, { command: 'npm test', outcome: 'failed', how: 'witnessed', at: 1, onThisChange: true }, { command: 'old', outcome: 'passed', how: 'witnessed', at: 1, onThisChange: false }] }
const hops = T.hopsOf(events, C(2)), name = (a) => ({ 'p:1': 'Ada', 'p:2': 'Bram', 'p:3': 'Cleo' })[a]
const trust = (r, h, room = true) => T.trustOf(r, h, name, room).map((x) => `${x.mark}: ${x.said}`)
ok('one-replay.glance.1 why it can be trusted is said in three short lines, about this change only', say(trust(receipt, hops)) === say(['done: npm test passed', 'done: Bram could not break it', 'done: Cleo would accept it']), say(trust(receipt, hops)))
const early = T.hopsOf(events.slice(0, 4), C(1))
ok('one-replay.glance.2 what broke, and what has not happened, is said in the same place', say(trust({ checks: [] }, early)) === say(['idle: No check has run on this version', 'fail: Bram broke it', 'idle: Nobody has read this version cold']) && say(trust({ checks: [] }, T.hopsOf(events, C(9)))) === say(['idle: No check has run on this version', 'idle: Nobody has tried to break this version', 'idle: Nobody has read this version cold']), say(trust({ checks: [] }, T.hopsOf(events, C(9)))))
ok('one-replay.glance.3 work outside a room is not said to be missing what only a room does', trust(receipt, [], false).length === 1, '')

const again = (...more) => T.hopsOf([...events.slice(0, 4), ...more], C(1)), back = { kind: 'held', at: t(21), change: C(1), checks: [{ command: 'npm test', exitCode: 0, outputId: 'o', at: t(21), change: C(1) }], required: [], said: '', ...who(2) }
ok('one-replay.glance.4 of what was said about it the last word stands', trust(receipt, again(back))[1] === 'done: Bram could not break it' && trust(receipt, T.hopsOf([back, events.find((e) => e.kind === 'found')], C(1)))[1] === 'fail: Bram broke it', say(trust(receipt, again(back))))
const sent = T.hopsOf([...events.slice(0, -1), { kind: 'sent-back', at: t(48), by: 'you', words: 'shorter' }], C(2))
ok('one-replay.glance.7 sent back by you, it was still tried and read', say(trust(receipt, sent).slice(1)) === say(['done: Bram could not break it', 'done: Cleo would accept it']), say(trust(receipt, sent)))
const words = (r, h, reading) => T.trustOf(r, h, name, true, reading)[0].said
ok('one-replay.glance.5 checks that are being read, or run, or cannot be tied to what was merged are not said never to have run', words({ change: C(1), checks: [] }, [], true) === 'Its checks are being read' && words({ change: C(1), checks: [{ command: 'npm test', outcome: 'running', at: 1, onThisChange: true }] }, []) === 'npm test is running' && words({ checks: [{ command: 'x', outcome: 'passed', at: 1, onThisChange: false }] }, []) === 'Its checks cannot be tied to what was merged' && words({ checks: [] }, again(back)) === 'npm test passed', say([words({ checks: [] }, again(back))]))
ok('one-replay.glance.6 a secret in the command is not said', !/ghp_/.test(words({ change: C(1), checks: [{ command: `TOKEN=${token} npm test`, outcome: 'passed', at: 1, onThisChange: true }] }, [])), '')

/* A long one */
const big = Array.from({ length: 1500 }, (_, i) => `line ${i}`).join('\n') + '\n', N = 5000
const typed = [...Array(N)].flatMap((_, i) => edit(t(2) + i, 'big.ts', i === 0 ? 'line 700\n' : `line 700 v${i - 1}\n`, `line 700 v${i}\n`))
const end = big.replace('line 700\n', `line 700 v${N - 1}\n`)
const lg = { ...git, files: { 'big.ts': 'x0' }, commits: [{ sha: 'c', at: t(11), files: { 'big.ts': 'x1' } }], blobs: { x0: { text: big }, x1: { text: end } } }
const best = (n, f) => Math.min(...Array.from({ length: n }, () => { const s = process.hrtime.bigint(); f(); return Number(process.hrtime.bigint() - s) / 1e6 }))
let L
const opens = best(2, () => { const s = T.walkOf(events, (p) => (p === '1' ? typed : null), t(60)), h = T.historyOf(lg, T.typedOf(s).typed, same), all = T.withHoles(s, h.holes); L = { h, all, o: T.ordersOf(all, h) } })
const drags = [100, 4900, 2500, 1, 3777].map((i) => best(3, () => T.sheetOf(L.h.stood('big.ts', L.o[i]), L.h.stood('big.ts', L.o[i - 1]), L.h.base('big.ts', L.o[i]))))
ok('one-replay.long.1 five thousand edits are worked out in under a second, and any stop of them in a frame', L.all.length > N && opens < 1000 && Math.max(...drags) < 50, say({ opens, drags }))
ok('one-replay.long.2 and each stop still shows its own', L.h.stood('big.ts', L.o[2501]).text.includes('line 700 v2500\n') && L.h.holes.length === 0, '')

fs.rmSync(out, { force: true })
const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
