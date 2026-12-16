'use strict'
// A red night files itself (M860, RL1). The last job of verify-full.yml runs
// this with the verify job's result and its log:
//   failure  -> open, or update, ONE issue labelled nightly-red that names the
//               failing suites and check ids, with a comment per red night;
//   success  -> close that issue with a comment saying which night was green;
//   anything else (cancelled, skipped) -> leave it alone.
//
// `--self-test` checks the log parser and the issue text offline; `--dry-run`
// reads the live repo and prints the writes.
//
// M801: `--kind push` is the same reporter for the Mac check on a push to dev
// (verify.yml). Since M806 a pull request's check runs on Linux, so the push
// to dev is the first time the plain tier meets macOS, and nobody is waiting
// on that run: a Mac-only failure (publish.1 compared /var with /private/var)
// sat red on dev for three merges before anyone opened the Actions tab. It
// keeps its own label and its own one issue, so a red push never closes or
// rewrites the night's.
//
// M900: `--kind soak` is the same reporter for the SCHEDULED soak (soak.yml).
// Nobody waits on a five-hour run that GitHub starts up to fifteen hours
// late: the soak of 6 Dec was red for two days before a planning thread
// happened to list the runs. Its "log" is the soak's own summary.md, whose
// `**Failed** (n):` list already says which series grew or which ceiling was
// passed, so that list is quoted instead of parsed suites.

const fs = require('fs')
const { client, ensureLabels } = require('./lib/github.cjs')

const KINDS = {
  night: {
    label: 'nightly-red',
    title: 'The nightly full verification is red',
    marker: '<!-- tc-nightly-red: opened and closed by the report job in .github/workflows/verify-full.yml -->',
    what: 'The nightly `npm run verify` on `dev` failed',
    again: 'on each red night and closed on the next green one',
    rerun: 'Re-run one suite with `npm run verify:<suite>`, or narrow what it reports with `TC_ONLY=<id>`.',
    testNote: 'a `report_test` dispatch), not a real red night',
  },
  push: {
    label: 'dev-red',
    title: 'The Mac check on dev is red',
    marker: '<!-- tc-dev-red: opened and closed by the report job in .github/workflows/verify.yml -->',
    what: 'The macOS `npm run check` for a push to `dev` failed',
    again: 'on each red push and closed on the next green one',
    rerun: 'A pull request runs this check on Linux, so a failure here is usually Mac-only (paths under /private, BSD tools, the case-insensitive disk). Re-run one suite with `npm run verify:<suite>`; to prove a branch on macOS before merging, dispatch `verify.yml` on it.',
    testNote: 'a `report_test` dispatch), not a real red push',
  },
  soak: {
    label: 'soak-red',
    title: 'The scheduled soak is red',
    marker: '<!-- tc-soak-red: opened and closed by the report job in .github/workflows/soak.yml -->',
    what: 'The scheduled soak on `main` failed',
    again: 'on each red scheduled soak and closed on the next green one',
    rerun: 'The table at the end of the soak job\'s summary has every series, and `docs/reliability.md` says how to read it and how a limit is re-pinned. Dispatch `soak.yml` to run it again; a dispatched run never reports here.',
    testNote: 'a `report_test` dispatch), not a real red soak',
  },
}

// scripts/verify-all.cjs prints each suite as ONE block headed
// `=== <suite> — <ok|FAILED|TIMED OUT> (<s>s)`. Inside a block, a failed check
// is `FAIL  <id> ...` (scripts/lib/checks.cjs and most suites) or
// `FAIL <n> <title>` (verify-meta's older form). Both start `FAIL` + spaces +
// the id, which is all this needs.
const parseLog = (text) => {
  const out = []
  const lines = String(text || '').split(/\r?\n/)
  let cur = null
  for (const line of lines) {
    const head = line.match(/^=== (\S+) \S+ (ok|FAILED|TIMED OUT) \(/)
    if (head) {
      cur = head[2] === 'ok' ? null : { suite: head[1], status: head[2] === 'FAILED' ? 'failed' : 'timed out', checks: [] }
      if (cur) out.push(cur)
      continue
    }
    const fail = cur && line.match(/^FAIL\s+(\S+)\s*(.*)$/)
    if (fail && cur.checks.length < 40) cur.checks.push({ id: fail[1], title: fail[2].replace(/\s+—\s+.*$/, '').slice(0, 120) })
  }
  return out
}

// Log text is our own test output, but it is still kept out of Markdown
// syntax: backticks, pipes and @mentions are neutralised.
const md = (s) => String(s || '').replace(/[`|]/g, "'").replace(/@/g, '@​').replace(/[\r\n]+/g, ' ')

const summary = (suites) => {
  if (!suites.length) return 'No suite reported a failure, so the run failed before or outside the harness (install, Electron download or build). The run log has the step.'
  return suites.map((s) => {
    const ids = s.checks.length ? s.checks.map((c) => `\`${md(c.id)}\``).join(', ') : (s.status === 'timed out' ? 'no output before the watchdog (a hang, not a failed check)' : 'no FAIL line (the suite exited non-zero; see its block in the log)')
    return `- **${md(s.suite)}** ${s.status}: ${ids}`
  }).join('\n')
}

