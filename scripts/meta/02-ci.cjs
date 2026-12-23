/* verify:meta, part: the workflows, and that every suite runs.
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { join } = require('node:path')

module.exports = ({ ROOT, read, ok, pkg, README }) => {
// 16. CI exists, and the README says so.
//
// Both halves matter and neither implies the other. A workflow nobody can see
// is a workflow nobody trusts — the badge IS the deliverable for a reader — and
// a badge with no workflow behind it is a broken image making a false claim.
//
// The /npm run verify/ test runs against COMMENT-STRIPPED text, the same
// shape README_PROSE already uses: the workflow's own explanatory comments
// mention "npm run verify" too, so testing the raw file cannot tell a real
// `run:` step apart from a comment describing one that used to exist. Strip
// lines rather than parse YAML — a `#` inside a quoted string would drop that
// line too, but the failure direction is safe: it fails loudly instead of
// passing on a step that isn't really there.
{
  const workflow = read('.github/workflows/verify.yml')
  const workflowCode = (workflow ?? '')
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .join('\n')
  const badged = README.includes('workflows/verify.yml/badge.svg')
  // M727. Pull requests run `npm run check` (plain tier and build); the whole
  // harness runs nightly in verify-full.yml. Both halves are asserted, so the
  // Electron tier cannot quietly stop running anywhere.
  const full = (read('.github/workflows/verify-full.yml') ?? '').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')
  const check = /TC_VERIFY_FAST=1 node scripts\/verify-all\.cjs/.test(String(pkg.scripts.check || ''))
  ok('16 CI runs check on every pull request and the full verify nightly, and the README carries its badge',
    workflow !== null && /npm run check/.test(workflowCode) && check && /npm run verify/.test(full) && /schedule:/.test(full) && badged,
    `workflow=${workflow !== null} check=${check} full=${/npm run verify/.test(full)} badge=${badged}`)
}

// M761 — branches.1. TWO LONG-LIVED BRANCHES: dev takes the pull requests,
// main is what ships. Pushes to dev must still run the PR check, and the
// nightly full harness must check out dev (a schedule always starts on the
// default branch, which is main until Alex flips it, and main only moves on a
// dev merge, so a night on main would test yesterday's release, not today's
// work). Dependabot's updates are day-to-day work and target dev too.
{
  const strip = (t) => (t ?? '').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')
  const pr = strip(read('.github/workflows/verify.yml'))
  const full = strip(read('.github/workflows/verify-full.yml'))
  const bot = strip(read('.github/dependabot.yml'))
  const onDev = /branches:\s*\[[^\]]*\bdev\b[^\]]*\]/.test(pr)
  const nightDev = /ref:[^\n]*'schedule'[^\n]*'dev'/.test(full)
  const botDev = (bot.match(/target-branch:\s*dev/g) || []).length === (bot.match(/package-ecosystem:/g) || []).length && /package-ecosystem:/.test(bot)
  ok('branches.1 pushes to dev run the PR check, the nightly harness checks out dev, Dependabot targets dev',
    onDev && nightDev && botDev, JSON.stringify({ onDev, nightDev, botDev }))
}

// M801 — push-red.1. A RED MAC CHECK ON DEV FILES ITSELF. Since M806 a pull
// request's check runs on Linux, so the push to dev is the first time the
// plain tier meets macOS, and nobody is waiting on that run. Three things keep
// the report honest and each one fails silently if it goes: the suites' step
// runs under `shell: bash` (the default shell has no pipefail, so `| tee`
// would turn every red run green), the report job is gated to a push to dev
// (on a pull request it would open issues from a fork's failures), and it
// calls the reporter with `--kind push` (without it a red push rewrites, and
// a green push closes, the NIGHT's issue).
{
  const flow = (read('.github/workflows/verify.yml') ?? '').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')
  const step = flow.match(/- name: Plain-node suites and the build\n([\s\S]*?)\n      - /)?.[1] ?? ''
  const piped = /shell: bash/.test(step) && /npm run check 2>&1 \| tee verify\.log/.test(step)
  const report = flow.split(/\n  report:\n/)[1] ?? ''
  const gated = /github\.event_name == 'push' && github\.ref == 'refs\/heads\/dev'/.test(report.split('steps:')[0])
  const scoped = /issues: write/.test(report) && !/issues: write/.test(flow.split(/\n  report:\n/)[0])
  const kind = /nightly-red\.cjs --kind push /.test(report)
  const night = (read('.github/workflows/verify-full.yml') ?? '')
  const nightAlone = /nightly-red\.cjs --log/.test(night) && !/--kind/.test(night)
  ok('push-red.1 a red Mac check on a push to dev opens its own issue: the log is piped under pipefail, the report is gated to dev pushes with issues:write on that job alone, and it never touches the night\'s issue',
    piped && gated && scoped && kind && nightAlone, JSON.stringify({ piped, gated, scoped, kind, nightAlone }))
}

// M900 — soak-red.1. A RED SCHEDULED SOAK FILES ITSELF TOO, and the same
// three things fail silently: a report job that is not gated to the schedule
// opens issues from somebody's dispatched run, one called without `--kind
// soak` rewrites and closes the NIGHT's issue, and a reporter whose self-test
// reads a file the sparse checkout left out fails before it reports anything,
// in a job nobody looks at. The self-test reads scripts/soak.cjs (red.17), so
// every workflow that runs it has to check that file out.
{
  const strip = (f) => (read(f) ?? '').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')
  const flow = strip('.github/workflows/soak.yml')
  const report = flow.split(/\n  report:\n/)[1] ?? ''
  const gated = /github\.event_name == 'schedule' \|\| inputs\.report_test == 'red' \|\| inputs\.report_test == 'green'/.test(report.split('steps:')[0]) && /needs: soak/.test(report)
  const scoped = /issues: write/.test(report) && !/issues: write/.test(flow.split(/\n  report:\n/)[0])
  const kind = /nightly-red\.cjs --kind soak --result "\$SOAK_RESULT" --log soak-out\/summary\.md/.test(report)
  const sparse = ['.github/workflows/soak.yml', '.github/workflows/verify.yml', '.github/workflows/verify-full.yml'].filter((f) => !/\n\s+\/scripts\/soak\.cjs\n/.test(strip(f)))
  let kinds = null
  try { kinds = require(join(ROOT, '.github', 'scripts', 'nightly-red.cjs')).KINDS } catch { kinds = null }
  const own = Boolean(kinds && kinds.soak && kinds.soak.label === 'soak-red' && /'soak-red':/.test(read('.github/scripts/lib/github.cjs') ?? ''))
  ok('soak-red.1 a red scheduled soak opens its own issue: the report is gated to the schedule with issues:write on that job alone, it is called with --kind soak under a label of its own, and every report job checks out the soak script its self-test reads',
    gated && scoped && kind && sparse.length === 0 && own, JSON.stringify({ gated, scoped, kind, sparse, own }))
}

// M900 — handcheck.runner.1. THE WEEKLY OWED-CHECK JOB DOES NOT CRY WOLF.
// Its first scheduled run was red on two arms that said nothing about the
// app: `codex exec` waited on the open stdin pipe execFile gives a child
// until the arm's timeout (so it was neither a pass nor the "not signed in"
// skip), and perf:stage1 judged a hosted runner's paravirtual GPU against a
// 16.7 ms frame limit. Each fix is one line that a tidy-up would remove.
{
  const hc = read('scripts/handcheck.cjs') ?? ''
  const steps = read('scripts/handcheck-steps.cjs') ?? ''
  const perf = read('scripts/perf-stage1.cjs') ?? ''
  const stdin = /const run = [\s\S]{0,700}child\.stdin\?\.end\(\)/.test(hc)
  const judged = /Overall: not measured[\s\S]{0,120}skip: true/.test(steps)
  const virtual = /const isSoftware = [^\n]*paravirtual/.test(perf)
  ok('handcheck.runner.1 a hand-check command gets a closed stdin, the perf arm is a skip when nothing was judged, and a paravirtual GPU is not timed against the frame limit',
    stdin && judged && virtual, JSON.stringify({ stdin, judged, virtual }))
}

// M801 — conflict.1. NO TRACKED FILE CARRIES A MERGE-CONFLICT MARKER. A lane
// that merges dev into its branch by hand can commit a file with the markers
// still in it, and in Markdown that is silent: nothing parses the ledger, so
// `<<<<<<< HEAD` shipped inside the 6.5.0 tree (#209) and was found by eye a
// day later. In code the same slip is a syntax error someone sees; in a doc it
// is two copies of a paragraph and a row of angle brackets. `git grep -I`
// skips binaries; the opening and closing markers are matched (seven of the
// character then a space or the line's end), never the `=======` middle,
// which is also a Markdown heading underline.
{
  const { execFileSync } = require('node:child_process')
  let hits = null
  try {
    hits = execFileSync('git', ['grep', '-nIE', '^(<<<<<<<|>>>>>>>)( |$)', '--', '.'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\n').filter(Boolean)
  } catch (e) {
    // git grep exits 1 when nothing matches, which is the green case.
    hits = e.status === 1 ? [] : null
  }
  ok('conflict.1 no tracked text file carries a merge-conflict marker', hits !== null && hits.length === 0,
    hits === null ? 'git grep could not run' : hits.slice(0, 5).map((h) => h.slice(0, 80)).join(' | '))
}

// M885 (IN5) — train.1. THE RELEASE TRAIN'S SHAPE. release-train.yml is the one
// door from dev to main: dispatch only (a push trigger would open release
// pull requests on its own), the candidate sha checked as a full sha before
// any step uses it and checked to be ON dev, and the script that holds the
// gate (verify-full and a real soak green on exactly that sha) run against it.
// The job may write contents and pull requests and read actions, nothing more.
// verify:release-train tests the gate and the body.
{
  const strip = (t) => (t ?? '').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')
  const wf = strip(read('.github/workflows/release-train.yml'))
  const dispatchOnly = /^on:\s*\n\s+workflow_dispatch:/m.test(wf) && !/^\s+(push|pull_request|schedule):/m.test(wf)
  const shaChecked = /\^\[0-9a-f\]\{40\}\$/.test(wf)
  const onDev = /merge-base --is-ancestor[^\n]*origin\/dev/.test(wf)
  const runsScript = /node scripts\/release-train\.cjs "\$\{\{ steps\.sha\.outputs\.sha \}\}"/.test(wf)
  const perms = /^permissions: \{\}/m.test(wf) && /contents: write/.test(wf) && /pull-requests: write/.test(wf) && /actions: read/.test(wf)
  ok('train.1 the release train is dispatch-only, checks its sha is a full sha on dev, runs the gate script on it, and holds only the permissions it needs',
    dispatchOnly && shaChecked && onDev && runsScript && perms, JSON.stringify({ dispatchOnly, shaChecked, onDev, runsScript, perms }))
}

// M877 (FB5) — feedback.1. THE FEEDBACK DIGEST'S SHAPE. Weekly and by hand,
// never on an issue event (issue text is anyone's, and this job can push);
// it checks out dev, runs the script's self-test before writing, validates a
// dispatched week before it reaches a command line, and pushes only its own
// feedback/<week> branch, never dev.
{
  const strip = (t) => (t ?? '').split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')
  const wf = strip(read('.github/workflows/feedback-digest.yml'))
  const onBlock = (wf.match(/^on:\s*\n((?:[ \t]+.*\n|\s*\n)*)/m) || ['', ''])[1]
  const triggers = /^\s+schedule:/m.test(onBlock) && /workflow_dispatch:/.test(onBlock) && !/^\s+(issues|issue_comment|push|pull_request(_target)?):/m.test(onBlock)
  const selfTest = /feedback-digest\.cjs --self-test/.test(wf)
  const weekChecked = /\^\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}\$/.test(wf)
  const ownBranch = /branch="feedback\/\$WEEK_ID"/.test(wf) && !/push[^\n]*\bdev\b/.test(wf)
  const perms = /^permissions: \{\}/m.test(wf) && /contents: write/.test(wf) && /issues: read/.test(wf) && /pull-requests: write/.test(wf)
  ok('feedback.1 the feedback digest runs weekly or by hand, never on issue events, self-tests first, checks a dispatched week, and pushes only its own branch',
    triggers && selfTest && weekChecked && ownBranch && perms, JSON.stringify({ triggers, selfTest, weekChecked, ownBranch, perms }))
}

// 17. CONTRIBUTING exists and names the one thing a contributor must do, as a
// COMMAND rather than a passing mention. A substring test anywhere in the file
// is satisfied by a sentence that merely talks about verification; requiring
// the phrase to open a line is what tells a newcomer this is something they
// can actually run, not decoration — this repository has no test runner and
// no linter, so a newcomer has no way to guess that `npm run verify` is the
// entire gate.
{
  const contributing = read('CONTRIBUTING.md') ?? ''
  const commandLine = contributing
    .split('\n')
    .some((l) => l.trim().startsWith('npm run verify'))
  ok('17 CONTRIBUTING names the verify command',
    commandLine, contributing ? `${contributing.length} bytes` : 'absent')
}

// 18. SECURITY exists and is honest about what this app IS, AND names where to
// report. Terminal Canvas spawns arbitrary local commands with the user's own
// login environment — that is the product, not a vulnerability — and a
// security policy that does not say so invites reports about the feature
// while burying real ones. Length-plus-keyword alone is a file-exists check
// wearing a disguise: trim the reporting channel out of SECURITY.md later and
// it still passes on size and the word "arbitrary", leaving a reporter with
// nowhere to go and nothing red anywhere. The path fragment, not the whole
// URL, is what is asserted — a future move between `/new` and the advisories
// index should not fail this check for a reason that has nothing to do with
// whether a channel is named at all.
{
  const text = read('SECURITY.md') ?? ''
  ok('18 SECURITY exists and states the threat posture',
    text.length > 300 && /arbitrary/i.test(text) && /security\/advisories/.test(text),
    text ? `${text.length} bytes` : 'absent')
}

// 19. Every verify suite RUNS.
//
// This check used to re-derive the suite list and compare it against
// package.json's hand-written `verify` chain, because a suite added as a
// script and never added to that chain ran nowhere, silently, forever — the
// same stale-by-omission failure check 14 guards for the IPC diagram, and the
// shape .github/workflows/verify.yml deliberately refuses.
//
// M237 removed the copy rather than keep policing it: scripts/verify-all.cjs
// DERIVES the list off package.json, so there is no second list left to drift
// out of step. Three things still need pinning, and each of them fails
// silently:
//
//   - HAND_RUN is EXACTLY those two names. It is now the only way a suite can
//     be excluded from the gate, which makes it the place the old
//     stale-by-omission failure would reappear: a third name added here to
//     quiet a red suite would remove it from the gate permanently, and every
//     other check in this file would still pass. Pinned by name, so growing it
//     is a decision somebody has to come here and make.
//   - every part an AGGREGATE names is itself derived. `verify:panels` is a
//     chain of `npm run verify:panels:<part>`; a part named there but never
//     declared as a script, or renamed on one side only, runs nowhere.
//   - nothing sits in the fallback tier unnoticed. `tierOf` sends an
//     unrecognised command shape to the SERIAL tier so it still runs; that is
//     the safe default, and it is also how a suite could silently stop being
//     parallel — or, worse, how a genuinely broken script line could look fine.
//   - `verify` still points AT the runner. Edited back to anything else, the
//     whole harness goes with it and every other check here would still pass.
//
// verify:packaged stays excluded BY NAME (in the runner's HAND_RUN, read from
// there rather than restated here — it rebuilds native modules and is a
// pre-release gate a person runs). verify:visual, the second exclusion, was
// deleted in M727 with the screenshot goldens. Requiring a sibling script is the pattern handcheck.1
// below already uses.
{
  const runner = require(join(ROOT, 'scripts', 'verify-all.cjs'))
  const derived = runner.suites()
  const run = new Set(derived.map((s) => s.name))
  const declared = Object.keys(pkg.scripts).filter((k) => k.startsWith('verify:'))
  const aggregates = declared.filter((k) => runner.isAggregate(pkg.scripts[k]))
  // Not "is every declared suite derived" — tierOf's fallback means every one
  // of them is, so such a clause could never go red and would be decoration.
  const handRunDrift = runner.HAND_RUN.slice().sort().join(',') !== 'verify:packaged'
  const aggregateParts = aggregates.flatMap((k) =>
    [...String(pkg.scripts[k]).matchAll(/npm run (verify:[\w:-]+)/g)].map((m) => m[1]))
  const orphanParts = aggregateParts.filter((k) => !run.has(k))
  const unclassified = derived.filter((s) => s.tier === 'unclassified').map((s) => s.name)
  const wired = /node scripts\/verify-all\.cjs/.test(String(pkg.scripts.verify || ''))
  // M1051. A suite file runs because it exists. NOT_SUITES is the new way out of
  // the gate, so it is pinned by name like HAND_RUN; and every verify-*.cjs on
  // disk must be reached by a suite's command, a declared one or a found one.
  const { readdirSync } = require('node:fs')
  const notSuitesDrift = runner.NOT_SUITES.slice().sort().join(',') !== 'verify-all.cjs,verify-socket.cjs'
  const bodies = derived.map((s) => s.body).concat(runner.HAND_RUN.map((k) => pkg.scripts[k])).join('\n')
  // .js and .mjs too: the runner finds .cjs only, so a suite spelled any other way
  // would sit there unrun.
  const unrun = readdirSync(join(ROOT, 'scripts')).filter((f) => /^verify-.*\.[cm]?[jt]s$/.test(f) && !runner.NOT_SUITES.includes(f))
    .filter((f) => !bodies.split(/\s+/).includes(`scripts/${f}`))
  ok('19 every verify suite is run by the derived runner, declared in package.json or found on disk, the one hand-run exclusion is verify:packaged, and every aggregate part is declared',
    derived.length > 10 && !handRunDrift && !notSuitesDrift && unrun.length === 0 && orphanParts.length === 0 &&
      unclassified.length === 0 && wired,
    JSON.stringify({ derived: derived.length, handRunDrift, orphanParts, unclassified,
      wired, handRun: runner.HAND_RUN, notSuitesDrift, unrun, aggregates }))

  // suite-found.1. The finding itself, over a made-up folder: today's tree may
  // hold no undeclared suite, and then nothing above would notice it breaking.
  const texts = { 'verify-a.cjs': '', 'verify-a-b.cjs': "'use strict'\n// suite: electron\n", 'verify-c.cjs': '// suite: electron-node', 'verify-d.cjs': '', 'verify-socket.cjs': '', 'other.cjs': '' }
  const find = (scripts, files = texts) => runner.discovered(scripts, Object.keys(files), (f) => files[f]).map((s) => `${s.name}=${s.tier}`).join(' ')
  const refuses = (scripts, files) => { try { find(scripts, files); return false } catch { return true } }
  const got = find({ 'verify:dee': 'node scripts/verify-d.cjs' })
  const prefix = find({ 'verify:a-b': 'node scripts/verify-a-b.cjs' })
  const clash = refuses({ 'verify:a': 'node scripts/else.cjs' }, { 'verify-a.cjs': '' })
  // Near misses are refused too. Read as plain node they would run an Electron
  // suite in the wrong place and nobody would know why it failed.
  const near = ['// suite: chrome', '   // suite: electron', '/* suite: electron */', '// Suite: electron', '   suite: electron', '// suite: electron\n// suite: plain']
  const badWord = near.every((text) => refuses({}, { 'verify-a.cjs': text }))
  // A mention outside the verify: scripts is not a run.
  const elsewhere = find({ smoke: 'node scripts/verify-a.cjs' }, { 'verify-a.cjs': '' }) === 'verify:a=plain'
  // Far down a long header still counts: house style opens with an essay.
  const deep = find({}, { 'verify-a.cjs': '\n'.repeat(60) + '// suite: electron\n' }) === 'verify:a=electron'
  ok('suite-found.1 a verify-*.cjs nobody declared runs under its file name in the tier it states, a declared one is not run twice, and a taken name, an unknown runtime or a near-miss marker is an error',
    got === 'verify:a-b=electron verify:a=plain verify:c=electron' && prefix === 'verify:a=plain verify:c=electron verify:d=plain' && clash && badWord && elsewhere && deep,
    JSON.stringify({ got, prefix, clash, badWord, elsewhere, deep }))
}
}
