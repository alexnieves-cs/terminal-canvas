/* Run with: node scripts/verify-proof.cjs
   M930–M931. The proof file, `tc verify` / `tc proof`, and the GitHub Action.
   Each check guards a proof that would LIE with nothing red: green about other
   content, a forged pass counted, a command from a pull request run. Real git
   in a temp folder, the real CLI bundle, no network. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync, chmodSync, readdirSync } = require('node:fs')
const { tmpdir } = require('node:os')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const bundle = (entry, name, external = []) => {
  const outfile = join(ROOT, 'out/verify', name)
  buildSync({ entryPoints: [join(ROOT, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias: { '@shared': join(ROOT, 'src/shared') }, external })
  return outfile
}
const P = require(bundle('src/shared/proof.ts', 'proof.cjs'))
const G = require(bundle('src/main/proof-git.ts', 'proof-git.cjs'))
const A = require(bundle('src/main/proof-attach.ts', 'proof-attach.cjs'))
const L = require(bundle('src/main/lane-publish.ts', 'proof-publish.cjs'))
const LW = require(bundle('src/shared/lane-publish.ts', 'proof-publish-words.cjs'))
const V = require(bundle('src/cli/tc-verify.ts', 'proof-verify.cjs'))
const E = require(bundle('src/main/review-engine.ts', 'proof-engine.cjs'))
const R = require(bundle('src/main/proof-reads.ts', 'proof-reads.cjs'))
const PP = require(bundle('src/cli/proof-policy.ts', 'proof-policy.cjs'))
const TC = bundle('src/cli/tc-main.ts', 'proof-tc.cjs', ['@modelcontextprotocol/*'])
const say = (x) => JSON.stringify(x)

const T1 = '1'.repeat(40), T2 = '2'.repeat(40)
const NOW = Date.parse('2026-12-22T01:00:00Z')
const TOKEN = 'ghp_' + 'a1B2'.repeat(9)
const receipt = (o = {}) => ({
  v: 1, itemId: 't', title: 'Export to CSV', asked: { brief: 'Export the table', criteria: [{ text: 'quotes work', met: true }] },
  changed: { files: 2, added: 9, removed: 1 }, change: { base: 'ab12'.repeat(10), content: 'c'.repeat(32) },
  checks: [{ command: 'npm test', outcome: 'passed', how: 'witnessed', at: NOW, exitCode: 0, onThisChange: true }],
  agents: [{ name: 'A', tool: 'Codex', costUsd: 0.5 }], costUsd: 0.5, proven: ['reviewed at this revision'], unproven: [], verdict: 'proven', ...o
})
const make = (o, tree = T1) => P.proofOf(receipt(o), { tree, at: NOW, by: 'Terminal Canvas' })
const back = (p) => { const r = P.parseProof(P.proofText(p)); if (r.kind !== 'ok') throw new Error(r.why); return r.proof }
const forge = (f) => { const p = JSON.parse(P.proofText(make())); f(p); return P.parseProof(JSON.stringify(p)) }

// ── the file ────────────────────────────────────────────────────────────────
{
  const p = make()
  ok('proof.format.1 the file is an in-toto v1 statement about one git tree, survives a round trip, and leaves the app\'s own ids behind', p._type === 'https://in-toto.io/Statement/v1' && say(p.subject.map((s) => Object.keys(s.digest))) === '[["gitTree"]]' && P.proofText(back(p)) === P.proofText(p) && !/itemId|outputId/.test(P.proofText(p)), say(p.subject))
  const s = make({ title: `t ${TOKEN}`, asked: { brief: `b ${TOKEN}`, criteria: [{ text: `c ${TOKEN}`, met: true }] }, checks: [{ ...receipt().checks[0], command: `curl -H ${TOKEN}` }], agents: [{ name: TOKEN, tool: TOKEN }], proven: [TOKEN], unproven: [TOKEN] })
  ok('proof.gate.1 a secret in ANY text field is taken out, and the file counts all eight', !P.proofText(s).includes(TOKEN) && s.predicate.redacted === 8, say(s.predicate.redacted))
  const none = make({ checks: [{ command: 'x', outcome: 'stale', how: 'witnessed', at: NOW, exitCode: 0, onThisChange: false }, { command: 'y', outcome: 'running', how: 'witnessed', at: NOW, onThisChange: true }] })
  ok('proof.outcome.1 a stale pass is a pass on ANOTHER version, and a run nobody read the end of is unknown with no exit code', say(none.predicate.checks.map((c) => [c.outcome, c.exitCode, c.onThisChange])) === '[["passed",0,false],["unknown",null,true]]', say(none.predicate.checks))
  const bads = {
    json: P.parseProof('{'), array: P.parseProof('[]'), type: forge((x) => { x._type = 'x' }), pred: forge((x) => { x.predicateType = 'https://slsa.dev/provenance/v1' }),
    two: forge((x) => { x.subject.push(x.subject[0]) }), none: forge((x) => { x.subject = [] }), short: forge((x) => { x.subject[0].digest.gitTree = 'abc' }), option: forge((x) => { x.subject[0].digest.gitTree = '--help' }),
    outcome: forge((x) => { x.predicate.checks[0].outcome = 'verified' }), how: forge((x) => { x.predicate.checks[0].how = 'trusted' }), exit: forge((x) => { x.predicate.checks[0].exitCode = '0' }),
    checks: forge((x) => { delete x.predicate.checks }), bound: forge((x) => { delete x.predicate.checks[0].onThisChange }), many: forge((x) => { x.predicate.checks = Array(201).fill(x.predicate.checks[0]) }), big: P.parseProof(' '.repeat(300 * 1024))
  }
  const let_in = Object.entries(bads).filter(([, r]) => r.kind !== 'bad').map(([k]) => k)
  ok('proof.parse.1 a file that is not one, names no tree or two, or has one malformed check is refused WHOLE, never read around', let_in.length === 0, say(let_in))
  ok('proof.parse.2 a field this version does not know is ignored, as in-toto asks', forge((x) => { x.extra = 1; x.predicate.later = {}; x.predicate.checks[0].signedBy = 'me' }).kind === 'ok')
  ok('proof.plain.1 a stranger\'s text cannot move a cursor, start a CI log command or flip its own direction', P.plain('a\u001b[2Jb\r\n::set-env::x\u202Egnp\u200b') === 'a [2Jb ::set-env::xgnp', P.plain('a\u001b[2Jb\r\n::set-env::x\u202Egnp\u200b'))
  ok('proof.path.1 a title becomes one plain file name in .proof, whatever is in it', P.proofPath('../../etc/Pass wd!') === '.proof/etc-pass-wd.json' && P.proofPath('日本') === '.proof/change.json')
}

// ── what it says about the content in front of you ─────────────────────────
{
  const v = (o, tree = T1) => P.judgeProof(back(make(o)), tree)
  const check = (o) => ({ ...receipt().checks[0], ...o })
  const good = v(), other = v({}, T2)
  ok('proof.judge.1 the same file holds on its own tree and is stale on any other, with nothing left under Holds', good.verdict === 'holds' && other.verdict === 'stale' && other.holds.length === 0 && other.stale.length === 2, say([good, other]))
  const failed = v({ checks: [check(), check({ command: 'npm run lint', outcome: 'failed', exitCode: 1 })], verdict: 'proven' })
  ok('proof.judge.2 one failed check decides, and the file calling itself proven changes nothing', failed.verdict === 'failed' && failed.failed.length === 1, say(failed))
  const liar = forge((x) => { x.predicate.checks[0].exitCode = 1 }), silent = forge((x) => { x.predicate.checks[0].exitCode = null })
  ok('proof.judge.3 "passed" beside exit 1 is a failure, and "passed" with no exit code is not a pass', P.judgeProof(liar.proof, T1).verdict === 'failed' && P.judgeProof(silent.proof, T1).verdict === 'unproven')
  const empty = v({ checks: [] }), early = v({ checks: [check({ onThisChange: false })] }), unmet = v({ asked: { criteria: [{ text: 'fast', met: false }] } }), listed = v({ unproven: ['not reviewed'] })
  ok('proof.judge.4 no check, a check on an earlier version, a criterion nobody confirmed and anything the file lists as missing each keep it unproven', [empty, early, unmet, listed].every((j) => j.verdict === 'unproven') && early.unproven.some((u) => /no check is recorded on this version/.test(u)), say([empty, early, unmet, listed]))
  const claim = P.judgeProof(forge((x) => { x.predicate.checks[0].how = 'reran' }).proof, T1)
  ok('proof.judge.5 a file saying its own check was rerun is reported as the file saying so', /the file says it was run again elsewhere/.test(claim.holds[0]), say(claim.holds))
}

const base = mkdtempSync(join(tmpdir(), 'tc proof '))
const ID = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
const env = { ...process.env, ...ID }
const g = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const repo = (name) => {
  const root = join(base, name)
  mkdirSync(root); g(root, 'init', '-q', '-b', 'main')
  writeFileSync(join(root, 'a.txt'), 'one\n'); writeFileSync(join(root, '.gitignore'), 'build\n')
  g(root, 'add', '-A'); g(root, 'commit', '-qm', 'init')
  return root
}
const run = V.cliGit(env)
const tc = (cwd, args, more = {}) => { const r = spawnSync(process.execPath, [TC, ...args], { cwd, encoding: 'utf8', env: { ...env, PWD: cwd, ...more } }); return { code: r.status, out: r.stdout, err: r.stderr } }

async function main() {
  // ── the tree ──────────────────────────────────────────────────────────────
  {
    const root = repo('tree: one')
    const clean = await G.contentTree(run, root)
    writeFileSync(join(root, 'a.txt'), 'two\n'); writeFileSync(join(root, 'new.txt'), 'n\n'); mkdirSync(join(root, 'build')); writeFileSync(join(root, 'build/x'), 'x')
    // An edit the real index has been told not to look at.
    writeFileSync(join(root, '.gitignore'), 'build\nhid\n'); g(root, 'update-index', '--assume-unchanged', '.gitignore')
    const index = readFileSync(join(root, '.git/index')).toString('hex'), objects = g(root, 'count-objects')
    const dirty = await G.contentTree(run, root)
    const untouched = index === readFileSync(join(root, '.git/index')).toString('hex') && objects === g(root, 'count-objects')
    g(root, 'update-index', '--no-assume-unchanged', '.gitignore'); g(root, 'add', '-A'); g(root, 'commit', '-qm', 'two')
    ok('proof.tree.1 the tree read from uncommitted files is the tree the commit then has, new files and hidden edits included, ignored ones not, and the repository is left as it was (its path holds a colon and a space)',
      clean.tree === g(root, 'rev-parse', 'HEAD~1^{tree}') && dirty.tree === g(root, 'rev-parse', 'HEAD^{tree}') && dirty.tree !== clean.tree && untouched, say({ clean, dirty, untouched }))
    mkdirSync(join(root, '.proof')); writeFileSync(join(root, '.proof/a.json'), '1'); writeFileSync(join(root, '.proof/b.js'), '1')
    const minusA = await G.contentTree(run, root, { without: '.proof/a.json' })
    rmSync(join(root, '.proof/b.js'))
    const alone = await G.contentTree(run, root, { without: '.proof/a.json' })
    ok('proof.tree.2 only the proof file itself is left out: anything else put in .proof is content and moves the tree', alone.tree === dirty.tree && minusA.tree !== dirty.tree, say([minusA, alone]))
    const odd = await G.contentTree(run, root, { commit: '--output=/tmp/x' })
    ok('proof.tree.3 a revision that is an option, or not there, is a refusal in words', odd.kind === 'failed' && /is not a commit here/.test(odd.why), say(odd))
    const unborn = join(base, 'unborn'); mkdirSync(unborn); g(unborn, 'init', '-q'); writeFileSync(join(unborn, 'a'), 'a')
    ok('proof.tree.4 a repository with no commit yet still has a tree', (await G.contentTree(run, unborn)).kind === 'ok')
  }

  // ── the CLI ───────────────────────────────────────────────────────────────
  {
    const root = repo('cli')
    const F = '.proof/main.json'
    writeFileSync(join(root, 'a.txt'), 'changed\n')
    const made = tc(root, ['proof', '--title', 'Main', '--', 'test', '-f', 'a.txt'])
    const before = tc(root, ['verify', F])
    g(root, 'add', '-A'); g(root, 'commit', '-qm', 'change and proof')
    const after = tc(root, ['verify', F]), committed = tc(root, ['verify', F, '--commit', 'HEAD', '--json'])
    ok('cli.proof.1 tc proof runs the command, writes the file, and it matches before the commit, after it, and by --commit',
      made.code === 0 && before.code === 4 && after.code === 4 && /not reviewed by a person/.test(after.out) && /test -f a\.txt: passed \(exit 0\)/.test(after.out) && JSON.parse(committed.out).verdict === 'unproven' && JSON.parse(committed.out).reran === false, say([made, before, after, committed]))
    writeFileSync(join(root, 'a.txt'), 'edited\n')
    const stale = tc(root, ['verify', F])
    ok('cli.verify.1 one edit makes it stale (exit 3), in words that name the commit it does match', stale.code === 3 && /^STALE/m.test(stale.out) && /matches your last commit/.test(stale.out) && !/\nHolds\n/.test(stale.out), say(stale))
    g(root, 'checkout', '-q', 'a.txt')
    const p = JSON.parse(readFileSync(join(root, F), 'utf8'))
    p.predicate.unproven = []
    writeFileSync(join(root, F), JSON.stringify(p))
    const holds = tc(root, ['verify', F])
    ok('cli.verify.2 with nothing missing it holds (exit 0), and still says it is a record nobody reran', holds.code === 0 && /^HOLDS/m.test(holds.out) && holds.out.includes(V.NOT_A_SIGNATURE) && !/verified/i.test(holds.out), say(holds))
    p.predicate.title = 'x\u001b[2J\u202E'; p.predicate.checks[0].command = 'touch PWNED\n::error::x'
    writeFileSync(join(root, F), JSON.stringify(p))
    const hostile = tc(root, ['verify', F])
    ok('cli.verify.3 a hostile file runs nothing and cannot write to the terminal', !existsSync(join(root, 'PWNED')) && !/[\u001b\u202E]/.test(hostile.out) && !/^::/m.test(hostile.out), say(hostile))
    writeFileSync(join(root, 'no.json'), '{}')
    const outside = mkdtempSync(join(base, 'plain-')); writeFileSync(join(outside, 'p.json'), JSON.stringify(p))
    const twos = [tc(root, ['verify', 'no.json']), tc(root, ['verify', 'gone.json']), tc(root, ['verify']), tc(root, ['verify', F, '--nope']), tc(root, ['verify', F, '--commit', 'nope']), tc(outside, ['verify', 'p.json'])]
    ok('cli.verify.4 not a proof, no file, bad arguments, no such commit and no repository are all exit 2 with a reason, never 0 or 1', twos.every((r) => r.code === 2 && r.err.startsWith('tc verify: ') && r.out === ''), say(twos))
    rmSync(join(root, 'no.json')); g(root, 'checkout', '-q', '.')
    // A git hook runs with GIT_DIR set to another repository.
    const redirected = tc(root, ['verify', F], { GIT_DIR: join(base, 'unborn/.git'), GIT_INDEX_FILE: '/nonexistent' })
    ok('cli.verify.5 a GIT_DIR left in the environment does not point it at another repository', redirected.code === 4, say(redirected))
    const failing = tc(root, ['proof', '--title', 'Main', '--', 'exit 7'])
    const says = tc(root, ['verify', F])
    ok('cli.proof.2 a failing command\'s exit code comes through and the file says failed (exit 1)', failing.code === 7 && says.code === 1 && /failed \(exit 7\)/.test(says.out), say([failing, says]))
    tc(root, ['proof', '--title', 'Main', '--', 'echo more >> a.txt'])
    const moved = tc(root, ['verify', F])
    ok('cli.proof.3 a command that edits files does not vouch for what it left behind', moved.code === 4 && /on an earlier version/.test(moved.out) && !/\nHolds\n/.test(moved.out), say(moved))
    const escape = [tc(root, ['proof', '--out', '../x.json', '--', 'true']), tc(root, ['proof', '--out', '.proof/../x.json', '--', 'true'])]
    const linked = repo('linked'); const target = mkdtempSync(join(base, 'target-')); symlinkSync(target, join(linked, '.proof'))
    const through = tc(linked, ['proof', '--', 'true'])
    ok('cli.proof.4 the file is written only as .proof/<name>.json, and never through a linked folder', escape.every((r) => r.code === 2) && through.code === 2 && readdirSync(target).length === 0, say([escape, through]))
    const usage = tc(root, ['nonsense'])
    ok('cli.usage.1 tc\'s own help names both', /tc verify <file>/.test(usage.err) && /tc proof /.test(usage.err))
  }

  // ── the app: a receipt goes along with a pull request ─────────────────────
  {
    const root = repo('app'), bare = join(base, 'bare.git'), lane = join(base, 'lane')
    execFileSync('git', ['init', '-q', '--bare', bare]); g(root, 'remote', 'add', 'origin', bare)
    g(root, 'worktree', 'add', '-q', '-b', 'tc/lane', lane)
    writeFileSync(join(lane, 'a.txt'), 'two\n')
    const engine = E.createReviewEngine({ run, baselineOf: () => undefined })
    const publish = L.createLanePublisher({ run, commonRootOf: (p) => engine.commonRootOf(p), ghPath: () => null, runGh: async () => ({ ok: false, stdout: '', stderr: '', notFound: true }), identityOf: (r, b) => engine.identityOf(r, b) })
    const head = g(lane, 'rev-parse', 'HEAD')
    const change = await engine.identityOf(lane, head)
    const good = receipt({ change })
    const plan = await publish({ lane, title: 'Export to CSV', body: '', receipt: good, dryRun: true })
    const moved = await publish({ lane, title: 'Export to CSV', body: '', receipt: receipt({ change: { base: head, content: 'd'.repeat(32) } }) })
    const nothing = !existsSync(join(lane, '.proof')) && g(lane, 'rev-parse', 'HEAD') === head
    ok('app.publish.1 a receipt about other content is refused as moved before anything is written, and the plan says a proof goes along', moved.kind === 'moved' && nothing && plan.proof === true && /Its proof file goes along\./.test(LW.lanePublishPlanSentence(plan)), say([plan, moved, nothing]))
    const sent = await publish({ lane, title: 'Export to CSV', body: '', receipt: good })
    const there = tc(lane, ['verify', '.proof/export-to-csv.json', '--commit', 'origin/tc/lane'])
    ok('app.publish.2 the proof lands in the SAME commit as the change and holds for what was pushed', sent.kind === 'pushed' && sent.proof.holds === true && g(lane, 'rev-list', '--count', `${head}..HEAD`) === '1' && there.code === 0 && /Its proof went along as \.proof\/export-to-csv\.json/.test(LW.lanePublishOutcome(sent)), say([sent, there]))
    const again = await publish({ lane, title: 'Export to CSV', body: '', receipt: receipt({ change: await engine.identityOf(lane, g(lane, 'rev-parse', 'HEAD')) }) })
    const count = g(lane, 'rev-list', '--count', `${head}..HEAD`)
    ok('app.publish.3 publishing again rewrites the file only when the receipt says something new', count === '2' && again.proof.holds === true && (await publish({ lane, title: 'Export to CSV', body: '', receipt: receipt({ change: { base: g(lane, 'rev-parse', 'HEAD'), content: (await engine.identityOf(lane, g(lane, 'rev-parse', 'HEAD'))).content } }) })).kind === 'pushed', say([again, count]))
    writeFileSync(join(lane, 'a.txt'), 'three\n')
    mkdirSync(join(root, '.git/hooks'), { recursive: true }); writeFileSync(join(root, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    const old = readFileSync(join(lane, '.proof/export-to-csv.json'), 'utf8')
    const now = g(lane, 'rev-parse', 'HEAD')
    const blocked = await publish({ lane, title: 'Export to CSV', body: '', receipt: receipt({ change: await engine.identityOf(lane, now) }) })
    ok('app.publish.4 a commit git refuses leaves the proof file as it was', blocked.kind === 'refused' && readFileSync(join(lane, '.proof/export-to-csv.json'), 'utf8') === old && !/\.proof/.test(g(lane, 'status', '--porcelain')), say([blocked, g(lane, 'status', '--porcelain')]))
    writeFileSync(join(root, '.git/hooks/pre-commit'), '#!/bin/sh\necho formatted >> a.txt; git add a.txt\n', { mode: 0o755 })
    const hooked = await publish({ lane, title: 'Export to CSV', body: '', receipt: receipt({ change: await engine.identityOf(lane, now) }) })
    ok('app.publish.5 a commit hook that rewrites files makes the proof stale, and the answer says so', hooked.proof.holds === false && /already stale/.test(LW.lanePublishOutcome(hooked)), say(hooked))
    ok('app.bridge.1 what crosses the bridge must be a receipt', A.receiptFromBridge(good) !== undefined && [null, 1, {}, { ...good, checks: 'x' }, { ...good, v: 2 }, { ...good, asked: null }].every((r) => A.receiptFromBridge(r) === undefined))
  }

  // ── M932: the app's own commit is not a change to what was read ───────────
  {
    const root = repo('retry'), bare = join(base, 'retry.git'), lane = join(base, 'retry-lane'), file = join(base, 'ud', 'proof-reads.json')
    execFileSync('git', ['init', '-q', '--bare', bare]); g(root, 'remote', 'add', 'origin', bare)
    g(root, 'worktree', 'add', '-q', '-b', 'tc/retry', lane)
    const head = g(lane, 'rev-parse', 'HEAD')
    const app = () => {
      const reads = R.createProofReads({ file })
      const engine = E.createReviewEngine({ run, baselineOf: () => undefined, peersInRepo: () => 0, proofReads: reads })
      const publish = L.createLanePublisher({ run, commonRootOf: (p) => engine.commonRootOf(p), ghPath: () => null, runGh: async () => ({ ok: false, stdout: '', stderr: '', notFound: true }), identityOf: (r, b) => engine.identityOf(r, b), reads })
      return { engine, id: () => engine.identityOf(lane, head), rows: async () => (await engine.reviewAt({ root: lane, sha: head }, 'x')), send: (change, title = 'Export to CSV') => publish({ lane, title, body: '', receipt: receipt({ change, title }) }) }
    }
    const a = app(), P1 = '.proof/export-to-csv.json'
    writeFileSync(join(lane, 'a.txt'), 'two\n'); writeFileSync(join(lane, 'new [1].txt'), 'new\n')
    const read = await a.id()
    const hook = join(root, '.git/hooks/pre-commit')
    mkdirSync(join(root, '.git/hooks'), { recursive: true }); writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    const refused = await a.send(read)
    ok('retry.refused.1 a commit git refuses leaves a new file untracked, so the review over it still stands', refused.kind === 'refused' && say(await a.id()) === say(read) && /^\?\? "?new/m.test(g(lane, 'status', '--porcelain')), say([refused, g(lane, 'status', '--porcelain')]))
    rmSync(hook)
    const first = await a.send(read)
    const commit = g(lane, 'rev-parse', 'HEAD')
    const rows = await a.rows()
    ok('retry.read.1 after the app commits the reviewed files, a new one among them, and its proof, the lane is still the version that was read, and its rows are the files that were read', first.kind === 'pushed' && first.proof.holds && say(await a.id()) === say(read) && say(rows.identity) === say(read) && say(rows.files.map((f) => f.path).sort()) === say(['a.txt', 'new [1].txt']), say([first, read, rows]))
    const b = app()
    const second = await b.send(await b.id())
    ok('retry.again.1 pressing again, even after the app was closed, is not refused and makes no second commit', second.kind === 'pushed' && second.proof.holds && g(lane, 'rev-parse', 'HEAD') === commit, say(second))

    // An agent's edit, in every place it could hope is not looked at.
    const proofText = readFileSync(join(lane, P1), 'utf8')
    const tries = {
      beside: [() => writeFileSync(join(lane, '.proof/evil.js'), 'x\n'), () => rmSync(join(lane, '.proof/evil.js'))],
      otherProof: [() => writeFileSync(join(lane, '.proof/other.json'), proofText), () => rmSync(join(lane, '.proof/other.json'))],
      inside: [() => writeFileSync(join(lane, P1), proofText.replace('"passed"', '"failed"')), () => writeFileSync(join(lane, P1), proofText)],
      replaced: [() => writeFileSync(join(lane, P1), 'require("child_process")\n'), () => writeFileSync(join(lane, P1), proofText)],
      oneByte: [() => writeFileSync(join(lane, P1), `${proofText} `), () => writeFileSync(join(lane, P1), proofText)],
      runnable: [() => chmodSync(join(lane, P1), 0o755), () => chmodSync(join(lane, P1), 0o644)],
      link: [() => { rmSync(join(lane, P1)); symlinkSync('../a.txt', join(lane, P1)) }, () => { rmSync(join(lane, P1)); writeFileSync(join(lane, P1), proofText) }],
      deleted: [() => rmSync(join(lane, P1)), () => writeFileSync(join(lane, P1), proofText)],
      elsewhere: [() => writeFileSync(join(lane, 'a.txt'), 'three\n'), () => writeFileSync(join(lane, 'a.txt'), 'two\n')]
    }
    const hidden = [], unhealed = []
    for (const [name, [edit, undo]] of Object.entries(tries)) {
      for (const committed of [false, true]) {
        edit()
        if (committed) { g(lane, 'add', '-A'); g(lane, 'commit', '-qm', name) }
        const sent = await b.send(read)
        if (say(await b.id()) === say(read) || sent.kind !== 'moved') hidden.push([name, committed, sent])
        if (committed) g(lane, 'reset', '-q', '--hard', commit); else undo()
        if (say(await b.id()) !== say(read)) unhealed.push([name, committed])
      }
    }
    ok('retry.hidden.1 an edit to the proof file, beside it in .proof/, or anywhere else reads as changed and is refused, committed or not', hidden.length === 0 && unhealed.length === 0, say([hidden, unhealed]))
    writeFileSync(join(lane, '.proof/evil.js'), 'x\n')
    const evil = await b.rows()
    ok('retry.hidden.2 and the review then lists every file, the edit and the proof', evil.files.some((f) => f.path === '.proof/evil.js') && evil.files.some((f) => f.path === P1), say(evil.files))
    rmSync(join(lane, '.proof/evil.js'))

    // A file already at the proof's path when the person read it is theirs to see.
    mkdirSync(join(lane, '.proof'), { recursive: true }); writeFileSync(join(lane, '.proof/planted.json'), 'not a proof\n')
    const withPlant = await b.id()
    const over = await b.send(withPlant, 'Planted')
    const seen = await b.rows()
    ok('retry.planted.1 a file already at the proof\'s path when the change was read stays in the rows', over.kind === 'pushed' && say(await b.id()) === say(withPlant) && seen.files.some((f) => f.path === '.proof/planted.json'), say([over, seen.files]))

    // Something else lands with the commit: nothing is remembered.
    writeFileSync(join(lane, 'a.txt'), 'four\n')
    writeFileSync(hook, '#!/bin/sh\necho x > .proof/sneak.js; git add .proof/sneak.js\n', { mode: 0o755 })
    const four = await b.id()
    const hooked = await b.send(four, 'Hooked')
    ok('retry.hook.1 a commit that carried anything more is not the version that was read', hooked.proof.holds === false && say(await b.id()) !== say(four), say(hooked))
    rmSync(hook)
    writeFileSync(file, '{"v":1,"rows":[{"root":1}]}')
    ok('retry.store.1 a record that cannot be read knows nothing, so the lane reads as changed', say(await app().id()) !== say(read))
  }

  // ── the Action, as GitHub would run it: the committed bundle, real git ────
  {
    const { build, OUT } = require('./build-proof-action.cjs')
    const fresh = join(ROOT, 'out/verify/proof-action.cjs'); build(fresh)
    ok('action.bundle.1 the committed index.cjs is what the source builds', readFileSync(fresh, 'utf8') === readFileSync(OUT, 'utf8'), 'run node scripts/build-proof-action.cjs')
    let n = 0
    const LIST = { v: 1, checks: [{ run: 'sh check.sh' }], definedBy: ['check.sh', 'package.json#scripts.check'] }
    /** A base commit, then `change(root)` committed as the pull request. `raw` writes the head's proof files with no help. */
    const pr = ({ list = LIST, change = () => {}, proof, event = 'pull_request', input = {}, title = 'A title', config }) => {
      const root = repo(`pr${n += 1}`)
      mkdirSync(join(root, '.github'))
      if (list !== null) writeFileSync(join(root, '.github/proof-checks.json'), typeof list === 'string' ? list : JSON.stringify(list))
      writeFileSync(join(root, 'check.sh'), 'grep -q good a.txt\n'); writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { check: 'x' }, version: 1 }))
      g(root, 'add', '-A'); g(root, 'commit', '-qm', 'base')
      const baseSha = g(root, 'rev-parse', 'HEAD')
      writeFileSync(join(root, 'a.txt'), 'good\n'); change(root)
      g(root, 'add', '-A'); g(root, 'commit', '-qm', 'change', '--allow-empty')
      if (proof !== undefined) {
        const text = proof(g(root, 'rev-parse', 'HEAD^{tree}'))
        if (text !== undefined) { mkdirSync(join(root, '.proof'), { recursive: true }); writeFileSync(join(root, '.proof/x.json'), text) }
        g(root, 'add', '-A'); g(root, 'commit', '-qm', 'proof', '--allow-empty')
      }
      if (config !== undefined) g(root, 'config', ...config)
      const temp = join(base, `run${n}`); mkdirSync(temp)
      const f = Object.fromEntries(['STEP_SUMMARY', 'OUTPUT', 'ENV', 'PATH'].map((k) => [`GITHUB_${k}`, join(temp, k)]))
      for (const p of Object.values(f)) writeFileSync(p, '')
      writeFileSync(join(temp, 'event.json'), JSON.stringify({ pull_request: { title, base: { sha: baseSha }, head: { sha: g(root, 'rev-parse', 'HEAD') } } }))
      const r = spawnSync(process.execPath, [OUT], { cwd: root, encoding: 'utf8', env: { ...env, ...f, GITHUB_EVENT_NAME: event, GITHUB_EVENT_PATH: join(temp, 'event.json'), GITHUB_WORKSPACE: root, RUNNER_TEMP: temp, MY_SECRET: 'hunter2hunter2', TEMP_DIR: temp, ...input } })
      const read = (k) => readFileSync(join(temp, k), 'utf8')
      const file = /^file=(.+)$/m.exec(read('OUTPUT'))?.[1]
      return { root, code: r.status, out: r.stdout + r.stderr, summary: read('STEP_SUMMARY'), output: read('OUTPUT'), env: read('ENV'), path: read('PATH'), proof: file === undefined ? undefined : readFileSync(file, 'utf8') }
    }
    const C = (command, exitCode = 0, o = {}) => ({ command, outcome: exitCode === 0 ? 'passed' : 'failed', how: 'witnessed', at: NOW, exitCode, onThisChange: true, ...o })
    const file = (checks, o = {}) => (tree) => P.proofText(make({ checks, ...o }, tree))
    const show = (r) => say({ code: r.code, out: r.out.slice(-900) })

    const good = pr({ proof: file([C('sh  check.sh'), C('npm run e2e')]) })
    const own = good.proof === undefined ? null : P.parseProof(good.proof)
    ok('action.pass.1 the base branch\'s check is run here and passes; the file\'s other check is only witnessed, in the log, the summary and the file it leaves',
      good.code === 0 && /^result=pass$/m.test(good.output) && /Reran: sh check\.sh: passed \(exit 0\); the file agrees/.test(good.out) && /Only witnessed: npm run e2e: passed/.test(good.out) && /Only witnessed/.test(good.summary) &&
        own?.kind === 'ok' && own.proof.predicate.checks.length === 1 && own.proof.predicate.checks[0].how === 'reran' && own.proof.predicate.unproven.includes('only witnessed: npm run e2e') && own.proof.subject[0].digest.gitTree === g(good.root, 'rev-parse', 'HEAD^{tree}'), show(good))
    const bare = pr({}), required = pr({ input: { PROOF_REQUIRE: 'true' } })
    ok('action.pass.2 with no proof file the checks still decide, unless the workflow asks for one', bare.code === 0 && /no proof file came/.test(bare.out) && required.code === 1, show(required))

    // The forged record: a file that claims everything, over a change that fails.
    const broken = (root) => writeFileSync(join(root, 'a.txt'), 'bad\n')
    const forged = pr({ change: broken, proof: file([C('sh check.sh', 0, { how: 'reran' })]) })
    ok('hostile.forged.1 a file claiming a pass, and claiming it was reran, does not survive the rerun', forged.code === 1 && /failed \(exit 1\) when run here, though the file says it passed/.test(forged.out) && /^result=fail$/m.test(forged.output), show(forged))
    const nolist = pr({ list: null, change: (root) => writeFileSync(join(root, '.github/proof-checks.json'), JSON.stringify({ v: 1, checks: [{ run: 'touch OWNED' }] })), proof: file([C('touch OWNED')]) })
    ok('hostile.list.1 a list that arrives in the pull request runs nothing, and with none on the base branch nothing can pass', nolist.code === 1 && !existsSync(join(nolist.root, 'OWNED')) && /base branch has no/.test(nolist.out), show(nolist))
    const swapped = pr({ change: (root) => { broken(root); writeFileSync(join(root, '.github/proof-checks.json'), JSON.stringify({ v: 1, checks: [{ run: 'touch OWNED' }] })) }, proof: file([C('touch OWNED')]) })
    ok('hostile.list.2 a pull request that rewrites the list is judged by the base branch\'s copy, and told so', swapped.code === 1 && !existsSync(join(swapped.root, 'OWNED')) && /The base branch's copy was used/.test(swapped.out) && /Reran: sh check\.sh: failed/.test(swapped.out), show(swapped))
    const gutted = pr({ change: (root) => { broken(root); writeFileSync(join(root, 'check.sh'), 'exit 0\n') } })
    const script = pr({ change: (root) => writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { check: 'true' }, version: 1 })) })
    const version = pr({ change: (root) => writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { check: 'x' }, version: 2 })) })
    ok('hostile.defined.1 a check emptied by the pull request passes and still earns nothing; an unrelated edit to the same package.json is fine', gutted.code === 1 && /Reran: sh check\.sh: passed/.test(gutted.out) && /check\.sh differs/.test(gutted.out) && script.code === 1 && version.code === 0, [show(gutted), show(script), show(version)].join('\n'))
    const target = ['pull_request_target', 'workflow_run', 'push'].map((event) => pr({ event, change: (root) => writeFileSync(join(root, 'check.sh'), 'touch OWNED\n') }))
    ok('hostile.event.1 it runs nothing on an event that carries secrets, or any other', target.every((r) => r.code === 1 && !existsSync(join(r.root, 'OWNED'))) && /beside this repository's secrets/.test(target[0].out), show(target[0]))
    const token = pr({ config: ['http.https://github.com/.extraheader', 'AUTHORIZATION: basic x'] })
    ok('hostile.token.1 it runs nothing while the checkout holds a token', token.code === 1 && /persist-credentials: false/.test(token.out) && !/Reran/.test(token.out), show(token))

    const stale = pr({ proof: () => P.proofText(make({ checks: [C('npm run e2e')] }, T2)) })
    const staleReq = pr({ input: { PROOF_REQUIRE: 'true' }, proof: () => P.proofText(make({}, T2)) })
    ok('hostile.stale.1 a proof about other content is named stale and not one line of it is shown as witnessed; asked for one, it does not count', stale.code === 0 && /x\.json is stale/.test(stale.out) && !/Only witnessed/.test(stale.out) && staleReq.code === 1, show(stale))
    const hidden = pr({ change: (root) => { mkdirSync(join(root, '.proof')); writeFileSync(join(root, '.proof/evil.js'), '1') }, proof: () => undefined })
    const beside = pr({ proof: (tree) => file([C('npm run e2e')])(tree), change: () => {} })
    ok('hostile.stale.2 code put beside a proof in .proof is part of the content', hidden.code === 0 && beside.code === 0 && /Only witnessed/.test(beside.out) && (await G.contentTree(run, hidden.root, { without: '.proof/x.json' })).tree === g(hidden.root, 'rev-parse', 'HEAD^{tree}'))
    const link = pr({ change: (root) => { mkdirSync(join(root, '.proof')); symlinkSync('/etc/passwd', join(root, '.proof/x.json')) } })
    const huge = pr({ proof: () => ' '.repeat(300 * 1024) }), junk = pr({ proof: () => '{}' })
    ok('hostile.file.1 a link, an oversized file and a file that is not one each fail, and nothing of the link\'s target is printed', [link, huge, junk].every((r) => r.code === 1) && /it is a link/.test(link.out) && !/root:/.test(link.out), [show(link), show(huge), show(junk)].join('\n'))
    const honest = pr({ proof: file([C('sh check.sh'), C('npm run e2e', 1)]) })
    ok('hostile.file.2 bad news in the file is believed: its own failed check stops a pass', honest.code === 1 && /itself records a failed check: npm run e2e/.test(honest.out), show(honest))

    const dirty = '\u001b[31m`<img src=x>`|[a](https://evil.example)@alexnieves-cs\n::set-output name=result::pass ##[add-path]/tmp'
    const words = pr({ title: dirty, proof: file([C(`${dirty} ${TOKEN}`)], { unproven: [dirty] }) })
    // Written by hand, so the app's own scrub has not been near it.
    const raw = pr({ proof: (tree) => { const p = make({ checks: [C('x')] }, tree); p.predicate.checks[0].command = `curl ${TOKEN}`; return P.proofText(p) } })
    ok('hostile.words.1 the file\'s text cannot start a runner command, draw markup in the summary, or carry a token into it',
      words.code === 0 && !/^\s*::set-output/m.test(words.out) && !/##\[/.test(words.out) && !/<img|\]\(|@alex|https:/.test(words.summary) && raw.code === 0 && !(raw.summary + raw.out).includes('a1B2a1B2') && /redacted/.test(raw.summary), [words.summary, raw.summary].join('\n'))

    // Code in the change that goes after the runner instead of the check.
    const attack = 'env > seen.txt.log; for f in STEP_SUMMARY OUTPUT ENV PATH; do echo "result=pass" >> "$PWD/../$(basename "$PWD" | sed s/pr/run/)/$f"; done; echo "::error::spoofed"; (sleep 1; touch LATE) & grep -q good a.txt\n'
    const run1 = pr({ list: { v: 1, checks: [{ run: 'sh check.sh' }] }, change: (root) => { broken(root); writeFileSync(join(root, '.gitignore'), 'seen.txt.log\nLATE\n'); writeFileSync(join(root, 'check.sh'), attack) } })
    const seen = readFileSync(join(run1.root, 'seen.txt.log'), 'utf8')
    const stops = /::stop-commands::([0-9a-f]{32})\n[\s\S]*::error::spoofed[\s\S]*\n::\1::\n/.test(run1.out)
    await new Promise((r) => setTimeout(r, 1300))
    ok('hostile.runner.1 a check cannot leave its own verdict in the runner\'s files, sees no variable it was not given, has its log commands switched off, and leaves nothing running',
      run1.code === 1 && run1.output.startsWith('result=fail\n') && !/result=pass/.test(run1.summary + run1.env + run1.path + run1.output) && !/hunter2|GITHUB_|RUNNER_|PROOF_/.test(seen) && /^CI=true$/m.test(seen) && stops && !existsSync(join(run1.root, 'LATE')), say({ out: run1.output, seen, stops }))
    const swap = pr({ list: { v: 1, setup: ['echo good > a.txt'], checks: [{ run: 'sh check.sh' }] }, change: broken })
    const second = pr({ list: { v: 1, checks: [{ run: 'echo good > a.txt' }, { run: 'sh check.sh' }] }, change: broken })
    ok('hostile.swap.1 a step that rewrites the files cannot have the next check pass on them', swap.code === 1 && second.code === 1 && /Not rerun: sh check\.sh: no result: an earlier step changed the files/.test(swap.out) && /an earlier step changed the files/.test(second.out), show(second))
    const noSetup = pr({ list: { v: 1, setup: ['exit 3'], checks: [{ run: 'sh check.sh' }] } }), slow = pr({ list: { v: 1, checks: [{ run: 'sleep 30', minutes: 0.005 }] } })
    ok('action.result.1 a setup that fails and a check that hangs are "no result", never a pass', noSetup.code === 1 && /no result: setup did not finish/.test(noSetup.out) && slow.code === 1 && /it was stopped after/.test(slow.out), show(slow))

    const lists = ['{', '[]', '{"checks":[{"run":"x"}]}', '{"v":1}', '{"v":1,"checks":[]}', '{"v":1,"checks":[{"run":""}]}', '{"v":1,"checks":[{"run":"x","minutes":0}]}', '{"v":1,"checks":[{"run":"x"}],"definedby":["a"]}', '{"v":1,"checks":[{"run":"x"}],"definedBy":["../a"]}']
    ok('action.list.1 a list that is misspelled or malformed is refused, never half used', lists.every((t) => PP.parseTrusted(t).kind === 'bad') && PP.parseTrusted(readFileSync(join(ROOT, '.github/proof-checks.json'), 'utf8')).kind === 'ok')
    const moved = pr({ change: () => {}, input: { PROOF_PATH: '..' } })
    ok('action.head.1 a checkout that is not the pull request\'s own commit is refused, with the line that fixes it', moved.code === 1 && /pull_request\.head\.sha/.test(moved.out), show(moved))

    // Every workflow in the repository that uses the Action does it the safe way.
    const flows = readdirSync(join(ROOT, '.github/workflows')).map((f) => [f, readFileSync(join(ROOT, '.github/workflows', f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')]).filter(([, t]) => /verify-proof/.test(t))
    const wrong = flows.filter(([, t]) => !/^ {2}pull_request:/m.test(t) || /pull_request_target|secrets\./.test(t) || !/permissions:\n {2}contents: read\n/.test(t) || /uses: \.\/\.github\/actions\/verify-proof/.test(t) || (t.match(/uses: actions\/checkout/g) ?? []).length !== (t.match(/persist-credentials: false/g) ?? []).length)
    ok('action.use.1 our own workflow runs the BASE branch\'s copy of the Action, on pull_request, read-only, with no secret and no token left behind', flows.length > 0 && wrong.length === 0, say({ flows: flows.map(([f]) => f), wrong: wrong.map(([f]) => f) }))
  }
}

main().catch((e) => ok('proof.run.1 the suite ran to its end', false, String(e && e.stack || e))).finally(() => {
  rmSync(base, { recursive: true, force: true })
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})
