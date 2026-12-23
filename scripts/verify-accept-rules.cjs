/* Run with: node scripts/verify-accept-rules.cjs
   M960/M961. The rules that accept work with nobody looking. Every check here
   guards a merge that would HAPPEN with nothing red: a path that slipped past
   a pattern, a check the agent typed itself, a file edited after it was
   judged, a rule that arrived with somebody else's canvas. The last half runs
   the real merger and committer over real repositories. */
const { buildSync } = require('esbuild')
const { execFileSync, execFile } = require('node:child_process')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/accept-rules.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/accept-rules'
    export { receiptOf } from './src/shared/receipt'
    export { watcherArgv } from './src/shared/task-flow'
    export { createAcceptRules, changedPaths } from './src/main/accept-rules'
    export { createAcceptRulesStore } from './src/main/accept-rules-store'
    export { createLaneCompany } from './src/main/lane-company'
    export { createAcceptRulesWiring } from './src/main/bootstrap/accept-rules-wiring'
    export { createReviewEngine } from './src/main/review-engine'
    export { createReviewCommitter } from './src/main/review-commit'
    export { createLaneMerger } from './src/main/lane-merge'
    export { createWatchRunner } from './src/main/watch-runner'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'node-pty'], alias: { '@shared': join(ROOT, 'src/shared') }
})
const T = require(out)
const say = (x) => JSON.stringify(x)
const read = (p) => fs.readFileSync(join(ROOT, p), 'utf8')

/* ── Paths ── */
const hit = (p, yes, no) => yes.filter((x) => !T.pathMatches(p, x)).map((x) => `${p} misses ${x}`).concat(no.filter((x) => T.pathMatches(p, x)).map((x) => `${p} takes ${x}`))
const wrong = [
  ...hit('*.md', ['README.md', 'docs/a/b.md'], ['README.mdx', 'a.md/x.ts', 'src/md', 'CLAUDE.md', 'docs/claude.md', 'x/AGENTS.md', '.github/a.md', 'docs/.hidden/a.md', '.a.md', 'skills/x/SKILL.md']),
  ...hit('docs/', ['docs/a.md', 'docs/a/b.png'], ['docs', 'docs2/a', 'src/docs/a', 'docs/../src/a.ts', 'docs/.x', 'docs/package.json', 'docs/Makefile', 'docs/vite.config.js', 'docs/conftest.py']),
  ...hit('docs/**/*.md', ['docs/a.md', 'docs/a/b/c.md'], ['docs/a.ts', 'a.md', 'docs/.x/a.md']),
  ...hit('src/*.css', ['src/a.css'], ['src/a/b.css', 'x/src/a.css']),
  ...hit('CLAUDE.md', ['CLAUDE.md', 'a/CLAUDE.md'], ['claude.md2']),
  ...hit('.github/x.yml', ['.github/x.yml'], ['github/x.yml', '.github/y.yml'])
]
ok('accept-rules.paths.1 a pattern takes exactly the paths it says, and a wildcard never reaches a dot file, an instruction file or a build script', wrong.length === 0, say(wrong))
const bad = ['', '*', '**', '**/*', '*.*', '/etc', '~/x', '../x', 'a//b', 'a/./b', 'C:/x', '{a,b}', '!x', 'a\\b', 'a\u0000b', 'x'.repeat(300)]
ok('accept-rules.paths.2 a pattern that is every file, outside the repository or in a syntax this does not read is refused by name', bad.every((p) => typeof T.patternRefusal(p) === 'string') && T.patternRefusal('docs/') === null, say(bad.filter((p) => T.patternRefusal(p) === null)))
const t0 = Date.now(); T.pathMatches('*a*a*a*a*a*a*a*a*b/', 'a'.repeat(5000)); T.pathMatches('**/'.repeat(30) + 'x', 'a/'.repeat(500) + 'y')
ok('accept-rules.paths.3 no pattern is slow', Date.now() - t0 < 500, `${Date.now() - t0} ms`)

