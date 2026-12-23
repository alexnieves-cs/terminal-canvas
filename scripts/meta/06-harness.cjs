/* verify:meta, part: the panels parts, the hand checks and the runner's knobs.
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')

module.exports = ({ ROOT, read, stripComments, ok, pkg }) => {
// panels-split.1 / panels-split.2 (M135). `verify:panels` was one 19,813-line
// file with 357 checks and a 600 s watchdog it had outgrown three times; the
// M130 note said the fourth raise must be a split. The split is a HARNESS
// (`scripts/panels-harness.cjs`) plus parts (`scripts/verify-panels-*.cjs`),
// and two facts about it fail silently: a part whose watchdog is a number
// nobody measured (the old constant, copied) is the un-split file's problem
// wearing five names; and a check id that fell out in the move is a check
// that stopped running with no red anywhere — its citations in CLAUDE.md and
// docs/load-bearing.md keep reading as evidence. So the parts' id SET is
// compared against the old file's at `pre-v7-run`, read from git, never from
// a stored list that would itself go stale.
//
// The baseline is named by its COMMIT, not by the tag. The tag was never
// pushed to GitHub, so on the runner the lookup failed for a reason that was
// not the code's and the check sat red on every run, which hides every red
// behind it. A sha needs no ref to travel, only history: the workflow checks
// out with `fetch-depth: 0`.
{
  const PRE_V7_RUN = '328e087f53fa56594a4975a83cad326e1e8b2695'
  const { readdirSync } = require('node:fs')
  const { execFileSync } = require('node:child_process')
  const scripts = readdirSync(join(ROOT, 'scripts'))
  const parts = scripts.filter((f) => /^verify-panels-[a-z]+\.cjs$/.test(f)).sort()
  const oldFileGone = !existsSync(join(ROOT, 'scripts', 'verify-panels.cjs'))
  const harnessExists = existsSync(join(ROOT, 'scripts', 'panels-harness.cjs'))
  const chain = String((pkg.scripts || {})['verify:panels'] || '')
  const partProblems = []
  for (const f of parts) {
    const text = read(join('scripts', f))
    if (!/require\('\.\/panels-harness\.cjs'\)/.test(text)) partProblems.push(`${f}: does not require the harness`)
    const wd = text.match(/const WATCHDOG_MS = (\d+)\s*\/\/ measured ([^\n]+)/)
    if (!wd) partProblems.push(`${f}: no numeric WATCHDOG_MS with a "// measured" comment`)
    else if (!/\d{4}-\d{2}-\d{2}/.test(wd[2]) || !/\d+\s*s.*\d+\s*s/.test(wd[2])) partProblems.push(`${f}: the measured comment lacks a date and two figures`)
    if (!chain.includes('npm run verify:panels:' + f.replace(/^verify-panels-|\.cjs$/g, ''))) partProblems.push(`${f}: not in the verify:panels chain`)
  }
  ok('panels-split.1 verify-panels.cjs is gone, every scripts/verify-panels-*.cjs requires the harness, carries a measured numeric watchdog, and is in the verify:panels chain',
    oldFileGone && harnessExists && parts.length >= 2 && partProblems.length === 0,
    JSON.stringify({ oldFileGone, harnessExists, parts, partProblems }))

  const idsOf = (text) => {
    const out = new Set()
    const re = /^\s*ok\((?:'((?:[^'\\]|\\.)*)'|`([^`]*)`)/gm
    let m
    while ((m = re.exec(text))) {
      const label = (m[1] !== undefined ? m[1] : m[2]).replace(/\\'/g, "'")
      out.add(label.split(' ')[0])
    }
    return out
  }
  let oldIds = new Set()
  let gitErr = null
  try {
    oldIds = idsOf(execFileSync('git', ['show', `${PRE_V7_RUN}:scripts/verify-panels.cjs`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))
  } catch (e) { gitErr = String(e && e.message || e).split('\n')[0] }
  const newIds = new Set()
  for (const f of parts) for (const id of idsOf(read(join('scripts', f)) || '')) newIds.add(id)
  // RETIRED: ids whose FEATURE was deleted on purpose, so the check went with
  // it — not lost in a move. Each entry names the milestone that removed it;
  // an id lands here only with its feature, never to quiet a lost check.
  const RETIRED = new Set([
    'jira-comment.1', // M683: the Jira panel was removed (docs/streams/cut-list.md)
  ])
  const lost = [...oldIds].filter((id) => !newIds.has(id) && !RETIRED.has(id))
  // The parser sees a literal first argument only (222 of the 357 `ok(` calls
  // at pre-v7-run; the rest take a variable, `IDS[0]` and its siblings, whose
  // ids are pinned by those blocks' own `IDS` arrays moving with them). The
  // same parser reads both sides, so the comparison is exact for what it sees.
  ok('panels-split.2 the parts hold every check id the old file held at pre-v7-run — nothing lost in the move',
    gitErr === null && oldIds.size > 200 && lost.length === 0,
    JSON.stringify({ gitErr, old: oldIds.size, now: newIds.size, lost: lost.slice(0, 20) }))
}

// handcheck.1 (M136). The eleven owed hand checks from the M126–M133 act live in
// ONE source, `scripts/handcheck-steps.cjs`: the automated arms `npm run
// handcheck` runs, and the human steps it prints. The manual-only block at the
// end of docs/load-bearing.md must carry every HAND step's title verbatim, so
// the list a person reads and the list the script prints cannot drift apart —
// two lists of "what a green verify is silent on" that disagree are the same
// silence wearing two faces. And `handcheck` is NOT in the verify chain: it
// reaches the real machine (a real `claude`, the real Trash, a real ~/.claude
// under a fence), the same reason verify:packaged stays out.
{
  let steps = null
  let loadErr = null
  try { steps = require(join(ROOT, 'scripts', 'handcheck-steps.cjs')).STEPS } catch (e) { loadErr = String(e && e.message || e).split('\n')[0] }
  const lb = read('docs/load-bearing.md') || ''
  const manualBlock = lb.slice(lb.lastIndexOf('**The manual-only list, re-read entire'))
  const hand = Array.isArray(steps) ? steps.filter((s) => s.arm === 'hand') : []
  const auto = Array.isArray(steps) ? steps.filter((s) => s.arm === 'auto') : []
  const missing = hand.filter((s) => !manualBlock.includes(s.title)).map((s) => s.n)
  const chain = String(pkg.scripts.verify || '')
  // M723: every owed check now lives here, each in a group (runner, cli, person). The
  // count is pinned HERE and nowhere in prose (verify:meta 23's rule).
  const GROUPS = ['runner', 'cli', 'person']
  const numbers = Array.isArray(steps) ? steps.map((s) => s.n) : []
  ok('handcheck.1 scripts/handcheck-steps.cjs holds the twenty-eight owed checks numbered 1 to 28, each in a group (runner, cli or person, and every hand step is a person\'s), every HAND title is in the manual-only block, every step has an arm, and handcheck is a script outside the verify chain',
    loadErr === null && Array.isArray(steps) && steps.length === 28 && hand.length + auto.length === 28 &&
      numbers.every((n, i) => n === i + 1) && steps.every((s) => GROUPS.includes(s.group)) && hand.every((s) => s.group === 'person') &&
      hand.every((s) => Array.isArray(s.steps) && s.steps.length >= 2) && auto.every((s) => typeof s.run === 'function') &&
      missing.length === 0 && typeof pkg.scripts.handcheck === 'string' && !chain.includes('handcheck'),
    JSON.stringify({ loadErr, count: Array.isArray(steps) ? steps.length : null, hand: hand.length, auto: auto.length, missing, script: pkg.scripts.handcheck ?? null }))
}

// handcheck.2 (M723). The person group's page is RENDERED from the steps file
// (`npm run handcheck -- --write-page`), so the page a person ticks and the
// list the script prints cannot drift. And the weekly workflow runs the two
// groups a machine can pay, and never the person group.
{
  let page = null, rendered = null, err = null
  try { rendered = require(join(ROOT, 'scripts', 'handcheck-steps.cjs')).renderPage() } catch (e) { err = String(e && e.message || e).split('\n')[0] }
  page = read('docs/manual/owed-checks.md')
  const wf = read('.github/workflows/handcheck.yml') || ''
  ok('handcheck.2 docs/manual/owed-checks.md is exactly renderPage() of the steps file (run `npm run handcheck -- --write-page` after editing a step), and handcheck.yml runs the runner and cli groups weekly and on dispatch, never the person group',
    err === null && typeof rendered === 'string' && page === rendered &&
      /schedule:/.test(wf) && /workflow_dispatch:/.test(wf) && /--group runner,cli/.test(wf) && !/--group[^\n]*person/.test(wf),
    JSON.stringify({ err, same: page === rendered, wf: wf.length }))
}

// M297 — critic.reference.1. Every Orchestrate scene the shot harness
// declares names the reference image it is meant to read as, the file
// exists AND is tracked, the harness reaches the composite helper, and the
// critic brief the ledger rule sends a restyle to is in product-rules.md.
// Why: Phase D's fresh-context critic was handed the previous golden and the
// legibility rules, never the reference, and accepted the loss of the hub,
// the connectors and the station names as "the stated design". A reference
// that is a habit is a reference a fresh context does not have; a reference
// that is an untracked path (docs/design/ was, for two days) is one a clone
// cannot have. Tracked is asked of git's index, not the filesystem, so a
// path that exists only on the author's machine is red here and not on
// their screen. The scene count is pinned here, not in prose.
{
  const { execFileSync } = require('node:child_process')
  const shot = read('scripts/shot.cjs') || ''
  const rules = read('docs/product-rules.md') || ''
  const composite = read('scripts/shot-composite.cjs')
  // Each scene is one object literal starting `{ name: '…', ` and running to
  // the next scene or the end of SCENES; `reference: [...]` must sit inside
  // the orchestration ones. Text, because requiring shot.cjs
  // needs Electron.
  const heads = [...shot.matchAll(/\{ name: '([a-z0-9-]+)', (?:reference: \[([^\]]*)\], )?intent:/g)]
  const orch = heads.filter((m) => m[1].startsWith('orchestration'))
  const refsOf = (m) => (m[2] ? [...m[2].matchAll(/'([^']+)'/g)].map((r) => r[1]) : [])
  let tracked = []
  try { tracked = execFileSync('git', ['ls-files', 'docs/'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean) } catch { tracked = null }
  const problems = []
  for (const m of orch) {
    const refs = refsOf(m)
    if (refs.length === 0) problems.push(`${m[1]}: no reference`)
    for (const r of refs) {
      if (!existsSync(join(ROOT, r))) problems.push(`${m[1]}: ${r} does not exist`)
      else if (tracked && !tracked.includes(r)) problems.push(`${m[1]}: ${r} is not tracked`)
    }
  }
  const brief = /^## The critic and the reference/m.test(rules) && /deliberately (NOT|not) copied/.test(rules) && /vs-reference\.png/.test(rules)
  // M435. Redesign scenes are not in shot.cjs (that file's scene literals are
  // the original harness's). They live in
  // scripts/shot-scenes/rd-<lane>.cjs, one file per ownership.json lane. Each
  // scene that names a reference must point at a tracked PNG. A lane file that
  // goes missing is a seam a later session cannot find.
  const { readdirSync: rdDir } = require('node:fs')
  const ownPath = join(ROOT, 'docs', 'redesign', 'ownership.json')
  const sceneDir = join(ROOT, 'scripts', 'shot-scenes')
  let own = null
  try { own = JSON.parse(read('docs/redesign/ownership.json') || '') } catch { own = null }
  const laneIds = own && own.lanes ? Object.keys(own.lanes) : []
  const missingSceneFiles = laneIds.filter((id) => !existsSync(join(sceneDir, `rd-${id.toLowerCase()}.cjs`)))
  const rdTexts = existsSync(sceneDir) ? rdDir(sceneDir).filter((f) => /^rd-.*\.cjs$/.test(f)).map((f) => read(`scripts/shot-scenes/${f}`) || '') : []
  const rdHeads = rdTexts.flatMap((text) => [...text.matchAll(/\{ name: '([a-z0-9-]+)', (?:reference: \[([^\]]*)\], )?intent:/g)])
  for (const m of rdHeads) {
    const refs = refsOf(m)
    if (refs.length === 0) problems.push(`${m[1]}: no reference`)
    for (const r of refs) {
      if (!existsSync(join(ROOT, r))) problems.push(`${m[1]}: ${r} does not exist`)
      else if (tracked && !tracked.includes(r)) problems.push(`${m[1]}: ${r} is not tracked`)
    }
  }
  const shotFilter = /TC_SHOT_ONLY \|\| process\.env\.SHOT_ONLY/.test(shot) && /shot-scenes/.test(shot)
  ok('critic.reference.1 every orchestration* shot scene names a reference PNG that exists and is tracked, the harness writes the composite, and product-rules.md carries the critic brief with its excluded features',
    // Four since M304: the Watch lens is its own Orchestrate scene (orchestration-watch).
    orch.length === 4 && problems.length === 0 && tracked !== null && composite !== null &&
      /require\('\.\/shot-composite\.cjs'\)/.test(shot) && /composeManifest\(OUT, manifest\)/.test(shot) && brief &&
      own !== null && missingSceneFiles.length === 0 && rdHeads.length > 0 && shotFilter,
    JSON.stringify({ orchestration: orch.map((m) => m[1]), rd: rdHeads.map((m) => m[1]), missingSceneFiles, problems, git: tracked !== null, composite: composite !== null, brief, shotFilter }))
}

// M190 — guide.1. THE GUIDE IS CHECKED AS A FILE, and the check is about the
//      two ways a guide goes wrong. It must name the GATEKEEPER step (this
//      build is unsigned, and without the right-click Open a person's first
//      experience is a refusal from macOS with no explanation in it), and
//      every `npm run <script>` it mentions must be one `package.json`
//      actually has — a guide that names a script that does not exist is
//      worse than no guide, because it sends a person to a dead end and makes
//      them doubt the parts that are true.
{
  const guidePath = join(ROOT, 'docs', 'getting-started.md')
  const exists = existsSync(guidePath)
  const guide = exists ? readFileSync(guidePath, 'utf8') : ''
  const pkgScripts = Object.keys(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts ?? {})
  const named = [...guide.matchAll(/npm run ([a-z:_-]+)/g)].map((m) => m[1])
  const unknown = [...new Set(named)].filter((n) => !pkgScripts.includes(n))
  ok('guide.1 docs/getting-started.md exists, names the Gatekeeper right-click step for this unsigned build, and every npm run script it mentions is one package.json has',
    exists && /right-click/i.test(guide) && /unsigned/i.test(guide) && named.length > 0 && unknown.length === 0,
    JSON.stringify({ exists, named: [...new Set(named)], unknown }))
}

// only.1. TC_ONLY, the filter every migrated suite shares through
// scripts/lib/checks.cjs. Two halves, and the second is the one that matters:
// a filter that matches NOTHING must be red. A typo'd id that silently
// reported 0/0 passed would read as a green gate for a check that never ran —
// the three-state rule, applied to the harness itself. Driven against
// verify:viewport because it is plain node, offline and ~0.3s, and its check
// 27 has lettered neighbours to prove the prefix rule keeps `27b` and drops
// `270`.
{
  const { spawnSync } = require('node:child_process')
  const run = (only) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'verify-viewport.cjs')],
    { cwd: ROOT, encoding: 'utf8', env: { ...process.env, TC_ONLY: only } })
  const idsOf = (r) => String(r.stdout || '').split('\n')
    .filter((l) => /^(PASS|FAIL) {2}/.test(l)).map((l) => l.slice(6).split(/\s+/)[0])
  const hit = run('27')
  const none = run('no-such-check-id')
  const hitIds = idsOf(hit)
  const noneIds = idsOf(none)
  ok('only.1 TC_ONLY narrows a suite to the ids it names (lettered sub-checks kept, longer numbers not), and a filter matching nothing is RED rather than an empty green',
    hit.status === 0 && hitIds.length >= 1 && hitIds.every((id) => /^27(?![0-9])/.test(id)) &&
      none.status !== 0 && noneIds.length === 0,
    JSON.stringify({ hit: { status: hit.status, ids: hitIds.slice(0, 8) }, none: { status: none.status, ids: noneIds.slice(0, 4) } }))
}

// electron-jobs.1. The Electron tier can run N-wide ONLY when asked to, and
// each job in flight is isolated by the one knob that already isolates
// checkouts (TC_VERIFY_SUFFIX, see scripts/verify-socket.cjs). Pinned through
// the runner's exported pure functions, so the default staying SERIAL is a
// fact checked here and not a comment somebody can outlive. Serial must add
// NOTHING to the child's env — an absent key stays absent, never `undefined`,
// which a spread would write and a child would read as present.
{
  const runner = require(join(ROOT, 'scripts', 'verify-all.cjs'))
  const electron = runner.suites().filter((s) => s.tier === 'electron').map((s) => s.name)
  let pass = false
  let detail
  try {
    const J = (v) => runner.electronJobs(v === undefined ? {} : { TC_VERIFY_ELECTRON_JOBS: v })
    const jobs = { absent: J(), blank: J(''), three: J('3'), zero: J('0'), word: J('lots'), frac: J('2.5') }
    const jobsOk = jobs.absent === 1 && jobs.blank === 1 && jobs.three === 3 && jobs.zero === 1 && jobs.word === 1 && jobs.frac === 1
    const serial = runner.jobEnv('verify:panels:core', { A: '1' }, 1)
    const serialKept = runner.jobEnv('verify:panels:core', { TC_VERIFY_SUFFIX: 'wt2' }, 1)
    const serialOk = !('TC_VERIFY_SUFFIX' in serial) && !('TC_WATCHDOG_SCALE' in serial) && serialKept.TC_VERIFY_SUFFIX === 'wt2'
    const suffixes = electron.map((n) => runner.jobEnv(n, { TC_VERIFY_SUFFIX: 'wt2' }, 3).TC_VERIFY_SUFFIX)
    const distinct = new Set(suffixes).size === suffixes.length
    const keepsOuter = suffixes.every((s) => typeof s === 'string' && s.startsWith('wt2-'))
    const scaled = runner.jobEnv('verify:panels:core', {}, 3).TC_WATCHDOG_SCALE === '3'
    pass = electron.length >= 5 && jobsOk && serialOk && distinct && keepsOuter && scaled
    detail = JSON.stringify({ jobs, serialOk, distinct, keepsOuter, scaled, suffixes })
  } catch (error) {
    detail = String(error)
  }
  ok('electron-jobs.1 the Electron tier is serial unless TC_VERIFY_ELECTRON_JOBS asks otherwise, and every job in flight gets its own suffix and a scaled watchdog',
    pass, detail)
}

// electron-jobs.2 / headroom.2. Source text, because neither fact is observable
// from a serial run: the five panels parts all bundled to ONE out/verify file
// and wrote ONE userData/assets directory (product clears and counts it), so
// two parts in flight race on both with no error and a red check in whichever
// part lost. And headroom.1 is the harness's own drift alarm; deleting it would
// leave every part green right up until a watchdog reads as a hang again.
{
  const harness = stripComments(read(join('scripts', 'panels-harness.cjs')) ?? '')
  const entryScoped = /const ENTRY_OUT = [^\n]*verifySocket\('panels-entry'\)/.test(harness)
  const userDataScoped = /app\.setPath\('userData'/.test(harness)
  ok('electron-jobs.2 a suffixed panels part bundles to its own entry file and keeps its own userData',
    entryScoped && userDataScoped, JSON.stringify({ entryScoped, userDataScoped }))
  ok('headroom.2 the panels harness still asserts headroom.1, the red that arrives before a watchdog reads as a hang',
    /\bok\(\s*`headroom\.1 |\bok\(\s*'headroom\.1 /.test(harness), '')
}

// load-bearing.recovered.1. docs/load-bearing-recovered.md was admitted in M91
// on SYMBOL PRESENCE alone — every code name it cites still existed — and not
// re-verified line by line, which is why it was never merged into the main
// file. That admission test is re-run here, every verify: a code-shaped name in
// backticks (a source file, `Type.member`, a camelCase or snake identifier)
// must still occur in src/, scripts/ or build/. A name that has left the code
// means its entry can no longer be trusted even as a pointer; the fix is to
// delete or re-verify the entry, never to add the name to KNOWN_STALE. That
// list holds the two found when the check was written, named so they are not
// silently absorbed: `verify-panels.cjs` (split into parts) and
// `configStampedAt`. TC_META_RECOVERED points the check at a fixture so it can
// be watched red.
{
  const { readdirSync, statSync } = require('node:fs')
  const KNOWN_STALE = ['verify-panels.cjs', 'scripts/verify-panels.cjs', 'configStampedAt']
  const walk = (d) => readdirSync(d).flatMap((e) => {
    const p = join(d, e)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
  const files = ['src', 'scripts', 'build'].filter((d) => existsSync(join(ROOT, d))).flatMap((d) => walk(join(ROOT, d)))
  const names = new Set(files.map((f) => f.split('/').pop()))
  const hay = files.map((f) => readFileSync(f, 'utf8')).join('\n')
  const text = (process.env.TC_META_RECOVERED ? readFileSync(process.env.TC_META_RECOVERED, 'utf8') : read('docs/load-bearing-recovered.md')) ?? ''
  const cited = [...new Set([...text.matchAll(/`([^`\n]{3,80})`/g)].map((m) => m[1].replace(/\(\)$/, '')))]
    // Code-shaped only: prose in backticks, doc paths, JSON files and paths
    // outside the source tree (out/, origin/…) are not claims about the code.
    .filter((s) => /^[A-Za-z_$][\w$./-]*$/.test(s) && (/[._/]/.test(s) || /[a-z][A-Z]/.test(s)))
    .filter((s) => !/\.(md|json)$/.test(s) && !/^(out|origin|commands|docs)\//.test(s))
  const live = (s) => /\.(tsx?|cjs|js|css)$/.test(s) ? names.has(s.split('/').pop())
    : /^\w+\.\w+$/.test(s) ? s.split('.').every((p) => hay.includes(p)) : hay.includes(s)
  const stale = cited.filter((s) => !live(s) && !KNOWN_STALE.includes(s))
  ok('load-bearing.recovered.1 every code name docs/load-bearing-recovered.md cites still exists in src/, scripts/ or build/',
    cited.length > 100 && stale.length === 0, JSON.stringify({ cited: cited.length, stale }))
}
}
