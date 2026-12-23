/* verify:meta, part: ids, ordinals, generated lists, the roadmap contract, the README and the guide.
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')

module.exports = ({ ROOT, read, stripComments, ok, pkg, README, channels }) => {
// 22. NO TWO CHECKS IN ONE SUITE SHARE AN ID. This is the rule that stops the
//     renumbering tax, and like 20 and 21 it is asserted as SOURCE TEXT because
//     it has no runtime symptom: the suite still runs, still counts, and prints
//     two different `133`s twenty lines apart. A report naming "check 133" is
//     then ambiguous rather than wrong, and nothing anywhere fails — which is
//     exactly how it shipped once already.
//
//     The cause is that check ids were a hand-maintained GLOBAL INTEGER
//     sequence, so two branches that never saw each other both appended from
//     their own view of the last number and both were right. There are 7+
//     `renumber` commits in this repository's history, and "M13" was claimed
//     four separate times. The convention that removes it is recorded in
//     CLAUDE.md: a NEW check takes a SCOPED id (`kind-tail.1`), never the next
//     global integer. Existing numbers stay — hundreds of them are cited in
//     CLAUDE.md — so this check guards the future rather than rewriting the
//     past.
//
//     THE DISCRIMINATOR IS THE PASS ARGUMENT, and getting it wrong makes this
//     check useless in one direction or unusable in the other. A guard or skip
//     branch legitimately REUSES its check's id:
//
//         if (!TMUX) ok('26 tmux reload survival (SKIPPED …)', true, …)
//         else       ok('26 a renderer reload detaches the client …', computed)
//
//     Only one of those ever runs, so it is not a collision. A first cut of
//     this rule flagged all ten such pairs in verify-panels.cjs and would have
//     had to be silenced with an allowlist — i.e. a second hand-maintained
//     list, which is the thing being removed. What separates the two cases is
//     that a guard passes a LITERAL `true`/`false` while a real assertion
//     passes a computed expression, so only ids carrying more than one COMPUTED
//     assertion are flagged. Measured against all 29 suites and 1,089 ids:
//     zero false positives. Fault-injected by adding a second computed `109` to
//     verify-rail.cjs, which this flags and nothing else in the repo does.
//
//     Comment-stripped, for the reason 20 and 21 are: these files are dense
//     with prose that quotes check ids.
{
  const { readdirSync } = require('node:fs')
  const dir = join(ROOT, 'scripts')
  // id, then the pass argument — the first 24 chars are plenty to see whether
  // it opens with a bare `true`/`false`.
  const re = /\bok\(\s*(?:(\d+[a-z]*)\s*,|(['"`])((?:[^'"`\\]|\\.)*)\2\s*,)\s*([^,]{0,24})/g
  const collisions = []
  let scanned = 0
  // verify:meta is one suite in many files, so its parts are read as one text:
  // two lanes' parts may not share an id either.
  const parts = readdirSync(join(dir, 'meta')).filter((n) => n.endsWith('.cjs')).map((n) => join('meta', n))
  const suiteFiles = readdirSync(dir).filter((n) => /^verify-.*\.cjs$/.test(n))
    .map((f) => [f, f === 'verify-meta.cjs' ? [f, ...parts] : [f]])
  for (const [f, files] of suiteFiles) {
    const src = files.map((x) => stripComments(read(join('scripts', x)) ?? '')).join('\n')
    const byId = new Map()
    let m
    while ((m = re.exec(src)) !== null) {
      const id = m[1] !== undefined ? m[1] : String(m[3]).trim().split(/\s+/)[0]
      const isLiteral = /^(true|false)\b/.test(m[4].trim())
      byId.set(id, (byId.get(id) ?? 0) + (isLiteral ? 0 : 1))
      scanned++
    }
    for (const [id, computed] of byId) {
      if (computed > 1) collisions.push(`${f}:${id}×${computed}`)
    }
  }
  // M48 — claude-md.1. CLAUDE.md is a COPY of the IPC diagram and of every
  //       load-bearing pointer, and it is edited by scripts. A script that
  //       opened it for writing before reading it emptied the whole file in
  //       the M47 commit, and nothing here noticed: 14 pins the architecture diagram,
  //       not this one. So: every invoke channel in the contract appears in
  //       CLAUDE.md's diagram too, which is only true of a file that exists.
  {
    const claudeMd = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8')
    const missing = channels.filter((ch) => !claudeMd.includes(ch))
    ok('claude-md.1 CLAUDE.md carries every invoke channel in its copy of the IPC diagram',
      claudeMd.length > 10000 && missing.length === 0,
      `length=${claudeMd.length} missing: ${missing.slice(0, 6).join(' ')}`)
  }

  // M618 — ipc-list.1. CLAUDE.md's channel list is GENERATED (scripts/ipc-list.cjs)
  //       from the contract, between two markers. A hand edit, or a channel
  //       added to the contract without running the generator, is caught here
  //       with the one command that fixes it.
  {
    let detail = ''
    let pass = false
    try {
      const L = require('../ipc-list.cjs')
      const have = L.currentBlock(readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8'))
      const want = L.block()
      const n = L.contractChannels().length
      pass = have !== null && have === want && n > 200
      detail = have === null ? 'CLAUDE.md lost its ipc:channels markers' : pass ? `${n} channels, block matches` : 'the block and the contract disagree — run npm run ipc:list'
    } catch (e) { detail = String(e) }
    ok('ipc-list.1 CLAUDE.md\'s channel list is exactly what npm run ipc:list generates from the contract (every IPC then every IPC_EVENTS channel, in contract order)', pass, detail)
  }

  ok('22 no two computed checks in one suite share an id',
    collisions.length === 0 && scanned > 900 && parts.length > 0,
    collisions.length ? collisions.join(' ') : `${scanned} ids scanned, none collide`)
}

// 23. NO MODULE-LEVEL STORE CLAIMS AN ORDINAL. Same class as 22 and the same
//     reason it is source text: a number restated by hand in N files has no
//     runtime symptom when it drifts, and this one had drifted badly. As found
//     by the M27 audit, src/renderer/session/ held SEVEN stores whose own
//     comments called themselves, in file order: third, FIFTH, FOURTH, FOURTH,
//     (none), SIXTH — for what should have been second through seventh. Two
//     different files both claimed FOURTH, and CLAUDE.md repeated two of the
//     wrong numbers.
//
//     The fix was to delete the tally rather than correct it, because a
//     corrected tally is wrong again the day an eighth store lands and nobody
//     renumbers six comments. What each file records now is the RULE — never
//     bump registry.version() — which is the part that was always load-bearing.
//     This check keeps the ordinals from growing back.
{
  const { readdirSync } = require('node:fs')
  const dir = join(ROOT, 'src', 'renderer', 'session')
  const ordinal = /\b(a|the)\s+(second|third|fourth|fifth|sixth|seventh|eighth)\s+module-level\s+store/i
  const offenders = readdirSync(dir)
    .filter((f) => f.endsWith('-store.ts'))
    .filter((f) => ordinal.test(read(join('src', 'renderer', 'session', f)) ?? ''))
  const stores = readdirSync(dir).filter((f) => f.endsWith('-store.ts')).length
  ok('23 no module-level store comment claims an ordinal',
    offenders.length === 0 && stores >= 7,
    offenders.length ? offenders.join(',') : `${stores} stores, none numbered`)
}

// jira.gone.1 (M683). Jira was removed. Its two writes were the reason for
// jira-write.1/.2 (no agent-reachable path to a Jira write); with no Jira
// channel and no Jira client left, the rule holds by absence, and this keeps
// it that way: a JIRA_* channel or a jira-client module coming back must
// bring its own write rule with it.
{
  const contract = stripComments(read('src/shared/ipc-contract.ts') ?? '')
  const keys = [...contract.matchAll(/\bJIRA_[A-Z_]+\b/g)].map((m) => m[0])
  const client = require('node:fs').existsSync('src/main/jira-client.ts')
  ok('jira.gone.1 no JIRA_* channel and no Jira client remain (M683)', keys.length === 0 && !client, JSON.stringify({ keys, client }))
}

console.log('\n' + '='.repeat(60))
// audit.1 (M59). Every REASON_* constant in the palette is NAMED in the
// audit document: a reason nobody wrote down is a reason nobody reviewed,
// and the next row added with a fresh constant turns this red until the
// audit says what the user does about it.
//
// M278: walks the palette DIRECTORY rather than naming commands.ts. The rule
// was always "every REASON_* constant in the palette", but pinning it to one
// filename made it go red when commands.ts was split and — far worse — left
// it silent on a real violation: with no names found, `missing` is vacuously
// empty, so only the `>= 20` floor said anything was wrong. Walking the
// directory is the rule as written, and it now also catches a reason added to
// any other palette module, which the filename pin never could.
{
  const { readdirSync } = require('node:fs')
  const dir = join(ROOT, 'src', 'renderer', 'palette')
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : [])
  const src = walk(dir).map((f) => readFileSync(f, 'utf8')).join('\n')
  const auditPath = join(ROOT, 'docs', 'dead-end-audit.md')
  const audit = existsSync(auditPath) ? readFileSync(auditPath, 'utf8') : ''
  const names = [...new Set([...src.matchAll(/export const (REASON_[A-Z_]+) =/g)].map((m) => m[1]))]
  const missing = names.filter((n) => !audit.includes(`\`${n}\``))
  ok('audit.1 every palette REASON_* constant is named in docs/dead-end-audit.md', names.length >= 20 && missing.length === 0, JSON.stringify({ names: names.length, missing }))
}

// version.1 (4.1.0 at M179; M60; 1.1.0 at M70; 2.0.0 at M95; 2.2.0 at M108; 2.3.0 at M111; 3.0.0 at M125; 3.1.0 at M134 — the M126–M133 act shipped its rows unversioned and the v7 run's Act 0 paid that debt). package.json says 4.1.0 and the README's status line v4.1.0 at M179
// 4.0.0 at M160, the v7 run's reconcile; 5.0.0 at M192, the v9 run's;
// 6.0.0 at M456, the redesign; 6.0.1 at M474, the streams run's first tagged release;
// 6.1.0 after lanes G–V, the bold directions and the two audits; 6.1.1 for the Intel DMG,
// the Homebrew cask and the first-ten-minutes lane; 6.2.0 for the wrap-up (bug review,
// Relay cut, the flaky canvas check fixed, the Pages site live); 6.3.0 for kits, wires,
// the Command page and the Strip bay shell, with the soak and Homebrew fixes; 6.4.0 for the
// World's lenses and legibility pass, the copy written as sentences, four polish batches and
// the codex app-server door; 6.4.1 for the setup card's fixes and the new guide site, before the launch; 6.5.0 for the first run that fixes what is missing and crash reports without a server; 6.6.0 for Electron 45 (macOS 13 or later) and credentials sealed under a keychain-wrapped key; 6.6.1 for the palette's prompts after a cd and the grouped dependency updates. 7.0.0 for the finish run (Decisions, the watch, proof and rules).
// agrees — the one number that must not drift between the two files that
// name it.
{
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
  const statusLine = (readme.match(/^> \*\*Status:[^\n]*/m) || [''])[0]
  ok('version.1 package.json is 7.0.0 and the README status line names the same version',
    pkg.version === '7.0.0' && statusLine.includes('v7.0.0') && !/beta/i.test(statusLine),
    JSON.stringify({ version: pkg.version, statusLine }))
}

