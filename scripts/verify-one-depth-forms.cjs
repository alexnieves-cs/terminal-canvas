/* Run with: node scripts/verify-one-depth-forms.cjs
   M1221. The short forms, which are made by rule. What each one says must be in the content, in its own
   words or as a count of it, and what it leaves out must add up. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-depth-forms.cjs')
buildSync({ stdin: { resolveDir: ROOT, loader: 'ts', contents: ['src/renderer/one/depth/forms.ts', 'src/renderer/one/depth/change.ts', 'src/renderer/one/screen/moments.ts'].map((f) => `export * from './${f.replace('.ts', '')}'`).join('\n') }, outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
const F = require(out)
const say = (x) => JSON.stringify(x)
const same = (a, b) => say(a) === say(b)
const table = (id, what, pairs, f) => { const bad = pairs.map(([x, want]) => [f(x), want]).filter(([got, want]) => !same(got, want)); ok(`${id} ${what}`, bad.length === 0, bad.length === 0 ? `${pairs.length} of them` : say(bad)) }

// ── Words ──
table('forms.words.1', 'the line is the first thing it says, in whole sentences and without marks', [
  ['Members can export. Names stay whole.', 'Members can export. Names stay whole.'],
  ['Members can export their recipes now. Names stay whole.', 'Members can export their recipes now.'],
  ['Done. The export works in Safari too, and I wrote a test for it.', 'Done. The export works in Safari too, and I wrote a test for it.'],
  ['# What I did\n\nThe **button** waits for `toCsv`, see [the test](x.ts).', 'The button waits for toCsv, see the test.'],
  ['## Result\nThe button waits for the first click to finish.', 'The button waits for the first click to finish.'],
  ['Three things were wrong with it:\n\n- the lock was never let go\n- the retry\n- the log', 'Three things were wrong with it: the lock was never let go, and 2 more'],
  ['- the lock was never let go\n- the retry', 'the lock was never let go. And 1 more.'],
  ['It broke in add_two_numbers and 2 * 3 * 4 stayed the same as before.', 'It broke in add_two_numbers and 2 * 3 * 4 stayed the same as before.'],
  ['Use v1.2.3 of it, e.g. from npm. Then run it.', 'Use v1.2.3 of it, e.g. from npm. Then run it.'.slice(0, 32)],
  ['Look at `src/**/*.ts` and `test/**/*.ts`, or `handlers[name](event)`.', 'Look at src/**/*.ts and test/**/*.ts, or handlers[name](event).'],
  ['See [docs](https://x.com/a_(b)) for it.', 'See docs for it.'], ['It fails in some browsers, e.g. Chrome and Safari. The rest work.', 'It fails in some browsers, e.g. Chrome and Safari.'],
  ['- Fixed the login\n  on everything except Safari\n- Tests pass', 'Fixed the login on everything except Safari. And 1 more.'], ['- Works on:\n  - Mac only\n  - new ones\n- b', 'Works on: Mac only, new ones. And 1 more.'], ['- [ ] The login\n- [x] b', 'To do: The login. And 1 more.'], ['---', '---'],
  ['| Test | Result |\n|---|---|\n| a | b |', 'A table of 1 row'], ['| T | R |\n|---|---|\n| a | b |\nBut the login still fails.', 'But the login still fails.'], ['Here is how it went\n| T | R |\n|---|---|\n| a | b |', 'Here is how it went'],
  ['1. Fixed it\n\n   But only on Mac\n2. b', 'Fixed it But only on Mac. And 1 more.'], ['<!-- x -->\nIt holds up well.', 'It holds up well.'], ['<!-- x -->\n\n| a | b |\n|---|---|\n| a | b |\n\nAll of them hold up well.', 'All of them hold up well.'], ['', ''], ['```\na\nb', '2 lines of code'],
  ['```\na\nb\n```', '2 lines of code'], ['# Only a heading', 'Only a heading'],
  ['## Not done\nThe login.', 'Not done: The login.'], ['# The export\n\n## Still broken:\n\nTwo clicks write two files.', 'Still broken: Two clicks write two files.'], ['## Summary\n\nIt works.', 'It works.'], ['## Not done\n- Safari\n- Edge', 'Not done: Safari. And 1 more.'], ['# Did it work?\n\nNo, not in Safari at all.', 'Did it work? No, not in Safari at all.'], ['## Not done\n\n### Summary\n\nThe login.', 'Not done: The login.'], ['## Failed tests\n\n| a | b |\n|---|---|\n| a | b |\n\n## Summary\n\nEverything passes now.', 'Everything passes now.'], ['## Still broken\n\n```\nx\n```\n\n## Result\n\nFixed in the last commit, all of it.', 'Fixed in the last commit, all of it.']
], (t) => F.wordForms(t).line)
const LONG = Array.from({ length: 9 }, (_, i) => `Paragraph ${i} says one thing about the work and then another thing about it, in about twenty words or so.`).join('\n\n') + '\n\n```\nx\ny\nz\n```'
const w = F.wordForms(LONG), count = (list) => list.join(' ').split(/\s+/).filter(Boolean).length
table('forms.words.6', 'a short opener is told with what follows it, a quotation is not its own words, and code is not read out', [
  ['Fixed.\n\nBut it still fails.', 'Fixed. But it still fails.'], ['Done!\n\n---\n\n## Not done\n\nThe login.', 'Done! Not done: The login.'], ['Done!\n\n## Not done', 'Done! Not done'], ['Done!\n\n## Not done\n- Safari\n- Edge', 'Done! Not done: Safari. And 1 more.'], ['Done!\n\n## Not done\nThe login.', 'Done! Not done: The login.'], ['Done!\n\nNot done\n---\nThe login.', 'Done! Not done: The login.'],
  ['> You said the export\nworks on every machine.\n\nIt does not.', 'It does not.'], ['Done.\n\n```\nx\n```', 'Done.'],
  ['> You said it works.\n\nIt does not.', 'It does not.'], ['> [!WARNING]\n> It deletes the folder.\n\nRun it once.', 'Warning: It deletes the folder.'],
  ['The fix is one line of code:\n```ts\nconst a = 1\n```', 'The fix is one line of code:'], ['- The fix is this\n  ```ts\n  const a = 1\n  ```\n- b', 'The fix is this. And 1 more.']], (t) => F.wordForms(t).line)