// scripts/soak.cjs writes summary.md as `# Soak: <n> terminals, <m> minutes,
// profile <p>`, then `**Passed.**` or `**Failed** (<n>):` followed by one
// `- <reason>` line per failure. One file per profile; a schedule runs one.
const soakSummary = (text) => {
  const lines = String(text || '').split(/\r?\n/)
  const head = (lines.find((l) => l.startsWith('# Soak: ')) || '').slice(2)
  const at = lines.findIndex((l) => /^\*\*Failed\*\* \(\d+\):/.test(l))
  const reasons = []
  for (let i = at + 1; at >= 0 && i < lines.length && lines[i].startsWith('- ') && reasons.length < 20; i++) reasons.push(lines[i].slice(2))
  if (!reasons.length) return `${head ? `${md(head)}. ` : ''}No failure list was written, so the run broke before the soak judged anything (install, build, the app not starting, or the job's time limit). The run log has the step.`
  return [`${md(head)}:`, ...reasons.map((r) => `- ${md(r).slice(0, 400)}`)].join('\n')
}

const bodyFor = ({ suites, runUrl, sha, date, test, kind = 'night', detail }) => {
  const k = KINDS[kind]
  return [
    k.marker,
    test ? `> **This is a test of the reporter** (${k.testNote}.\n` : '',
    `${k.what} on ${date}${sha ? ` at ${sha.slice(0, 7)}` : ''}. [The run](${runUrl}).`,
    '',
    detail ?? summary(suites),
    '',
    `${k.rerun} This issue is updated ${k.again}.`,
  ].join('\n')
}

const run = async ({ result, logPath, dryRun, test, kind = 'night' }) => {
  if (!KINDS[kind]) throw new Error(`unknown --kind "${kind}" (night, push or soak)`)
  const { label: LABEL, title: TITLE } = KINDS[kind]
  const gh = client({ dryRun })
  const runUrl = `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${gh.repo}/actions/runs/${process.env.GITHUB_RUN_ID || ''}`
  const date = new Date().toISOString().slice(0, 10)
  const open = (await gh.all(`/repos/{repo}/issues?state=open&labels=${LABEL}`)).filter((i) => !i.pull_request).sort((a, b) => a.number - b.number)
  if (result === 'success') {
    for (const i of open) {
      await gh.call('POST', `/repos/{repo}/issues/${i.number}/comments`, { body: `Green again on ${date}: [the run](${runUrl}). Closing.` })
      await gh.call('PATCH', `/repos/{repo}/issues/${i.number}`, { state: 'closed', state_reason: 'completed' })
      console.log(`closed #${i.number}`)
    }
    if (!open.length) console.log('green, and nothing was open')
  } else if (result === 'failure') {
    let log = ''
    try { log = fs.readFileSync(logPath, 'utf8') } catch { log = '' }
    const detail = kind === 'soak' ? soakSummary(log) : summary(parseLog(log))
    const body = bodyFor({ runUrl, sha: process.env.TC_SHA || '', date, test, kind, detail })
    await ensureLabels(gh, [LABEL])
    if (open.length) {
      await gh.call('PATCH', `/repos/{repo}/issues/${open[0].number}`, { body })
      await gh.call('POST', `/repos/{repo}/issues/${open[0].number}/comments`, { body: `Still red on ${date}: [the run](${runUrl}).\n\n${detail}` })
      console.log(`updated #${open[0].number}`)
    } else {
      const made = await gh.call('POST', '/repos/{repo}/issues', { title: TITLE, body, labels: [LABEL] })
      console.log(dryRun ? 'would open the issue' : `opened #${made.number}`)
    }
  } else {
    console.log(`verify result is "${result}"; nothing to report`)
  }
  if (dryRun) for (const w of gh.log) console.log('would', w.method, w.url, JSON.stringify(w.body || {}).slice(0, 200))
}

