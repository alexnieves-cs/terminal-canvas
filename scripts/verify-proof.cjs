/* Run with: node scripts/verify-proof.cjs
   M930–M931. The proof file, `tc verify` / `tc proof`, and the GitHub Action.
   Each check guards a proof that would LIE with nothing red: green about other
   content, a forged pass counted, a command from a pull request run. Real git
   in a temp folder, the real CLI bundle, no network. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, symlinkSync, readdirSync } = require('node:fs')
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
}

main().catch((e) => ok('proof.run.1 the suite ran to its end', false, String(e && e.stack || e))).finally(() => {
  rmSync(base, { recursive: true, force: true })
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})