/* ── The words and the file ── */
const draft = { root: '/r', into: 'main', paths: [...T.DOCUMENTATION_PATHS], checks: ['npm test'] }
const stored = { ...draft, id: 'a', createdAt: 1 }
const rule = T.parseRule(stored)
ok('accept-rules.words.1 the sentence is written from the fields the judge reads', T.ruleWords(rule) === 'Documentation changes may merge into main when npm test passes.' && T.ruleWords({ ...rule, label: undefined, paths: ['docs/', 'a.css'], checks: ['x', 'y'] }) === 'Changes to docs/ and a.css may merge into main when x and y pass.', T.ruleWords(rule))
ok('accept-rules.words.2 a stored label cannot call other files documentation', T.parseRule({ ...stored, paths: ['src/'], label: 'documentation' }).label === undefined, '')
const mangled = [{ ...stored, paths: ['*.md', 4] }, { ...stored, paths: ['*.md', '*'] }, { ...stored, paths: [] }, { ...stored, checks: [] }, { ...stored, checks: ['npm test', ''] }, { ...stored, into: '' }, { ...stored, into: 'HEAD' }, { ...stored, root: 'r' }]
ok('accept-rules.parse.1 one malformed field costs the whole rule, never just the field', mangled.every((m) => T.parseRule(m) === null), say(mangled.map((m) => T.parseRule(m) === null)))
ok('accept-rules.parse.2 a mangled pause is a pause', T.parseRule({ ...stored, paused: 'no' }).paused === true && T.parseRule({ ...stored, paused: false }).paused === undefined, '')
ok('accept-rules.parse.3 a file of another version, or without the switch, is no rules at all', [{ v: 2, on: true, rules: [stored], uses: [] }, { v: 1, rules: [stored], uses: [] }, [], null].every((x) => T.parseAcceptRules(x) === null), '')

/* ── The judge ── */
const id = (c) => ({ base: 'ab12', content: c.repeat(32) })
const now = id('a')
const check = (o = {}) => ({ key: 'k', source: 'ledger', panelId: 'p', command: 'npm test', context: { cwd: '/w' }, observed: 'passed', outcome: 'passed', exitCode: 0, at: 10, tested: now, ...o })
const changes = { files: 1, added: 9, removed: 1, signature: 's', identity: now }
const item = { id: 't', title: 'Docs', criteria: ['reads well'], criteriaMet: ['reads well'] }
const receipt = (o = {}) => T.receiptOf({ item, handoff: { state: 'ready', standing: 'none', changes }, checks: [check()], ...o })
const doc = { path: 'docs/a.md', from: '100644', to: '100644' }
const run = (o = {}) => ({ command: 'npm test', at: 5, state: 'passed', steady: true, ...o })
const facts = (o = {}) => ({ on: true, receipt: receipt(), now, root: '/r', into: 'main', onTip: true, files: [doc], runs: [run()], stop: null, ...o })
const judge = (o, r = rule) => T.judgeRule(r, facts(o))
ok('accept-rules.judge.1 a proven documentation change is accepted, and only the person\'s reading was missing', judge().kind === 'accept' && receipt().verdict === 'ready', say([judge(), receipt()]))
const stops = {
  'unknown change': { receipt: receipt({ handoff: { state: 'ready', standing: 'none', changes: { ...changes, identity: undefined } } }) },
  'lane unread': { receipt: receipt({ handoff: undefined }) },
  'content moved': { now: id('b') }, 'content unread': { now: undefined },
  'shared folder': { receipt: receipt({ handoff: { state: 'shared', standing: 'none', changes: { ...changes, shared: true } } }) },
  'agent working': { receipt: receipt({ handoff: { state: 'working', standing: 'none', changes } }) },
  'criterion unmet': { receipt: receipt({ item: { ...item, criteriaMet: [] } }) },
  'open comment': { stop: 'a comment is still open' },
  'checks unread': { receipt: receipt({ checks: null }) },
  'another check failed': { receipt: receipt({ checks: [check(), check({ key: 'j', command: 'npm run lint', outcome: 'failed', observed: 'failed', exitCode: 1 })] }) },
  'a check broke before': { receipt: receipt({ checks: [check(), check({ key: 'j', command: 'npm run lint', outcome: 'stale', observed: 'failed', exitCode: 1, tested: id('b') })] }) },
  'behind the branch': { onTip: false }, 'no branch': { into: null }, 'another branch': { into: 'dev' },
  'files unread': { files: null }, 'one file outside': { files: [doc, { ...doc, path: 'src/a.ts' }] },
  'renamed from outside': { files: [doc, { path: 'src/a.ts', from: '100644', to: '000000' }] },
  'renamed to outside': { files: [{ ...doc, to: '000000' }, { path: 'src/a.ts', from: '000000', to: '100644' }] },
  'an agent instruction file': { files: [doc, { ...doc, path: 'CLAUDE.md' }] },
  'a link': { files: [{ ...doc, to: '120000' }] }, 'a link replaced': { files: [{ ...doc, from: '120000' }] }, 'a nested repository': { files: [{ ...doc, to: '160000' }] }, 'a new program': { files: [{ ...doc, to: '100755' }] },
  'no run': { runs: [] }, 'another command ran': { runs: [run({ command: 'true' })] },
  'run failed': { runs: [run({ state: 'failed' })] }, 'run stale': { runs: [run({ state: 'stale' })] }, 'run unknown': { runs: [run({ state: 'unknown' })] }, 'run going': { runs: [run({ state: 'running' })] },
  'passed then failed': { runs: [run(), run({ at: 6, state: 'failed' })] }, 'files moved during the run': { runs: [run({ steady: false })] }
}
const slipped = Object.entries(stops).filter(([, o]) => { const v = judge(o); return v.kind !== 'stop' || v.reason === '' }).map(([k]) => k)
ok(`accept-rules.judge.2 each of ${Object.keys(stops).length} missing, stale or odd facts stops the rule with a reason`, slipped.length === 0, say(slipped))
ok('accept-rules.judge.3 off, paused, another repository, and a change the rule is not about say nothing', [judge({ on: false }), judge({}, { ...rule, paused: true }), judge({ root: '/other' }), judge({ files: [{ ...doc, path: 'src/a.ts' }] }), judge({ files: [] })].every((v) => v.kind === 'not-this'), '')
const two = { ...rule, checks: ['npm test', 'npm run lint'] }
ok('accept-rules.judge.4 every check the rule names has to pass', judge({}, two).kind === 'stop' && judge({ runs: [run(), run({ command: 'npm run lint' })] }, two).kind === 'accept', '')
const joined = [['npm test && npm run lint', 'npm test', true], ['npm test && npm run lint', 'npm run lint', true], ['npm test', 'npm test', true],
  ['npm test || true && x', 'x', false], ['npm test; true', 'npm test', false], ['echo npm test', 'npm test', false], ['npm test && a | b', 'npm test', false],
  // The shell answers for the last line only.
  ['npm test && npm run lint\ntrue', 'npm test', false]]