const selfTest = () => {
  let bad = 0
  const ok = (id, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${id}`); if (!cond) bad++ }
  const log = [
    '=== verify:meta — ok (2.0s)', 'PASS  1 a', 'FAIL  stray.1 not in a failed block',
    '=== verify:panels-agents — FAILED (300.1s)', 'PASS  ag.1 fine', 'FAIL  ag.2 the queue drains — {"n":2}', 'FAIL 17 the old numeric form',
    '=== verify:xterm — TIMED OUT (900.0s)', '--- verify:xterm produced no further output',
    '=== verify:layout — FAILED (3.0s)', 'Error: boom',
    '', '3/6 suites passed in 999s', 'FAILED: verify:panels-agents (failed), verify:xterm (timedout)',
  ].join('\n')
  const s = parseLog(log)
  ok('red.1 only failed and timed-out suites are listed', s.map((x) => x.suite).join() === 'verify:panels-agents,verify:xterm,verify:layout')
  ok('red.2 both FAIL forms give their id', s[0].checks.map((c) => c.id).join() === 'ag.2,17')
  ok('red.3 the detail after the dash is dropped', s[0].checks[0].title === 'the queue drains')
  ok('red.4 a FAIL outside a failed block is ignored', !JSON.stringify(s).includes('stray'))
  const text = summary(s)
  ok('red.5 a hang says so', /verify:xterm\*\* timed out: no output before the watchdog/.test(text))
  ok('red.6 a failed suite with no FAIL line says so', /verify:layout\*\* failed: no FAIL line/.test(text))
  ok('red.7 an empty log blames the setup', summary(parseLog('npm ERR! x')).startsWith('No suite reported'))
  ok('red.8 ids cannot break out of code spans or mention anyone', md('a`b|c@d') === "a'b'c@​d")
  ok('red.9 the parser matches verify-all.cjs\'s header', fs.readFileSync(require('path').join(__dirname, '..', '..', 'scripts', 'verify-all.cjs'), 'utf8').includes('console.log(`\\n=== ${r.name} — ${mark} ('))
  ok('red.10 a test run says it is a test', bodyFor({ suites: [], runUrl: 'u', date: 'd', test: true }).includes('test of the reporter'))
  const night = bodyFor({ suites: s, runUrl: 'u', date: 'd', sha: 'abcdef1234' })
  const push = bodyFor({ suites: s, runUrl: 'u', date: 'd', sha: 'abcdef1234', kind: 'push' })
  ok('red.11 the night keeps its own words and marker', night.includes('tc-nightly-red') && night.includes('nightly `npm run verify`') && night.includes('at abcdef1') && !night.includes('dev-red'))
  ok('red.12 a red push says it is the Mac check, under its own marker', push.includes('tc-dev-red') && push.includes('macOS `npm run check`') && push.includes('at abcdef1') && !push.includes('nightly'))
  ok('red.13 the two kinds never share a label or a title', KINDS.night.label !== KINDS.push.label && KINDS.night.title !== KINDS.push.title)
  const soakMd = ['# Soak: 20 terminals, 300 minutes, profile work', '', '**Failed** (2):', '- memory, whole process tree (MB) grew: 91.0/hour (limit 75) and 340.0 across the run (limit 330), ending at 1502 against a warm-up high of 1100', '- memory, whole process tree ended at 1502 MB, over the ceiling of 1460 MB for 20 terminals (1300 + 8 each)', '', 'Growth is judged on the 240 samples', '- not a failure line'].join('\n')
  const sk = soakSummary(soakMd)
  ok('red.14 a red soak quotes the soak\'s own failure list, with its profile, and stops at the list\'s end', sk.startsWith('Soak: 20 terminals, 300 minutes, profile work:') && sk.split('\n').length === 3 && sk.includes('over the ceiling of 1460 MB') && !sk.includes('not a failure line'))
  ok('red.15 a soak with no failure list blames what came before it', soakSummary('npm ERR! x').startsWith('No failure list was written') && soakSummary('# Soak: 20 terminals, 300 minutes, profile terminals\n\n**Passed.**\n').includes('No failure list'))
  const soak = bodyFor({ runUrl: 'u', date: 'd', sha: 'abcdef1234', kind: 'soak', detail: sk })
  ok('red.16 a red soak has its own marker, label and title, and never the suites\' words', soak.includes('tc-soak-red') && soak.includes('scheduled soak on `main`') && !soak.includes('No suite reported') && new Set(Object.values(KINDS).map((k) => k.label)).size === 3 && new Set(Object.values(KINDS).map((k) => k.title)).size === 3)
  ok('red.17 the soak parser matches soak.cjs\'s own summary lines', (() => { const src = fs.readFileSync(require('path').join(__dirname, '..', '..', 'scripts', 'soak.cjs'), 'utf8'); return src.includes('`# Soak: ${PANELS} terminals, ${MINUTES} minutes, profile ${PROFILE}`') && src.includes('`**Failed** (${failures.length}):`') && src.includes('...failures.map((f) => `- ${f}`)') })())
  if (bad) { console.log(`FAILED: ${bad}`); process.exit(1) }
  console.log('nightly-red self-test passed')
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const arg = (k, d = '') => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
  if (args.includes('--self-test')) selfTest()
  else run({ result: arg('--result', process.env.VERIFY_RESULT || ''), logPath: arg('--log', 'verify.log'), dryRun: args.includes('--dry-run'), test: args.includes('--test'), kind: arg('--kind', 'night') })
    .catch((e) => { console.error(e.message); process.exit(1) })
}

module.exports = { parseLog, summary, soakSummary, bodyFor, md, KINDS }
