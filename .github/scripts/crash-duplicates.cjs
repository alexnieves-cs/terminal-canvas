'use strict'
// Crash duplicates (M873, FB2): two reports of one crash end up on one issue.
//
// A crash report the app drafts (M872, shared/feedback.ts `buildCrashReport`)
// ends its title in `[crash xxxxxxxx]` and starts its body with
// `<!-- crash-fingerprint: xxxxxxxx -->`: eight hex characters of WHAT broke,
// the same on every Mac (`crashFingerprint`). Run by
// .github/workflows/crash-duplicates.yml on a new, edited or reopened issue,
// this finds the fingerprint, labels the issue `crash`, and when an older
// issue already carries the same fingerprint:
//
// - that older issue is OPEN: the new one gets a comment pointing to it, the
//   `duplicate` label and is closed, and the older one gets a comment naming
//   the new report (so its author is heard, and the count of reports is on
//   the issue people work on);
// - that older issue was CLOSED as done: the crash came back. The new issue
//   stays open with a comment pointing to the old one, labelled `regression`.
//
// Every decision is the pure `plan` below: `--self-test` checks it with no
// network, `--dry-run --issue N` reads the real repo and prints the writes.
// The issue text is untrusted: it is only matched against two fixed patterns,
// never echoed into a shell, and only the fingerprint (hex) and issue numbers
// ever reach a comment.

const { client, ensureLabels, readEvent } = require('./lib/github.cjs')

const MARK = '<!-- tc-crash-dupes:linked -->'
const TITLE_RE = /\[crash ([0-9a-f]{8})\]/
const BODY_RE = /<!-- crash-fingerprint: ([0-9a-f]{8}) -->/

/** The fingerprint an issue carries: the title first (what a person sees), then the body's marker. */
const fingerprintOf = (issue) => {
  const t = TITLE_RE.exec(String(issue.title || ''))
  if (t) return t[1]
  const b = BODY_RE.exec(String(issue.body || ''))
  return b ? b[1] : null
}

const labelsOf = (issue) => (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name))

/**
 * What to do with `issue`, given the other issues labelled `crash` and its
 * own comments. The canonical issue is the OLDEST other issue with the same
 * fingerprint that is not itself a duplicate: an open one wins over a closed
 * one, because the open one is where the work is.
 */
const plan = ({ issue, others, comments }) => {
  if (issue.pull_request) return []
  const fp = fingerprintOf(issue)
  if (!fp) return []
  const actions = []
  if (!labelsOf(issue).includes('crash')) actions.push({ do: 'label', name: 'crash' })
  // Once linked, never again: an edit to the issue must not re-close it after
  // a maintainer reopened it on purpose.
  if ((comments || []).some((c) => String(c.body || '').includes(MARK))) return actions
  const same = (others || [])
    .filter((o) => o.number !== issue.number && !o.pull_request && fingerprintOf(o) === fp && !labelsOf(o).includes('duplicate'))
    .filter((o) => o.number < issue.number)
    .sort((a, b) => a.number - b.number)
  const canonical = same.find((o) => o.state === 'open') || same.find((o) => o.state === 'closed' && o.state_reason !== 'not_planned')
  if (!canonical) return actions
  if (canonical.state === 'open') {
    actions.push({ do: 'comment', body: `${MARK}\nThis looks like the same crash as #${canonical.number} (fingerprint \`${fp}\`), so the work happens there. Thank you for reporting it: anything this report adds, such as what you were doing or which version you run, helps on #${canonical.number}.` })
    actions.push({ do: 'label', name: 'duplicate' })
    actions.push({ do: 'close' })
    actions.push({ do: 'comment-on', number: canonical.number, body: `Another report of this crash: #${issue.number} (fingerprint \`${fp}\`).` })
  } else {
    actions.push({ do: 'comment', body: `${MARK}\nThis crash has the same fingerprint (\`${fp}\`) as #${canonical.number}, which was closed as fixed, so it may have come back. Leaving this open.` })
    actions.push({ do: 'label', name: 'regression' })
    actions.push({ do: 'comment-on', number: canonical.number, body: `The same crash was reported again in #${issue.number} (fingerprint \`${fp}\`).` })
  }
  return actions
}