ok('forms.words.2 the short form is its first paragraphs as they are, and the rest is counted', w.short >= 2 && w.short < 6 && w.more === `${count(w.blocks.slice(w.short, 9))} more words and 3 lines of code`, say([w.short, w.more]))
ok('forms.words.3 one sentence has nothing to fold, and a heading is never left with nothing under it', F.wordForms('Members can export.').whole && F.wordForms('Members **can** export.').whole && (() => { const x = F.wordForms(`${LONG.split('\n\n').slice(0, 2).join('\n\n')}\n\n## Next\n\n${LONG}`); return !x.blocks[x.short - 1].startsWith('#') })())
table('forms.words.4', 'a fence keeps its blank lines and a list its items', [['a\n\n```\nx\n\ny\n```\nb', ['a', '```\nx\n\ny\n```', 'b']], ['1. a\n\n2. b\n\n   more\n\nc', ['1. a\n\n2. b\n\n   more', 'c']], ['````md\n```js\nx\n```\n\ny\n````\n\nb', ['````md\n```js\nx\n```\n\ny\n````', 'b']], ['~~~\n```\n\nx\n~~~\nb', ['~~~\n```\n\nx\n~~~', 'b']], ['', []]], F.blocksOf)
ok('forms.words.5 nothing is lost between the blocks', [LONG, 'a\r\nb\r\n\r\nc', '```\nnever closed\n\nx'].every((t) => F.blocksOf(t).join('\n').replace(/\s/g, '') === t.replace(/\s/g, '')))

