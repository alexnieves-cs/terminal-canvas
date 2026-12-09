'use strict'
// Issue intake (M870, FB4): label a new issue by the form it came from, and
// ask once for the app and macOS versions when a bug report lacks them.
//
// Run by .github/workflows/issue-intake.yml on `issues` (opened, edited,
// reopened) and `issue_comment` (created). Every decision is a pure function
// below, so `node .github/scripts/issue-intake.cjs --self-test` checks them
// with no network, and `--dry-run --issue N` runs the real reads against a
// live issue and prints the writes instead of making them.
//
// The issue text is untrusted (anyone can open an issue). It is only ever
// parsed here, never echoed into a shell or a comment.

const { client, ensureLabels, readEvent } = require('./lib/github.cjs')

const MARK = '<!-- tc-intake:ask-versions -->'

// An issue form renders each field as `### <label>` followed by the answer, or
// `_No response_` for an optional field left empty. The labels below are the
// ones in .github/ISSUE_TEMPLATE; a form whose labels change must change here
// too (the self-test reads the templates to catch that).
const FORMS = [
  { label: 'bug', template: 'bug_report.yml', heads: ['Terminal Canvas version', 'Steps to reproduce'], title: /^bug\b/i },
  { label: 'enhancement', template: 'feature_request.yml', heads: ['What would help'], title: /^(idea|feature)\b/i },
  { label: 'feedback', template: 'feedback.yml', heads: ['Where did you try it?'], title: /^feedback\b/i },
]

const sections = (body) => {
  const out = {}
  const parts = String(body || '').split(/^###[ \t]+(.+?)[ \t]*$/m)
  for (let i = 1; i < parts.length; i += 2) {
    const v = parts[i + 1].trim()
    out[parts[i].trim()] = v === '_No response_' ? '' : v
  }
  return out
}

// The form an issue came from: by its headings first (a form fills them in
// whatever the title says), then by the title prefix the form starts with,
// for a blank issue someone titled by hand.
const formOf = (issue) => {
  const s = sections(issue.body)
  for (const f of FORMS) if (f.heads.every((h) => h in s)) return f
  const title = String(issue.title || '')
  for (const f of FORMS) if (f.title.test(title)) return f
  return null
}

const APP_RE = /\b\d+\.\d+(\.\d+)?\b/
const MAC_RE = /\b(mac\s?os|os\s?x)\s*\d+|\b(sonoma|sequoia|ventura|monterey|tahoe|big sur)\b|\b1[0-9]\.\d+(\.\d+)?\b|\b2[6-9](\.\d+)?\b/i
const MAC_FIELD_RE = /\d|sonoma|sequoia|ventura|monterey|tahoe|big sur/i

// What is still missing. A form's own fields count first; failing that, the
// versions written anywhere in the body or in the author's own comments,
// because a person answering the reply usually writes a comment, not an edit.
const missingVersions = (issue, authorComments = []) => {
  const s = sections(issue.body)
  const free = [issue.body || '', ...authorComments].join('\n')
  const appField = s['Terminal Canvas version'] || ''
  const macField = s['macOS version'] || ''
  const missing = []
  if (!APP_RE.test(appField) && !/terminal canvas\s*v?\d+\.\d+|\bv?\d+\.\d+\.\d+\b/i.test(free)) missing.push('app')
  if (!MAC_FIELD_RE.test(macField) && !MAC_RE.test(free)) missing.push('macos')
  return missing
}

const ASK = [
  MARK,
  'Thanks for the report. Two details are missing, and they decide where to look first:',
  '',
  '- **Terminal Canvas version**: shown in the About window, or the tag you built from.',
  '- **macOS version**: Apple menu, then About This Mac.',
  '',
  'Please edit the issue or add a comment with both. This reply is automatic and is sent only once.',
].join('\n')

// The whole decision, given what the API says now. Returns the writes.
const plan = ({ issue, comments }) => {
  const actions = []
  if (issue.pull_request) return actions
  const labels = new Set((issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name)))
  const form = formOf(issue)
  if (form && !labels.has(form.label)) actions.push({ do: 'label', name: form.label })
  const isBug = form ? form.label === 'bug' : labels.has('bug')
  if (!isBug || issue.state === 'closed') return actions
  const author = issue.user && issue.user.login
  const authorText = comments.filter((c) => c.user && c.user.login === author).map((c) => c.body || '')
  const missing = missingVersions(issue, authorText)
  const asked = comments.some((c) => String(c.body || '').includes(MARK))
  if (missing.length) {
    if (!asked) actions.push({ do: 'comment', body: ASK })
    if (!labels.has('needs-info')) actions.push({ do: 'label', name: 'needs-info' })
  } else if (labels.has('needs-info') && asked) {
    // Only take off a needs-info this script put on: a maintainer's own
    // needs-info, for some other detail, is left alone.
    actions.push({ do: 'unlabel', name: 'needs-info' })
  }
  return actions
}