// M61 — milestones.1. THE ROADMAP CONTRACT, PINNED. README.md's milestone
// table is described in two places as "the roadmap contract", and it ended
// at M35 for twenty-five milestones while check 14 kept the IPC diagram
// honest three sections above it. Nothing read the table, so nothing noticed.
// Every build log under docs/build-log/mNN-*.md must have a `| MNN |` row,
// and — the direction that stops a row being invented ahead of the work —
// every row at or above M36 must have a build log. M1–M35 predate the
// build-log directory and are pinned only in the first direction.
{
  const { readdirSync } = require('node:fs')
  const logs = readdirSync(join(ROOT, 'docs', 'build-log'))
    // M96: a log may cover an ACT — `m96-m99-act1-control.md` names a range,
    // and every number in it counts as logged (the v5 run keeps one log per
    // act, a section per milestone; a per-milestone stub would be ceremony
    // that says nothing).
    // M162: a run's LEDGER (`m161-m179-ledger.md`, the resumable state the v8
    // prompt names) spans the whole run and has no section per milestone, so it
    // is not a log — counting its range would satisfy the second direction for
    // seventeen rows invented ahead of the work (the Act 0 critic).
    .filter((f) => !/-ledger\.md$/.test(f))
    .map((f) => /^m(\d+)(?:-m(\d+))?[a-z]?-.*\.md$/.exec(f)).filter(Boolean)
    .flatMap((m) => { const a = Number(m[1]); const b = m[2] === undefined ? a : Number(m[2]); const out = []; for (let n = a; n <= b; n += 1) out.push(n); return out })
  // M632. The table lives in docs/milestones.md since the README became a
  // front page. The README must not grow a second one: a row there would be a
  // row this check no longer reads.
  const readme = read('docs/milestones.md') ?? ''
  const strayRows = [...(read('README.md') ?? '').matchAll(/^\| M(\d+)[a-z]? \|/gm)].length
  const rows = [...readme.matchAll(/^\| M(\d+)[a-z]? \|/gm)].map((m) => Number(m[1]))
  const rowSet = new Set(rows)
  const logSet = new Set(logs)
  // M1052: from M1000 on a pull request brings the log and no row; the row is
  // built from the log on dev (scripts/eight/tables.cjs), and verify:eight-line
  // table.1 checks that it can be.
  const missingRows = [...logSet].filter((n) => n < 1000 && !rowSet.has(n))
  // The same from M1000 on, or reverting a milestone would go red: the row leaves
  // only when dev rebuilds. A row written by hand there is refused by the line
  // check and replaced by the rebuild.
  const missingLogs = [...rowSet].filter((n) => n >= 36 && n < 1000 && !logSet.has(n))
  ok('milestones.1 every build log before M1000 has a milestone row in docs/milestones.md, and every row from M36 to M999 has a build log',
    logs.length >= 25 && missingRows.length === 0 && missingLogs.length === 0 && strayRows === 0,
    JSON.stringify({ logs: logs.length, rows: rowSet.size, missingRows, missingLogs, strayRows }))
}