// ── What ran ──
const many = Array.from({ length: 30 }, (_, i) => `line ${i}`)
const run = (lines, state = 'done') => F.runForms(Array.isArray(lines) ? lines.join('\n') : lines, state)
table('forms.run.1', 'the line is the tool\'s own last word, where it has one', [
  [[...many, 'Tests:       1 failed, 12 passed, 13 total', 'Time: 3s'], 'Tests:       1 failed, 12 passed, 13 total'],
  [[...many, ' Test Files  1 failed | 40 passed (41)', '      Tests  2 failed | 122 passed (124)'], 'Tests  2 failed | 122 passed (124)'],
  [[...many, '==== 3 failed, 10 passed in 0.12s ===='], '3 failed, 10 passed in 0.12s'], [[...many, '23/23 passed'], '23/23 passed'],
  [[...many, 'test result: ok. 5 passed; 0 failed; 0 ignored'], 'test result: ok. 5 passed; 0 failed; 0 ignored'],
  [[...many, '# pass 12', '# fail 1'], '# fail 1'], [[...many, 'Found 3 errors in 2 files.'], 'Found 3 errors in 2 files.'], [many, 'Printed 30 lines'], [['wrote 41 recipes'], 'wrote 41 recipes'],
  [['\x1b[32m  12 passed\x1b[39m (3s)', '', ''], '12 passed (3s)'], [['10%\r50%\r100%'], '100%'], ['', 'It printed nothing']
], (l) => run(l).line)
ok('forms.run.2 without a result, one that failed shows its first trouble, and never says it passed', run([...many, 'error: Cannot find module x', ...many], 'error').line === 'error: Cannot find module x' && run(['12 passed', 'coverage is under 80%'], 'error').line === 'coverage is under 80%' && run(['boom', 'bang'], 'error').line === 'bang' && run('', 'running').line === 'Nothing printed yet' && run('', 'no result').line === 'Nothing came back')
table('forms.run.6', 'of a command that failed, never what passed', [
  [['running 4 tests', 'test result: FAILED. 4 passed; 1 failed; 0 ignored', 'Doc-tests', 'test result: ok. 0 passed; 0 failed; 0 ignored'], 'test result: FAILED. 4 passed; 1 failed; 0 ignored'],
  [['  3 passed'], 'Printed 1 line'], [['coverage is under 80%', 'All 12 tests passed (3.2s)'], 'coverage is under 80%'], [['coverage is under 80%', 'All checks passed, coverage 90%'], 'coverage is under 80%'], ...['All 12 tests passed, 0 failed', 'All tests passed (0 failures)', 'All tests passed with no errors', 'All checks passed, 0 errors, 2 warnings'].map((l) => [['coverage is under 80%', l], 'coverage is under 80%']), [['x', 'All tests passed, but error: coverage is 60%', 'y'], 'All tests passed, but error: coverage is 60%'], [['coverage is under 80%', 'All tests passed!'], 'coverage is under 80%'], [['Tests  5 passed (5)', 'bye', ''], 'bye'],
  [['test result: ok. 20 passed; 0 failed', 'error: this loop never ends'], 'error: this loop never ends'],
  [['Tests  2 failed | 3 passed (5)', '✖ 1 problem (0 errors, 1 warning)'], 'Tests  2 failed | 3 passed (5)'],
  [['✓ a.test.ts > shows an error when offline', 'ERROR: Coverage for lines (60%) is under 80%'], 'ERROR: Coverage for lines (60%) is under 80%'],
  [['=== RUN   TestParseError', '--- PASS: TestParseError', '=== RUN   TestB', '--- FAIL: TestB (0.00s)'], '--- FAIL: TestB (0.00s)'], [['Error: expected no errors but got 3', '  at x', 'Node.js v22'], 'Error: expected no errors but got 3'], [['Build failed with 0 errors and 1 crash', 'bye'], 'Build failed with 0 errors and 1 crash'], [['ℹ pass 2', 'ℹ fail 0', 'ℹ cancelled 1', 'ℹ skipped 0'], 'ℹ cancelled 1'],
  [['ok  x/internal/error 0.01s', '--- FAIL: TestB (0.00s)', 'exit status 1'], '--- FAIL: TestB (0.00s)'], [['test handles_error ... ok', 'thread main panicked: error at 3'], 'thread main panicked: error at 3'],
  [['/w/x.js:3', '  foo()', '  ^', '', 'ReferenceError: foo is not defined', ...Array.from({ length: 9 }, (_, i) => `    at f${i} (x.js:3)`), '', 'Node.js v20.1.0'], 'ReferenceError: foo is not defined']
], (l) => run(l, 'error').line)
table('forms.run.7', 'and of one that went on after a failure, the failure', [[['12 examples, 2 failures', '3 passed'], '12 examples, 2 failures'], [['Tests run: 5, Failures: 1, Errors: 0', '5 passed'], 'Tests run: 5, Failures: 1, Errors: 0'], [['BUILD FAILED in 3s', '12 passed'], 'BUILD FAILED in 3s'], [['12 examples, 0 failures', 'bye'], '12 examples, 0 failures']], (l) => run(l).line)
const stack = Array.from({ length: 12 }, (_, i) => `    at f${i} (x.js:3)`), sixty = Array.from({ length: 60 }, (_, i) => `step ${i}`)
const shows = (r, l) => r.short.some((x) => x.lines.includes(l))
const passedTo = run([...sixty, 'TypeError: Invalid argument passed to render()', ...stack, 'Node.js v22.1.0'], 'error')
const allTo = run([...sixty, 'TypeError: All arguments passed to merge must be objects', ...stack], 'error'), bareAll = run(['All arguments passed to merge must be objects'], 'error')
ok('forms.run.10 nor is a line that begins with "all" and has "passed" in it taken for a good end', allTo.line.startsWith('TypeError: All') && bareAll.line.startsWith('All arguments') && run(['All 12 tests passed in 3s'], 'error').line === 'Printed 1 line', say([allTo.line, bareAll.line]))
ok('forms.run.8 an error that has the word "passed" in it is still the error, at one line and short', passedTo.line === 'TypeError: Invalid argument passed to render()' && shows(passedTo, passedTo.line), passedTo.line)
table('forms.run.9', 'a command that ended well after a failure tells the failure', [
  [['1 test failed', '12 tests passed'], '1 test failed'], [['Tests  122 passed (122)', 'Errors  1 error'], 'Errors  1 error'], [['5 passed', '3 errors', 'bye'], '3 errors'],
  [['Tests 12 passed', ...sixty, 'src/a.ts(3,1): error TS2322: no', ...sixty], 'src/a.ts(3,1): error TS2322: no'], [[...sixty, '--- FAIL: TestX (0.00s)', ...sixty], '--- FAIL: TestX (0.00s)'],
  [['not ok 3 - later # TODO', '12 passed'], '12 passed'], [['0 errors', 'Tests  3 passed (3)'], 'Tests  3 passed (3)'], [['PASS 12', 'FAIL 0', '12 passed'], '12 passed'], [['FAILED: 0', '12 passed'], '12 passed'], [['FAIL 0-login.test.ts', 'ok'], 'FAIL 0-login.test.ts'], [['FAILED: 0, PASSED: 12'], 'FAILED: 0, PASSED: 12'], [[...sixty, 'FAILED: 0, PASSED: 12', '12 passed'], '12 passed'], [[...sixty, 'FAILED: 0 PASSED: 12', '12 passed'], '12 passed'], [[...sixty, 'FAILED: 3, PASSED: 12', '12 passed'], 'FAILED: 3, PASSED: 12']], (l) => run(l).line)