const run = async ({ number, dryRun }) => {
  const gh = client({ dryRun })
  const issue = await gh.call('GET', `/repos/{repo}/issues/${number}`)
  const comments = await gh.all(`/repos/{repo}/issues/${number}/comments`)
  // Issues labelled `crash`, in every state. The label query is eventually
  // consistent (seconds); the issue being run has its fingerprint read
  // directly, so only an older report labelled in the same second is missed,
  // and that one is linked when either is next edited.
  const others = fingerprintOf(issue) ? await gh.all('/repos/{repo}/issues?labels=crash&state=all') : []
  const actions = plan({ issue, others, comments })
  const labelsUsed = actions.filter((a) => a.do === 'label').map((a) => a.name)
  if (labelsUsed.length) await ensureLabels(gh, labelsUsed)
  for (const a of actions) {
    if (a.do === 'label') await gh.call('POST', `/repos/{repo}/issues/${number}/labels`, { labels: [a.name] })
    if (a.do === 'comment') await gh.call('POST', `/repos/{repo}/issues/${number}/comments`, { body: a.body })
    if (a.do === 'close') await gh.call('PATCH', `/repos/{repo}/issues/${number}`, { state: 'closed', state_reason: 'not_planned' })
    if (a.do === 'comment-on') await gh.call('POST', `/repos/{repo}/issues/${a.number}/comments`, { body: a.body })
  }
  console.log(`#${number}: ${actions.length ? actions.map((a) => a.do + (a.name ? ' ' + a.name : '') + (a.number ? ' #' + a.number : '')).join(', ') : 'nothing to do'}`)
  if (dryRun) for (const w of gh.log) console.log('would', w.method, w.url, JSON.stringify(w.body || {}).slice(0, 120))
}

const selfTest = () => {
  let bad = 0
  const ok = (id, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${id}`); if (!cond) bad++ }
  const does = (acts) => acts.map((a) => a.do + (a.name ? ':' + a.name : '') + (a.number ? ':#' + a.number : '')).join(',')
  const crash = (number, over = {}) => ({ number, title: 'Crash: TypeError: x [crash 0a1b2c3d]', body: '<!-- crash-fingerprint: 0a1b2c3d -->\nstack', state: 'open', labels: [{ name: 'crash' }], ...over })

  ok('dupes.1 a first report is only labelled', does(plan({ issue: crash(10, { labels: [] }), others: [], comments: [] })) === 'label:crash')
  ok('dupes.2 a second report of an open crash is closed onto the first, and the first hears of it',
    does(plan({ issue: crash(12), others: [crash(10), crash(12)], comments: [] })) === 'comment,label:duplicate,close,comment-on:#10')
  ok('dupes.3 the OLDEST open report is the canonical one, and a duplicate is never chosen',
    does(plan({ issue: crash(20), others: [crash(11, { labels: [{ name: 'crash' }, { name: 'duplicate' }] }), crash(14), crash(17)], comments: [] })).endsWith('comment-on:#14'))
  ok('dupes.4 a crash closed as fixed and reported again stays open as a regression',
    does(plan({ issue: crash(30), others: [crash(9, { state: 'closed', state_reason: 'completed' })], comments: [] })) === 'comment,label:regression,comment-on:#9')
  ok('dupes.5 a different fingerprint is not a duplicate', does(plan({ issue: crash(31), others: [crash(9, { title: 'Crash: y [crash ffffffff]', body: '' })], comments: [] })) === '')
  ok('dupes.6 linked once, never again (a maintainer may reopen it)', does(plan({ issue: crash(12), others: [crash(10)], comments: [{ body: `${MARK}\nx` }] })) === '')
  ok('dupes.7 a retitled report is still found by the body marker', fingerprintOf({ title: 'it crashed', body: '<!-- crash-fingerprint: 0a1b2c3d -->' }) === '0a1b2c3d')
  ok('dupes.8 an issue with no fingerprint, or a pull request, is left alone',
    does(plan({ issue: { number: 5, title: 'Bug: froze', body: '', labels: [] }, others: [crash(1)], comments: [] })) === '' &&
      does(plan({ issue: crash(6, { pull_request: {} }), others: [crash(1)], comments: [] })) === '')
  ok('dupes.9 an older report closed as not planned is not where a new one goes', does(plan({ issue: crash(40), others: [crash(8, { state: 'closed', state_reason: 'not_planned' })], comments: [] })) === '')
  ok('dupes.10 a newer report is never the canonical one', does(plan({ issue: crash(10), others: [crash(12)], comments: [] })) === '')
  const texts = plan({ issue: crash(12), others: [crash(10)], comments: [] }).map((a) => a.body || '').join('\n')
  ok('dupes.11 the comments have no em dash', !/—/.test(texts))
  if (bad) { console.log(`FAILED: ${bad}`); process.exit(1) }
  console.log('crash-duplicates self-test passed')
}

if (require.main === module) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) selfTest()
  else {
    const i = args.indexOf('--issue')
    const ev = readEvent()
    const number = i >= 0 ? Number(args[i + 1]) : ev.issue && ev.issue.number
    if (!number) { console.log('no issue in the event; nothing to do'); process.exit(0) }
    run({ number, dryRun: args.includes('--dry-run') }).catch((e) => { console.error(e.message); process.exit(1) })
  }
}

module.exports = { plan, fingerprintOf, MARK }