const uncovered = joined.filter(([ran, c, want]) => T.runCovers(ran, c) !== want)
ok('accept-rules.judge.5 checks joined by "&&" count for each, and nothing a shell could let fail does', uncovered.length === 0, say(uncovered))
ok('accept-rules.use.1 a task is "by your rule" only for the very merge the rule made', T.useOf([{ itemId: 't', sha: 'x' }], { id: 't', merged: { sha: 'x' } }) !== undefined && T.useOf([{ itemId: 't', sha: 'x' }], { id: 't', merged: { sha: 'y' } }) === undefined && T.useOf([{ itemId: 't' }], { id: 't', merged: {} }) === undefined, '')

/* ── Inert ── */
const walk = (d) => fs.readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []))
const all = walk('src')
const storeUsers = all.filter((f) => /accept-rules-store'/.test(read(f)))
ok('accept-rules.inert.1 only the wiring opens the rules file, so no canvas, pack, layout or repository can bring a rule in', storeUsers.sort().join() === 'src/main/accept-rules.ts,src/main/bootstrap/accept-rules-wiring.ts', say(storeUsers))
const writers = all.filter((f) => /\bRULES_(SAVE|PAUSE|SWITCH|REMOVE)\b/.test(read(f)) || /canvas\.rules\b/.test(read(f)))
ok('accept-rules.inert.2 only the rules pages reach the doors: no agent verb, workflow or setting writes one', writers.every((f) => /^src\/(shared\/ipc-contract|preload\/index|main\/ipc)\.ts$|^src\/renderer\/rules\/|^src\/web\//.test(f)), say(writers))
const step = read('src/main/accept-rules.ts') + read('src/main/bootstrap/accept-rules-wiring.ts')
ok('accept-rules.inert.3 the step has no push and no pull request', !/lanePublish|'push'|runGh|publish\(/.test(step), '')

/* ── The step, over real git ── */
const gitRun = (args, opts = {}) => new Promise((done) => execFile('git', args, { env: { ...process.env, ...(opts.env ?? {}) }, encoding: opts.encoding ?? 'utf8', maxBuffer: 1 << 26 }, (error, stdout, stderr) => done({ ok: error === null, stdout: String(stdout), stderr: String(stderr) })))
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'tc-rules-')))
const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const put = (dir, file, text) => { fs.mkdirSync(join(dir, file, '..'), { recursive: true }); fs.writeFileSync(join(dir, file), text) }
let scenes = 0

async function scene(o = {}) {
  const n = (scenes += 1)
  const root = join(base, `r${n}`), lane = join(base, `l${n}`)
  fs.mkdirSync(root)
  g(root, 'init', '-q', '-b', 'main'); g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@example.invalid')
  put(root, 'docs/a.md', 'one\n'); put(root, 'src/a.ts', 'let a = 1\n'); g(root, 'add', '-A'); g(root, 'commit', '-qm', 'first')
  g(root, 'worktree', 'add', '-q', '-b', `task-${n}`, lane)
  if (o.edit) o.edit(lane, root); else { put(lane, 'docs/a.md', 'two\n'); put(lane, 'docs/new.md', 'new\n') }
  if (o.commit) { g(lane, 'add', '-A'); g(lane, 'commit', '-qm', 'work') }
  if (o.after) o.after(root, lane)
  const engine = T.createReviewEngine({ run: gitRun, baselineOf: () => undefined, peersInRepo: () => 0 })
  const tip = g(root, 'rev-parse', 'HEAD')
  const runner = T.createWatchRunner({
    now: () => Date.now(), ledger: { append() {} }, onState() {}, identityOf: (cwd) => engine.identityAtHead(cwd),
    spawn: (spec, h) => { const c = execFile(spec.command, [...spec.args], { cwd: spec.cwd }, () => {}); c.on('exit', (code, sig) => h.onExit(code, sig)); return { kill() {} } }
  })
  const command = o.check ?? 'test -f docs/a.md'
  await new Promise((r) => setTimeout(r, 80)) // the files are older than the run, as they are when a person presses Run checks
  runner.add({ id: 'w', cwd: lane, trigger: { kind: 'manual' }, ...T.watcherArgv(o.ran ?? command) }); runner.fire('w')
  for (let i = 0; i < 100 && runner.stateOf('w').tested === undefined; i += 1) await new Promise((r) => setTimeout(r, 20))
  const change = await engine.identityOf(lane, g(lane, 'merge-base', 'HEAD', tip))
  const task = { id: 't', title: 'Docs', source: 'typed', state: 'doing', createdAt: 1, updatedAt: 1, ...(o.item ?? {}) }
  const file = join(base, `rules${n}.json`)
  const store = T.createAcceptRulesStore({ file })
  const merger = T.createLaneMerger({ run: gitRun, commonRootOf: (p) => engine.commonRootOf(p) })
  const commit = T.createReviewCommitter({ run: gitRun, tempIndexPath: () => join(base, `index-${n}-${Math.random()}`), removeTempIndex: (p) => fs.rmSync(p, { force: true }), identityOf: (r, b) => engine.identityOf(r, b) })
  const calls = []
  const deps = {
    book: store, run: gitRun, commonRootOf: (p) => engine.commonRootOf(p), identityOf: (r, b) => engine.identityOf(r, b),
    commit: async (q) => { calls.push('commit'); return commit(q) },
    merge: async (q, guard) => { if (q.dryRun) return merger(q); if (o.beforeMerge) await o.beforeMerge({ root, lane, store, runner }); const no = guard ? await guard() : null; if (no !== null) return { kind: 'refused', reason: no }; calls.push('merge'); const m = await merger({ ...q, ...(o.lateMove ? await o.lateMove({ root }) : {}) }); return o.reports ? o.reports(m) : m },
    taskOf: () => ({ item: task, lane }), watchers: () => runner.ids().map((i) => ({ record: runner.recordOf(i), state: runner.stateOf(i) })), occupied: () => o.occupied ?? null
  }
  // The real wiring, over main's stores, when the scene is about who is in the folder.
  const company = T.createLaneCompany({ file: join(base, `company${n}.json`), real: (p) => p, exists: fs.existsSync })
  const wired = () => T.createAcceptRulesWiring({ agents: { list: () => (o.agents ?? []).map((a) => ({ ...a, cwd: lane })) }, watchRunner: runner, window: null }, {
    reviewEngine: engine, gitRunner: gitRun, reviewCommit: deps.commit, laneCompany: company,
    layoutStore: { current: () => ({ workspaces: [{ workItems: [{ ...task, panelId: 'own', worktreeId: 'wt' }] }], worktrees: [{ id: 'wt', path: lane }] }), baselineIds: () => Object.keys(o.baselines ?? {}), baseline: () => ({ root: lane }) }
  }, join(base, `ud${n}`), deps.merge)
  if (o.company) o.company(company, lane, join(base, `company${n}.json`))
  const rules = o.wired ? wired() : T.createAcceptRules(deps)
  const saved = await rules.save({ root: lane, into: 'main', paths: ['*.md'], checks: [command] })
  if (o.rules) await o.rules(rules, saved)
  const files = g(lane, 'diff', '--name-only', tip).split('\n').length
  const rec = T.receiptOf({ item: { id: 't', title: 'Docs' }, handoff: { state: 'ready', standing: 'none', changes: { files, added: 1, removed: 0, signature: 's', identity: change } }, checks: [check({ command, tested: change })] })
  if (o.last) await o.last({ root, lane, rules })
  const answer = await rules.consider({ itemId: 't', receipt: rec })
  return { answer, rec, root, lane, tip, calls, store, saved, file, rules, moved: g(root, 'rev-parse', 'HEAD') !== tip, runner, commit, merger }
}

async function main() {
  const a = await scene()
  const at = (r, f) => { try { return g(r, 'show', `HEAD:${f}`) } catch { return null } }
  ok('accept-rules.step.1 an uncommitted documentation change is committed and merged into main, new file included', a.answer.kind === 'accepted' && a.moved && at(a.root, 'docs/a.md') === 'two' && at(a.root, 'docs/new.md') === 'new', a.answer.reason ?? a.answer.kind)
  const use = a.store.read().uses[0]
  ok('accept-rules.step.2 the use is kept with the rule\'s words, the files, the receipt and the merge commit', use?.words === T.ruleWords(a.saved.rule) && use.files.length === 2 && use.receipt.itemId === 't' && use.sha === g(a.root, 'rev-parse', 'HEAD'), use?.words)
  const b = await scene({ commit: true })
  ok('accept-rules.step.3 a committed lane merges with no second commit', b.answer.kind === 'accepted' && b.calls.join() === 'merge', say([b.answer.reason, b.calls]))

  const refused = {
    'code beside the docs': { edit: (l) => { put(l, 'docs/a.md', 'two\n'); put(l, 'src/a.ts', 'let a = 2\n') } },
    'code renamed into a doc': { edit: (l) => { g(l, 'mv', 'src/a.ts', 'docs/b.md') } },
    'code renamed into a doc, committed': { edit: (l) => { g(l, 'mv', 'src/a.ts', 'docs/b.md') }, commit: true },
    'a doc renamed into code': { edit: (l) => { g(l, 'mv', 'docs/a.md', 'src/b.ts') }, commit: true },
    'a link named like a doc': { edit: (l) => { put(l, 'docs/a.md', 'two\n'); fs.symlinkSync('/etc/hosts', join(l, 'docs/b.md')) } },
    'a program named like a doc': { edit: (l) => { put(l, 'docs/b.md', '#!/bin/sh\n'); fs.chmodSync(join(l, 'docs/b.md'), 0o755) } },
    'an untracked file outside': { edit: (l) => { put(l, 'docs/a.md', 'two\n'); put(l, 'x.ts', 'x\n') } },
    'an edit git was told to ignore': { edit: (l) => { put(l, 'docs/a.md', 'two\n'); g(l, 'update-index', '--assume-unchanged', 'src/a.ts'); put(l, 'src/a.ts', 'hidden\n') } },
    'main moved on': { after: (r) => { put(r, 'src/a.ts', 'let a = 3\n'); g(r, 'commit', '-qam', 'other') } },
    'main tree on another branch': { last: ({ root }) => { g(root, 'checkout', '-qb', 'other') } },
    'uncommitted work in the main tree': { last: ({ root }) => { put(root, 'src/a.ts', 'mine\n') } },
    'edited after the receipt': { last: ({ lane }) => { put(lane, 'docs/a.md', 'three\n') } },
    'another command ran': { ran: 'true' },
    'the check failed': { check: 'test -f docs/none.md' },
    'the check wrote files': { check: 'echo x >> docs/a.md' },
    'the check removed a file': { check: 'rm docs/a.md' },
    'the check changed code and put it back': { check: 'echo x >> src/a.ts; git checkout -q src/a.ts' },
    'code added in one commit and removed in the next': { edit: (l) => { put(l, 'docs/a.md', 'two\n'); put(l, 'src/k.ts', 'k\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'one'); g(l, 'rm', '-q', 'src/k.ts'); g(l, 'commit', '-qm', 'two') } },
    'a merge commit in the lane': { edit: (l, r) => { g(l, 'checkout', '-qb', 'side'); put(l, 'docs/s.md', 's\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'side'); g(l, 'checkout', '-q', '-'); put(l, 'docs/a.md', 'two\n'); g(l, 'commit', '-qam', 'own'); g(l, 'merge', '-q', '--no-edit', 'side') } },
    'a merge half done in the lane': { edit: (l) => { g(l, 'checkout', '-qb', 'side'); put(l, 'docs/s.md', 's\n'); g(l, 'add', '-A'); g(l, 'commit', '-qm', 'side'); g(l, 'checkout', '-q', '-'); put(l, 'docs/a.md', 'two\n'); g(l, 'commit', '-qam', 'own'); g(l, 'merge', '-q', '--no-commit', '--no-ff', 'side') } },
    'the check is run again as it merges': { beforeMerge: ({ runner }) => { runner.fire('w') } },
    'main switches branch at the last moment': { lateMove: ({ root }) => { g(root, 'checkout', '-qb', 'other'); return {} } },
    'main gains a commit at the last moment': { lateMove: ({ root }) => { put(root, 'src/a.ts', 'let a = 3\n'); g(root, 'commit', '-qam', 'other'); return {} } },
    'another agent worked there and was closed': { wired: true, company: (c, l) => { c.note('own', l); c.note('gone', l) } },
    'another agent is there now': { wired: true, agents: [{ id: 'b', status: 'idle', pending: [], queued: 0 }], baselines: { b: 1 } },
    'nobody can say who worked there': { wired: true, company: (c, l, f) => { fs.writeFileSync(f, '{') } },
    'a file was saved during the run': { check: 'touch docs/new.md' },
    'an agent is in the folder': { occupied: 'an agent is still working in it' },
    'an open comment': { item: { comments: [{ id: 'c', path: 'docs/a.md', side: 'new', line: 1, quote: 'two', body: 'why?', at: 1 }] } },
    'an unconfirmed criterion': { item: { criteria: ['reads well'] } },
    'the person marked it done': { item: { state: 'done' } },
    'a pull request is open': { item: { pr: { number: 1, url: 'https://example.invalid' } } },
    'the rule is paused': { rules: (r, s) => { r.pause(s.rule.id, true) } },
    'every rule is off': { rules: (r) => { r.setOn(false) } },
    'the rule is deleted': { rules: (r, s) => { r.remove(s.rule.id) } },
    'the rule is paused as it merges': { beforeMerge: ({ store }) => { store.pause(store.read().rules[0].id, true) } },
    'main moves as it merges': { beforeMerge: ({ root }) => { put(root, 'src/a.ts', 'let a = 3\n'); g(root, 'commit', '-qam', 'other') }, movedByOther: true },
    'the lane moves as it merges': { beforeMerge: ({ lane }) => { put(lane, 'src/z.ts', 'z\n'); g(lane, 'add', '-A'); g(lane, 'commit', '-qm', 'more') } },
    'the lane is edited as it merges': { beforeMerge: ({ lane }) => { put(lane, 'src/z.ts', 'z\n') } },
    'a commit hook that rewrites': { after: (r) => { put(r, '.git/hooks/pre-commit', '#!/bin/sh\necho hooked >> docs/a.md\ngit add docs/a.md\n'); fs.chmodSync(join(r, '.git/hooks/pre-commit'), 0o755) } }
  }
  const landed = [], why = {}
  await Promise.all(Object.entries(refused).map(async ([name, o]) => {
    const s = await scene(o)
    why[name] = s.answer.reason ?? s.answer.kind
    const mergeMade = g(s.root, 'log', '--merges', '--format=%h').length > 0
    if (s.answer.kind === 'accepted' || mergeMade || s.store.read().uses.length > 0) landed.push(name)
  }))
  ok(`accept-rules.step.4 over real git, ${Object.keys(refused).length} changes a rule must not take merge nothing and record no use`, landed.length === 0, say(landed))
  ok('accept-rules.step.5 each refusal is for its own reason, not an accident of the setup', /src\/a\.ts/.test(why['code renamed into a doc']) && /link/.test(why['a link named like a doc']) && /moved on/.test(why['main moved on']) && /not been run/.test(why['another command ran']) && /while/.test(why['the check wrote files']) && /not what was checked/.test(why['a commit hook that rewrites']) && /changed or turned off/.test(why['the rule is paused as it merges'])
    && /src\/k\.ts/.test(why['code added in one commit and removed in the next']) && /half done/.test(why['a merge half done in the lane']) && /ran again/.test(why['the check is run again as it merges'])
    && /main moved/.test(why['main switches branch at the last moment']) && /main moved/.test(why['main gains a commit at the last moment']) && /worked in the same folder/.test(why['another agent worked there and was closed']) && /could not be read/.test(why['nobody can say who worked there']), say(why))

  /* What must still land, and be recorded as what it was. */
  const [alone, tag, noCommit, late, removed] = await Promise.all([
    scene({ wired: true, company: (c, l) => c.note('own', l) }),
    scene({ after: (r) => g(r, 'tag', 'main') }),
    scene({ after: (r) => g(r, 'config', 'branch.main.mergeoptions', '--no-commit') }),
    scene({ reports: () => ({ kind: 'failed', detail: 'timed out' }) }),
    scene({ edit: (l) => g(l, 'rm', '-q', 'docs/a.md'), check: 'test -f src/a.ts' })
  ])
  const all5 = { alone, tag, noCommit, late, removed }
  const stuck = Object.entries(all5).filter(([, x]) => x.answer.kind !== 'accepted' || !x.moved || g(x.root, 'status', '--porcelain') !== '').map(([k, x]) => `${k}: ${x.answer.reason ?? x.answer.kind}`)
  ok('accept-rules.step.7 it still lands for the task\'s own agent, beside a tag named like the branch, over a repository set not to commit merges, when git reports a merge it made as failed, and for a deleted page', stuck.length === 0, say(stuck))

  // The app quit between the record and its commit.
  const cut = late.store.read().uses[0]
  fs.writeFileSync(late.file, JSON.stringify({ ...JSON.parse(fs.readFileSync(late.file, 'utf8')), uses: [{ ...cut, sha: undefined }] }))
  late.rules.read(); for (let i = 0; i < 50 && late.store.read().uses[0].sha === undefined; i += 1) await new Promise((r) => setTimeout(r, 20))
  ok('accept-rules.step.8 a use cut short finds its merge again', cut.sha !== undefined && late.store.read().uses[0].sha === cut.sha, say(late.store.read().uses[0].sha))

  const hook = await scene({ after: (r) => { put(r, '.git/hooks/pre-commit', '#!/bin/sh\necho x >> "$(git rev-parse --git-common-dir)/tries"\necho no spelling >&2\nexit 1\n'); fs.chmodSync(join(r, '.git/hooks/pre-commit'), 0o755) } })
  const again = await hook.rules.consider({ itemId: 't', receipt: hook.rec })
  ok('accept-rules.step.9 a commit the repository refused is said, and not tried again on the same files', /no spelling/.test(hook.answer.reason) && again.reason === hook.answer.reason && fs.readFileSync(join(hook.root, '.git/tries'), 'utf8') === 'x\n', say([hook.answer, again]))

  /* Accept's own door: what the person's press shares with a rule. */
  const door = async (change) => {
    const s = await scene({ commit: true, rules: (r) => r.setOn(false), after: (r) => change.before?.(r) })
    const plan = await s.merger({ lane: s.lane, title: 'Docs', dryRun: true })
    change.between?.(s.root)
    const before = g(s.root, 'rev-parse', 'HEAD')
    const answer = await s.merger({ lane: s.lane, title: 'Docs', expectHead: plan.head, expectInto: plan.into, expectIntoHead: plan.intoHead })
    return { answer, wrote: g(s.root, 'rev-parse', 'HEAD') !== before, clean: g(s.root, 'status', '--porcelain') === '', parents: g(s.root, 'log', '-1', '--format=%P').split(' ').length }
  }
  const [still, switched, gained, staged] = await Promise.all([door({}), door({ between: (r) => g(r, 'checkout', '-qb', 'other') }), door({ between: (r) => { put(r, 'src/a.ts', 'let a = 3\n'); g(r, 'commit', '-qam', 'other') } }), door({ before: (r) => g(r, 'config', 'branch.main.mergeoptions', '--no-commit') })])
  ok('lane-merge.into.1 a branch switched in the main tree after the plan merges nothing', switched.answer.kind === 'moved' && switched.answer.into === 'main' && !switched.wrote, say(switched))
  ok('lane-merge.into.2 a commit on the target after the plan merges nothing', gained.answer.kind === 'moved' && gained.answer.into === 'main' && !gained.wrote, say(gained))
  ok('lane-merge.into.3 with nothing moved it merges, and a repository set not to commit merges still gets a commit', still.answer.kind === 'merged' && [still, staged].every((x) => x.wrote && x.clean && x.parents === 2), say([still, staged]))

  /* The store. */
  const file = join(base, 'store.json')
  const s = T.createAcceptRulesStore({ file })
  ok('accept-rules.store.1 with no file there are no rules, and none is made', s.read().rules.length === 0 && s.read().problem === undefined && !fs.existsSync(file), '')
  fs.writeFileSync(file, '{"v":1,"on":true,"rules":[')
  const broken = s.read(); s.setOn(true)
  let threw = false; try { s.begin(use) } catch { threw = true }
  ok('accept-rules.store.2 a file that cannot be read is no rule in force, says so, and cannot be switched back on', broken.on === false && broken.rules.length === 0 && typeof broken.problem === 'string' && threw && fs.readFileSync(file, 'utf8').endsWith('['), say(broken))
  s.save(draft)
  ok('accept-rules.store.3 writing a rule keeps the unreadable file beside the new one', s.read().rules.length === 1 && fs.existsSync(`${file}.bak`), '')
  const r1 = s.read().rules[0]; s.pause(r1.id, true)
  const edited = s.save({ ...draft, checks: ['make'] }, r1.id)
  ok('accept-rules.store.4 editing a paused rule does not start it', edited.ok && edited.rule.paused === true && s.read().rules.length === 1, say(edited))
  const noRepo = await a.rules.save({ root: base, into: 'main', paths: ['*.md'], checks: ['x'] })
  const noBranch = await a.rules.save({ root: a.root, into: 'nope', paths: ['*.md'], checks: ['x'] })
  ok('accept-rules.store.5 a rule for a folder that is not a repository, or a branch that is not there, is refused; one written from a lane is kept for its main tree', !noRepo.ok && !noBranch.ok && a.saved.rule.root === a.root, say([noRepo, noBranch]))
  const folder = await a.rules.save({ root: a.root, into: 'main', paths: ['docs'], checks: ['x'] })
  ok('accept-rules.store.6 a folder written without its slash is refused with how to write it', !folder.ok && /docs\//.test(folder.reason), say(folder))
  const kept = join(base, 'company.json')
  const co = () => T.createLaneCompany({ file: kept, real: (p) => p, exists: (p) => p !== '/gone' })
  co().note('a', '/w/lane'); co().note('b', '/w/lane/sub'); co().note('c', '/w/lane2'); co().note('d', '/gone'); co().note('e', '/w/z')
  ok('accept-rules.company.1 who opened a panel in a lane, or below it, is kept across a restart, and a removed folder is forgotten', co().in('/w/lane').join() === 'a,b' && co().in('/w/lane2').join() === 'c' && co().in('/gone').length === 0, fs.readFileSync(kept, 'utf8'))
  // Two tasks at once: the second must be judged against what the first left.
  const both = await Promise.all([a.rules.consider({ itemId: 't', receipt: use.receipt }), a.rules.consider({ itemId: 't', receipt: use.receipt })])
  ok('accept-rules.step.6 a change that already landed is not landed again', both.every((x) => x.kind !== 'accepted') && a.store.read().uses.length === 1, say(both))
}

main().catch((e) => ok('accept-rules.ran the checks ran to the end', false, String(e?.stack ?? e))).finally(() => {
  fs.rmSync(base, { recursive: true, force: true })
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})