const mixed = run([...many, '5 passed', 'FAIL b.test.ts', '2 failed', '9 passed', ...many])
ok('forms.run.3 of several results, one that failed is told before one that passed', mixed.line === '2 failed', mixed.line)
const adds = [run([...many, 'Error: x', ...many, ...many], 'error'), run(many), run(many.slice(0, 8)), run([...many, '2 failed', ...many], 'error')]
ok('forms.run.4 the lines it shows and the lines it counts are all of them, each where it was', adds.every((r) => { const shown = r.short.reduce((n, s) => n + s.lines.length, 0); return shown + Number(/^(\d*)/.exec(r.more)[1] || 0) === r.lines.length && r.short.every((s) => s.lines.every((l, i) => r.lines[s.from + i] === l)) }), say(adds.map((r) => r.more)))
ok('forms.run.5 a word like "failed" in what it read is not a result', run([...many, 'const failed = 3', 'the 2 failed attempts were logged', '3 failed logins now lock the account']).line === 'Printed 33 lines', run([...many, 'const failed = 3', 'the 2 failed attempts were logged']).line)

// ── A change ──
const P = `diff --git a/src/a.ts b/src/a.ts
index 1..2 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -3,4 +3,5 @@ function a() {
 one
--- not a head
+++ not one either
+two
 three
 four
@@ -40,2 +41,1 @@
 x
-y
\\ No newline at end of file
diff --git a/old name.ts b/new name.ts
similarity index 100%
rename from old name.ts
rename to new name.ts
diff --git a/logo.png b/logo.png
new file mode 100644
Binary files /dev/null and b/logo.png differ
diff --git a/gone.ts b/gone.ts
deleted file mode 100644
--- a/gone.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-a
-b
`
const files = F.readPatch(P)
ok('forms.change.1 a git patch: names, moves, pictures, what came and went; a line that looks like a head is a line', same(files.map((f) => [f.path, f.is, f.from ?? null, f.note ?? null]), [['src/a.ts', 'changed', null, null], ['new name.ts', 'changed', 'old name.ts', 'Was old name.ts. Nothing else in it changed'], ['logo.png', 'added', null, 'Not text, so its lines cannot be shown'], ['gone.ts', 'deleted', null, null]]) && same(F.tallyOf(files), { added: 2, gone: 4 }), say(files.map((f) => [f.path, f.is, f.from, f.note])))
ok('forms.change.2 each line has its number on its own side', same(files[0].hunks[0].lines.map((l) => [l.sign, l.was ?? 0, l.now ?? 0]), [[' ', 3, 3], ['-', 4, 0], ['+', 0, 4], ['+', 0, 5], [' ', 5, 6], [' ', 6, 7]]), say(files[0].hunks[0].lines))
const forms = (fs) => { const rows = F.rowsOf(fs); return { rows, ...F.changeForms(fs, rows) } }
const one = (before, after) => [{ path: 'src/config.ts', is: 'changed', hunks: [{ lines: [...(before === null ? [] : [{ sign: '-', text: before }]), ...(after === null ? [] : [{ sign: '+', text: after }])] }] }]
table('forms.change.3', 'one small line is told as itself, more as how much and where', [
  [one('  retries: 3,', '  retries: 5,'), 'retries: 3, → 5,'], [one('const v = 1.2.3 // x', 'const v = 1.3.3 // x'), 'const v = 1.2.3 // x → const v = 1.3.3 // x'], [one('y ', 'y'), 'Only spaces changed'], [one('a  = 1', 'a = 1'), 'Only spaces changed'], [one('y\r', 'y'), 'Only its line ending changed'], [one('foo(a, b)', 'foo(a, c)'), 'foo(a, b) → foo(a, c)'], [one(null, '  retries: 5,'), '+ retries: 5,'], [one('x()', null), '− x()'],
  [files, '4 files +2 −4: a.ts, new name.ts, logo.png, gone.ts'], [[files[1]], 'Was old name.ts. Nothing else in it changed'], [[files[2]], 'New. Not text, so its lines cannot be shown'], [[files[3]], 'Deleted, 2 lines'], [[], 'Nothing changed'], [[files[0]], '+2 −2']
], (fs) => forms(fs).line)
const H = '@@ -1,1 +1,1 @@\n-one\n+two', read = (p) => { const [f] = F.readPatch(p); return [f.path, f.is, forms([f]).line] }
table('forms.change.8', 'what git also prints: a merge, a copy, permissions, other prefixes, colours, letters of other languages', [
  ['diff --cc src/a.ts\nindex 1,2..3\n--- a/src/a.ts\n+++ b/src/a.ts\n@@@ -1,1 -1,1 +1,1 @@@\n- a\n -b\n++c', ['src/a.ts', 'changed', 'A merge of two changes, which is not read here']],
  ['diff --git a/a.ts b/b.ts\nsimilarity index 100%\ncopy from a.ts\ncopy to b.ts', ['b.ts', 'changed', 'Copied from a.ts. Nothing else in it changed']],
  ['diff --git a/run.sh b/run.sh\nold mode 100644\nnew mode 100755', ['run.sh', 'changed', 'It can be run now. Nothing else in it changed']],
  ['diff --git a/x.ts b/y.ts\nrename from x.ts\nrename to y.ts\n--- a/x.ts\n+++ b/y.ts\n' + H, ['y.ts', 'changed', 'Was x.ts, +1 −1']],
  ['diff --git a/deep.txt a/deep.txt\n--- a/deep.txt\n+++ a/deep.txt\n' + H, ['a/deep.txt', 'changed', 'one → two']],
  ['diff --git a/deep.txt a/deep2.txt\nrename from a/deep.txt\nrename to a/deep2.txt\n--- a/deep.txt\n+++ a/deep2.txt\n' + H, ['a/deep2.txt', 'changed', 'Was a/deep.txt, +1 −1']],
  ['--- c/main.go\n+++ c/main.go\n' + H, ['c/main.go', 'changed', 'one → two']], ['--- a/x\r\n+++ b/x\r\n' + H.replace(/\n/g, '\r\n') + '\r\n', ['x', 'changed', 'one → two']],
  ['diff --git a/x.png b/y.png\nrename from x.png\nrename to y.png\nBinary files a/x.png and b/y.png differ', ['y.png', 'changed', 'Was x.png. Not text, so its lines cannot be shown']],
  ['diff --git i/a/deep.txt w/a/deep.txt\n--- i/a/deep.txt\n+++ w/a/deep.txt\n' + H, ['a/deep.txt', 'changed', 'one → two']],
  ['diff --git "a/mode \\303\\251.sh" "b/mode \\303\\251.sh"\nold mode 100755\nnew mode 100644', ['mode é.sh', 'changed', 'It can no longer be run. Nothing else in it changed']],
  ['\x1b[1mdiff --git a/c.ts b/c.ts\x1b[m\n\x1b[1m--- a/c.ts\x1b[m\n\x1b[1m+++ b/c.ts\x1b[m\n\x1b[36m@@ -1,1 +1,1 @@\x1b[m\n\x1b[31m-one\x1b[m\n\x1b[32m+two\x1b[m', ['c.ts', 'changed', 'one → two']],
  ['--- a/n.ts\n+++ b/n.ts\n@@ -1,1 +1,1 @@\n-y\n+y\n\\ No newline at end of file', ['n.ts', 'changed', 'Only the newline at its end changed']]
], read)
const apart = [{ path: 'a.ts', is: 'changed', hunks: [{ lines: [{ sign: '-', text: 'checkAuth(user)' }] }, { lines: [{ sign: '+', text: 'log(1)' }] }] }]
ok('forms.change.9 a line that went and one that came somewhere else did not become each other', forms(apart).line === '+1 −1', forms(apart).line)
ok('forms.change.10 a file that moved or can be run now says so over its lines, alone too', forms(F.readPatch('diff --git a/x.ts b/y.ts\nold mode 100644\nnew mode 100755\nrename from x.ts\nrename to y.ts\n--- a/x.ts\n+++ b/y.ts\n' + H)).rows[0].words === 'Was x.ts. It can be run now')
const big = F.readPatch(Array.from({ length: 6 }, (_, f) => `--- a/f${f}.ts\n+++ b/f${f}.ts\n${Array.from({ length: 5 }, (_, h) => `@@ -${h * 100 + 1},8 +${h * 100 + 1},9 @@\n a\n b\n c\n-old ${h}\n+new ${h}\n+more ${h}\n d\n e\n f\n g`).join('\n')}`).join('\n'))
const b = forms(big), shownChanged = b.short.filter((r) => r.kind === 'line' && r.line.sign !== ' ').length
ok('forms.change.4 what the short form shows and what it counts are all of the change, and files not shown are said', b.more === `${90 - shownChanged} more changed lines, ${6 - new Set(b.short.map((r) => r.file)).size} more files` && shownChanged >= 5 && b.short.length < 26, say([b.more, shownChanged, b.short.length]))
ok('forms.change.5 every line shown is a line of the whole, in its order, under its own file\'s name', (() => { const at = b.short.filter((r) => r.kind !== 'gap').map((r) => b.rows.findIndex((x) => x.key === r.key)); return at.every((x, i) => x !== -1 && (i === 0 || x > at[i - 1])) && b.short[0].kind === 'file' })())
table('forms.change.6', 'the part of a line that changed, and nothing when the two are not the same line at all', [[['retries: 3,', 'retries: 5,'], [9, 10]], [['abc', 'xyz'], null], [['foo(a)', 'foo(a, b)'], null], [['foo(a, b)', 'foo(a)'], [5, 8]], [['status is 😀 now', 'status is 😁 now'], [10, 12]]], ([x, y]) => F.differs(x, y))
const t0 = Date.now(), huge = F.readPatch(`--- a/x\n+++ b/x\n@@ -0,0 +1,50000 @@\n${Array.from({ length: 50000 }, (_, i) => `+${i}`).join('\n')}`); forms(huge)
ok('forms.change.7 fifty thousand lines are read in well under a second', Date.now() - t0 < 900, `${Date.now() - t0} ms`)