// M632 — readme.1. THE README IS A FRONT PAGE, AND IT STAYS ONE. It reached
// 1,467 lines because every milestone appended to it and nothing pushed back:
// checks 8–13 can only say a section is missing, never that the file has
// become a reference manual a visitor will not read. The ceiling is the push
// back. A change that needs more room belongs in docs/guide (for a user) or
// docs/features.md, docs/architecture.md and docs/development.md (for the
// rest); raise the number only on purpose.
//
// readme.2. Every picture and local link the README names exists. Its stills
// are captures of the real interface kept in docs/assets/screens, and each one
// has a row in docs/assets/CAPTURE.md saying how to re-take it, so the README
// shows only what the app really paints and nobody has to guess how a picture
// was made. (It used to read the visual check's goldens, which
// are painted on a Mac and carry an older sample project.) A renamed or deleted
// picture would leave a broken image on the repository's front page, which
// GitHub renders as a small grey icon and no error.
{
  const README_MAX_LINES = 220
  const lines = README.split('\n').length
  ok('readme.1 the README is a front page: at most 220 lines', lines > 40 && lines <= README_MAX_LINES, `${lines} lines`)

  const local = [
    ...[...README.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]),
    ...[...README.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1])
  ].filter((ref) => !/^(https?:|mailto:|#)/.test(ref)).map((ref) => ref.split('#')[0])
  const gone = [...new Set(local)].filter((ref) => !existsSync(join(ROOT, ref)))
  const CAPTURE = readFileSync(join(ROOT, 'docs/assets/CAPTURE.md'), 'utf8')
  const shots = [...new Set(local.filter((ref) => ref.startsWith('docs/assets/screens/')))]
  const undocumented = shots.filter((ref) => !CAPTURE.includes(`\`${ref.slice('docs/assets/screens/'.length)}\``))
  ok('readme.2 every picture and local link in the README exists, and its stills are captures in docs/assets/screens that CAPTURE.md says how to re-take',
    gone.length === 0 && shots.length >= 4 && undocumented.length === 0 && !/mockup/i.test(README),
    JSON.stringify({ links: local.length, stills: shots.length, undocumented, gone }))
}

// M818 (GD6) — gd6.shots.1. The guide's pictures are re-taken on a release
// pull request (.github/workflows/guide-shots.yml runs scripts/guide-shots.cjs
// and commits them back), so a restyle cannot leave old pictures behind. Two
// ways that fails with nothing red: a new picture the script does not make
// (the guide shows it forever as first taken), and a workflow that stops
// running on a version change or stops committing. Both lists in the script
// and the workflow are read as text.
{
  const shotsSrc = existsSync(join(ROOT, 'scripts/guide-shots.cjs')) ? readFileSync(join(ROOT, 'scripts/guide-shots.cjs'), 'utf8') : ''
  const flow = existsSync(join(ROOT, '.github/workflows/guide-shots.yml')) ? readFileSync(join(ROOT, '.github/workflows/guide-shots.yml'), 'utf8') : ''
  const listed = (name) => [...(shotsSrc.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`)) || [, ''])[1].matchAll(/'([^']+)'/g)].map((m) => m[1])
  const made = listed('MADE'), kept = listed('KEPT')
  const { readdirSync } = require('node:fs')
  const guideDir = join(ROOT, 'docs/guide')
  const pages = [README, ...readdirSync(guideDir).filter((f) => f.endsWith('.md')).map((f) => readFileSync(join(guideDir, f), 'utf8'))]
  const shown = [...new Set(pages.flatMap((t) => [...t.matchAll(/assets\/screens\/([\w-]+\.png)/g)].map((m) => m[1])))]
  const outside = shown.filter((f) => !made.includes(f) && !kept.includes(f))
  const wired = /pull_request:\s*\n\s*paths:\s*\[package\.json\]/.test(flow) && /node scripts\/guide-shots\.cjs/.test(flow) && /git add docs\/assets\/screens/.test(flow) && /git push/.test(flow)
  ok('gd6.shots.1 every picture the guide and README show is re-taken by scripts/guide-shots.cjs or kept on purpose, and a release pull request (package.json changed) runs it and commits the pictures back',
    made.length >= 6 && shown.length >= 6 && outside.length === 0 && wired,
    JSON.stringify({ made: made.length, kept, shown: shown.length, outside, wired }))
  // M895: the release PR into main must not get a second pictures commit, or
  // main is the proven candidate plus a commit no full run or soak saw (6.5.0).
  ok('shots.main.1 guide-shots skips a pull request into main, so main gets exactly the candidate sha',
    /github\.base_ref \}\}" = "main"[^\n]*yes=false/.test(flow), '')
}

// M632 — guide.keys.1. The user guide's shortcut tables are GENERATED from
// src/shared/shortcuts.ts (scripts/guide-keys.cjs), between two markers. The
// README's hand-written keyboard table said ⌘N was "New panel" long after the
// registry made it New task; a generated block cannot fall behind, and this
// is the check that says so, with the one command that fixes it. The count
// clause is the non-vacuity guard: the generator reads the registry as text,
// and a row its pattern could not read would otherwise vanish from the guide
// while the two blocks still matched.
{
  let detail = ''
  let pass = false
  try {
    const K = require('../guide-keys.cjs')
    const have = K.currentBlock(read('docs/guide/keyboard.md') ?? '')
    const want = K.block()
    const read_ = K.rows().length
    const declared = K.declared()
    pass = have !== null && have === want && read_ === declared && read_ > 30
    detail = have === null ? 'docs/guide/keyboard.md lost its guide:keys markers' : read_ !== declared ? `${read_} rows read, ${declared} declared` : pass ? `${read_} shortcuts, block matches` : 'the block and the registry disagree — run npm run guide:keys'
  } catch (e) { detail = String(e) }
  ok('guide.keys.1 docs/guide/keyboard.md\'s shortcut tables are exactly what npm run guide:keys generates from the registry', pass, detail)
}

// M817 (GD7) — guide.truth.1. THE GUIDE NAMES ONLY WHAT EXISTS. Every ⌘ chord,
// setting key, palette row and troubleshooting sentence a guide page names is
// looked up in the code (scripts/guide-truth.cjs), so renaming a setting or
// rewording a message turns this red until the guide follows. The count clause
// is the non-vacuity guard: a reader that matched nothing would pass on an
// empty list.
{
  let detail = ''
  let pass = false
  try {
    const { checked, missing } = require('../guide-truth.cjs').findings()
    pass = missing.length === 0 && checked.shortcuts > 20 && checked.settings > 3 && checked.rows > 10 && checked.sentences > 15
    detail = JSON.stringify({ checked, missing: missing.slice(0, 8) })
  } catch (e) { detail = String(e) }
  ok('guide.truth.1 every shortcut, setting, palette row and quoted message the user guide names exists in the code', pass, detail)
}
}