const run = async ({ number, dryRun }) => {
  const gh = client({ dryRun })
  const issue = await gh.call('GET', `/repos/{repo}/issues/${number}`)
  const comments = await gh.all(`/repos/{repo}/issues/${number}/comments`)
  const actions = plan({ issue, comments })
  const labelsUsed = actions.filter((a) => a.do === 'label').map((a) => a.name)
  if (labelsUsed.length) await ensureLabels(gh, labelsUsed)
  for (const a of actions) {
    if (a.do === 'label') await gh.call('POST', `/repos/{repo}/issues/${number}/labels`, { labels: [a.name] })
    if (a.do === 'unlabel') await gh.call('DELETE', `/repos/{repo}/issues/${number}/labels/${encodeURIComponent(a.name)}`).catch((e) => { if (e.status !== 404) throw e })
    if (a.do === 'comment') await gh.call('POST', `/repos/{repo}/issues/${number}/comments`, { body: a.body })
  }
  console.log(`#${number}: ${actions.length ? actions.map((a) => a.do + (a.name ? ' ' + a.name : '')).join(', ') : 'nothing to do'}`)
  if (dryRun) for (const w of gh.log) console.log('would', w.method, w.url, JSON.stringify(w.body || {}).slice(0, 120))
}

const selfTest = () => {
  const fs = require('fs')
  const path = require('path')
  let bad = 0
  const ok = (id, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${id}`); if (!cond) bad++ }
  const bugBody = (app, mac) => `### What happened, and what you expected instead\n\nIt froze\n\n### Steps to reproduce\n\n1. open\n\n### Terminal Canvas version\n\n${app}\n\n### macOS version\n\n${mac}\n\n### Chip\n\nApple silicon`
  const bug = (app, mac, extra = {}) => ({ title: 'Bug: froze', body: bugBody(app, mac), labels: [], state: 'open', user: { login: 'a' }, ...extra })
  const does = (acts) => acts.map((a) => a.do + (a.name ? ':' + a.name : '')).sort().join(',')

  // Every form's headings must exist in its template, or the label is never found.
  const dir = path.join(__dirname, '..', 'ISSUE_TEMPLATE')
  for (const f of FORMS) {
    const yml = fs.readFileSync(path.join(dir, f.template), 'utf8')
    ok(`intake.form.${f.label} headings are in ${f.template}`, f.heads.every((h) => yml.includes(`label: ${h}`) || yml.includes(`label: "${h}"`)))
  }
  ok('intake.form.bug-fields bug form still asks for both versions', ['Terminal Canvas version', 'macOS version'].every((h) => fs.readFileSync(path.join(dir, 'bug_report.yml'), 'utf8').includes(`label: ${h}`)))

  ok('intake.1 complete bug report is labelled and not asked', does(plan({ issue: bug('6.4.0', 'macOS 15.1'), comments: [] })) === 'label:bug')
  ok('intake.2 missing app version asks once and marks needs-info', does(plan({ issue: bug('_No response_', 'macOS 15.1'), comments: [] })) === 'comment,label:bug,label:needs-info')
  ok('intake.3 junk version counts as missing', does(plan({ issue: bug('latest', 'mac'), comments: [] })) === 'comment,label:bug,label:needs-info')
  ok('intake.4 never asks twice', does(plan({ issue: bug('', '', { labels: [{ name: 'bug' }, { name: 'needs-info' }] }), comments: [{ user: { login: 'b' }, body: ASK }] })) === '')
  ok('intake.5 author comment with both versions lifts needs-info',
    does(plan({ issue: bug('', '', { labels: [{ name: 'bug' }, { name: 'needs-info' }] }), comments: [{ user: { login: 'b' }, body: ASK }, { user: { login: 'a' }, body: 'Terminal Canvas 6.4.0 on macOS 15.2' }] })) === 'unlabel:needs-info')
  ok('intake.6 someone else\'s comment does not count', does(plan({ issue: bug('', '', { labels: [{ name: 'bug' }, { name: 'needs-info' }] }), comments: [{ user: { login: 'b' }, body: ASK }, { user: { login: 'c' }, body: '6.4.0, macOS 15' }] })) === '')
  ok('intake.7 a needs-info the script did not add is left alone', does(plan({ issue: bug('6.4.0', '15.1', { labels: [{ name: 'bug' }, { name: 'needs-info' }] }), comments: [] })) === '')
  ok('intake.8 feature form gets enhancement, no ask', does(plan({ issue: { title: 'Idea: x', body: '### What you were trying to do, and what got in the way\n\nx\n\n### What would help\n\ny', labels: [], state: 'open' }, comments: [] })) === 'label:enhancement')
  ok('intake.9 feedback form gets feedback', does(plan({ issue: { title: 'Feedback: x', body: '### Where did you try it?\n\nThe live demo in the browser\n\n### What were you trying to do, and what got in the way?\n\nz', labels: [], state: 'open' }, comments: [] })) === 'label:feedback')
  ok('intake.10 blank issue titled Bug: with versions in prose', does(plan({ issue: { title: 'Bug: crash', body: 'Crashes on 6.3.0, Sonoma', labels: [], state: 'open', user: { login: 'a' } }, comments: [] })) === 'label:bug')
  ok('intake.11 blank issue with no form is left alone', does(plan({ issue: { title: 'hello', body: 'hi', labels: [], state: 'open' }, comments: [] })) === '')
  ok('intake.12 pull requests are ignored', does(plan({ issue: { ...bug('', ''), pull_request: {} }, comments: [] })) === '')
  ok('intake.13 the reply has no em dash', !/—/.test(ASK))
  if (bad) { console.log(`FAILED: ${bad}`); process.exit(1) }
  console.log('issue-intake self-test passed')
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

module.exports = { plan, formOf, missingVersions, sections, ASK, MARK }