// ── A plan ──
const step = (id, is, says = 'x') => ({ id, title: id, says, is })
const plan = F.planForms([step('a', 'done'), step('b', 'under way', 'Bram is breaking it.'), step('c', 'waiting', 'asks which browsers'), step('d', 'to come'), step('e', 'to come'), step('f', 'to come'), step('g', 'dropped')])
ok('forms.plan.1 how far it is and what needs you, first; the rest is counted by what it is', plan.line === '1 of 6 done. c: asks which browsers' && same(plan.short.map((s) => s.id), ['c', 'b', 'd', 'e']) && plan.more === '1 to come, 1 done, 1 dropped', say(plan))
table('forms.plan.2', 'the plain cases', [[[], 'Nothing is planned'], [[step('a', 'done'), step('b', 'done')], 'All 2 done'], [[step('a', 'done')], 'Done'], [[step('a', 'waiting'), step('b', 'waiting')], '0 of 2 done. 2 wait for you'], [[step('a', 'dropped')], 'All of it was dropped']], (s) => F.planForms(s).line)
const waits = F.planForms(Array.from({ length: 7 }, (_, i) => step(`n${i}`, 'waiting')))
ok('forms.plan.3 nothing that waits for you is ever left out', waits.short.length === 7 && waits.more === '', say(waits.more))

// ── What waits for a yes ──
const call = (id, name, input, result) => ({ kind: 'tool', id, name, input, live: false, ...(result === undefined ? {} : { result: { content: result, isError: false } }) })
const open = [call('1', 'Bash', { command: 'git log' }, 'x'), call('2', 'Bash', { command: 'git log' }), call('3', 'Edit', { file_path: '/a/b.ts' }), call('4', 'Read', { file_path: 'c.md' })]
const twins = F.moments([call('item_1', 'Bash', { command: 'ls' }), call('item_1', 'Bash', { command: 'pwd' })], [{ requestId: 'r', toolName: 'Bash', input: { command: 'ls' }, toolUseId: 'item_1' }])
ok('forms.asks.2 of two calls with one number, the one that is asked about; a question is told as one', twins.map((m) => m.state).join() === 'waits,no result' && F.lineOf(F.moments([call('1', 'AskUserQuestion', { questions: [] })], [{ requestId: 'r', toolName: 'AskUserQuestion', input: {}, toolUseId: '1' }])) === 'Asks you something', say(twins))
const told = (...asks) => { const m = F.moments(open, asks.map((a) => ({ requestId: 'r', toolName: '', input: {}, ...a }))); return [m.map((x) => x.state).join(), F.lineOf(m)] }
ok('forms.asks.1 what waits for a yes was not done, and its line is told before what came last', same(
  [told(), told({ toolUseId: '3' }), told({ toolName: 'Bash', input: { command: 'git log' } }), told({ toolUseId: '4' }), told({ toolUseId: '1' })],
  [['done,no result,no result,no result', 'Read c.md'], ['done,no result,waits,no result', 'Wants to change b.ts'], ['done,waits,no result,no result', 'Wants to run git log'], ['done,no result,no result,waits', 'Wants to read c.md'], ['done,no result,no result,no result', 'Read c.md']]), say(told({ toolUseId: '4' })))

const failed = results.filter((r) => !r.pass).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed === 0 ? 0 : 1)
