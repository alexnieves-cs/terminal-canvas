'use strict'
// The weekly feedback digest (M877, FB5): one file per ISO week under
// docs/feedback/, written from the repo's issues, opened as a pull request
// into dev by .github/workflows/feedback-digest.yml.
//
// What counts as feedback: an issue (never a pull request) carrying one of the
// intake labels the forms set (M870: `feedback`, `bug`, `enhancement`),
// opened by someone other than the repository's owner and not by a bot. The
// owner's own issues (the starter issues, a maintainer's notes) are work
// items, not what users said, and a digest that counted them would report
// interest that isn't there.
//
// Each file has four parts: counts, themes (by form, and by where a feedback
// form says it was tried), what shipped in answer (feedback issues closed as
// completed that week), and a `## You asked` list between markers. The release
// notes pull that list: `--you-asked <YYYY-MM-DD>` prints every You asked line
// from the digests of weeks ending after that date.
//
// Issue titles are someone's text; they are flattened and kept from mentioning
// anyone, as known-issues.cjs does. Discussions are not read: they are off in
// this repository, and the file says so rather than implying it looked.
//
// `--self-test` checks the builder offline; `--dry-run` reads the live repo
// and prints the file instead of writing it; `--week YYYY-MM-DD` digests the
// week containing that date instead of the one that just ended.

const { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } = require('fs')
const { join } = require('path')

const DIR = join(__dirname, '..', '..', 'docs', 'feedback')
const FORMS = [
  { label: 'feedback', name: 'Feedback form' },
  { label: 'bug', name: 'Bug reports' },
  { label: 'enhancement', name: 'Feature requests' },
]
const YOU_ASKED_START = '<!-- you-asked:start -->'
const YOU_ASKED_END = '<!-- you-asked:end -->'

const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/@/g, '@​').trim()
const labelsOf = (i) => (i.labels || []).map((l) => (typeof l === 'string' ? l : l.name))
const formOf = (i) => FORMS.find((f) => labelsOf(i).includes(f.label)) || null

// The ISO week (Monday 00:00 UTC to the next Monday) that holds `date`.
const weekOf = (date) => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const start = new Date(d)
  start.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  const end = new Date(start)
  end.setUTCDate(start.getUTCDate() + 7)
  // ISO week number: the week holding that year's first Thursday is week 1.
  const thursday = new Date(start)
  thursday.setUTCDate(start.getUTCDate() + 3)
  const jan1 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1))
  const week = Math.floor((thursday - jan1) / 86400000 / 7) + 1
  const id = `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
  return { id, start, end }
}

const within = (iso, { start, end }) => iso && new Date(iso) >= start && new Date(iso) < end

// The "Where did you try it?" answer from the feedback form's body.
const triedIn = (body) => {
  const m = String(body || '').match(/### Where did you try it\?\s*\n+([^\n#]+)/)
  const v = m ? m[1].trim() : ''
  return v && v !== '_No response_' ? clean(v) : 'not said'
}

const isFeedback = (i, owner) => !i.pull_request && formOf(i) !== null &&
  i.user && i.user.type !== 'Bot' && String(i.user.login).toLowerCase() !== String(owner).toLowerCase()

const buildDigest = ({ issues, week, owner, repo = 'alexnieves-cs/terminal-canvas', discussions = false }) => {
  const mine = issues.filter((i) => isFeedback(i, owner))
  const opened = mine.filter((i) => within(i.created_at, week))
  const shipped = mine.filter((i) => i.state === 'closed' && i.state_reason !== 'not_planned' && within(i.closed_at, week))
  const closedOther = mine.filter((i) => i.state === 'closed' && i.state_reason === 'not_planned' && within(i.closed_at, week))
  const stillOpen = mine.filter((i) => i.state === 'open' && new Date(i.created_at) < week.end)
  const link = (i) => `[#${i.number}](https://github.com/${repo}/issues/${i.number}) ${clean(i.title)}`
  const day = (d) => d.toISOString().slice(0, 10)
  const last = new Date(week.end)
  last.setUTCDate(last.getUTCDate() - 1)

  const out = [`# Feedback, week ${week.id} (${day(week.start)} to ${day(last)})`, '']
  out.push('Written by `.github/workflows/feedback-digest.yml` from issues opened through the forms by people other than the maintainer. ' +
    (discussions ? 'Discussions are on but are not read yet.' : 'Discussions are off in this repository, so they are not read.'), '')

  out.push('## Counts', '')
  out.push(`- Opened this week: ${opened.length}`)
  out.push(`- Closed with a fix or a change: ${shipped.length}`)
  out.push(`- Closed without a change: ${closedOther.length}`)
  out.push(`- Still open at the end of the week: ${stillOpen.length}`, '')

  out.push('## Themes', '')
  if (opened.length === 0) {
    out.push('Nobody opened feedback, a bug report or a feature request this week.', '')
  } else {
    for (const f of FORMS) {
      const rows = opened.filter((i) => formOf(i) === f)
      if (rows.length === 0) continue
      out.push(`**${f.name}** (${rows.length})`, '')
      if (f.label === 'feedback') {
        const where = {}
        for (const i of rows) (where[triedIn(i.body)] = where[triedIn(i.body)] || []).push(i)
        for (const [place, list] of Object.entries(where).sort((a, b) => b[1].length - a[1].length)) {
          out.push(`- Tried in ${place}: ${list.length}`)
          for (const i of list) out.push(`  - ${link(i)}`)
        }
      } else {
        for (const i of rows) out.push(`- ${link(i)}`)
      }
      out.push('')
    }
  }

  out.push('## What shipped in answer', '')
  out.push(shipped.length ? shipped.map((i) => `- ${link(i)}`).join('\n') : 'Nothing was closed with a change this week.', '')

  out.push('## You asked', '')
  out.push('The release notes pull these lines (`node .github/scripts/feedback-digest.cjs --you-asked <date>`).', '')
  out.push(YOU_ASKED_START)
  out.push(shipped.length ? shipped.map((i) => `- ${clean(i.title)} ([#${i.number}](https://github.com/${repo}/issues/${i.number}))`).join('\n') : '_Nothing yet._')
  out.push(YOU_ASKED_END, '')
  return out.join('\n')
}

// Every You asked line from digests of weeks that END after `since`.
const youAsked = (files, since) => {
  const lines = []
  for (const { name, text } of files) {
    const m = name.match(/^(\d{4})-W(\d{2})\.md$/)
    if (!m) continue
    const range = text.match(/\((\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})\)/)
    if (!range || range[2] < since) continue
    const a = text.indexOf(YOU_ASKED_START)
    const b = text.indexOf(YOU_ASKED_END)
    if (a < 0 || b < a) continue
    for (const l of text.slice(a + YOU_ASKED_START.length, b).split('\n')) if (/^- /.test(l)) lines.push(l)
  }
  return lines
}

const run = async ({ dryRun, weekDate }) => {
  const { client } = require('./lib/github.cjs')
  const gh = client({ dryRun })
  // Default: the week that ended most recently (the run is on Monday).
  const ref = weekDate ? new Date(`${weekDate}T12:00:00Z`) : new Date(Date.now() - 7 * 86400000)
  const week = weekOf(ref)
  const repoInfo = await gh.call('GET', '/repos/{repo}')
  const issues = await gh.all(`/repos/{repo}/issues?state=all&since=${week.start.toISOString()}`)
  // `since` filters by update time; an issue still open from before the week
  // is counted as "still open" too, so read the open ones as well.
  const open = await gh.all('/repos/{repo}/issues?state=open')
  const seen = new Map()
  for (const i of [...issues, ...open]) seen.set(i.number, i)
  const text = buildDigest({ issues: [...seen.values()], week, owner: repoInfo.owner.login, repo: gh.repo, discussions: !!repoInfo.has_discussions })
  if (dryRun) { console.log(text); return }
  mkdirSync(DIR, { recursive: true })
  writeFileSync(join(DIR, `${week.id}.md`), text)
  console.log(`wrote docs/feedback/${week.id}.md`)
  if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `week=${week.id}\n`, { flag: 'a' })
}

const selfTest = () => {
  let bad = 0
  const ok = (id, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${id}`); if (!cond) bad++ }
  const week = weekOf(new Date('2026-12-16T09:00:00Z'))
  ok('digest.week.1 a Wednesday falls in the ISO week Monday to Monday', week.id === '2026-W51' && week.start.toISOString().startsWith('2026-12-14') && week.end.toISOString().startsWith('2026-12-21'))
  ok('digest.week.2 the turn of the year takes the week of its Thursday', weekOf(new Date('2027-01-01T00:00:00Z')).id === '2026-W53' && weekOf(new Date('2026-01-01T00:00:00Z')).id === '2026-W01')
  const user = { login: 'someone', type: 'User' }
  const issues = [
    { number: 1, title: 'Feedback: slow @bob', labels: [{ name: 'feedback' }], user, state: 'open', created_at: '2026-12-15T10:00:00Z', body: '### Where did you try it?\n\nThe live demo in the browser\n\n### x' },
    { number: 2, title: 'Bug: crash\nnow', labels: ['bug'], user, state: 'closed', state_reason: 'completed', created_at: '2026-12-15T10:00:00Z', closed_at: '2026-12-17T10:00:00Z' },
    { number: 3, title: 'Idea: zoom', labels: [{ name: 'enhancement' }], user, state: 'closed', state_reason: 'not_planned', created_at: '2026-12-01T10:00:00Z', closed_at: '2026-12-16T10:00:00Z' },
    { number: 4, title: 'Starter issue', labels: [{ name: 'enhancement' }, { name: 'good first issue' }], user: { login: 'Owner', type: 'User' }, state: 'open', created_at: '2026-12-15T10:00:00Z' },
    { number: 5, title: 'Bump x', labels: [{ name: 'dependencies' }], user: { login: 'dependabot[bot]', type: 'Bot' }, state: 'open', created_at: '2026-12-15T10:00:00Z' },
    { number: 6, title: 'a PR', labels: [{ name: 'bug' }], user, state: 'open', created_at: '2026-12-15T10:00:00Z', pull_request: {} },
    { number: 7, title: 'Old bug', labels: [{ name: 'bug' }], user, state: 'open', created_at: '2026-11-01T10:00:00Z' },
  ]
  const d = buildDigest({ issues, week, owner: 'owner' })
  ok('digest.count.1 counts leave out the owner, bots and pull requests', d.includes('Opened this week: 2') && d.includes('Closed with a fix or a change: 1') &&
    d.includes('Closed without a change: 1') && d.includes('Still open at the end of the week: 2') && !d.includes('#4)') && !d.includes('#5') && !d.includes('#6'))
  ok('digest.theme.1 feedback is grouped by where it was tried', d.includes('- Tried in The live demo in the browser: 1'))
  ok('digest.clean.1 a title cannot break a line or mention anyone', d.includes('Feedback: slow @​bob') && d.includes('Bug: crash now'))
  ok('digest.ship.1 only a completed close is shipped in answer, and it is the You asked line', youAsked([{ name: `${week.id}.md`, text: d }], '2026-12-01').join('|') === '- Bug: crash now ([#2](https://github.com/alexnieves-cs/terminal-canvas/issues/2))')
  ok('digest.since.1 You asked skips weeks that ended before the date', youAsked([{ name: `${week.id}.md`, text: d }], '2026-12-25').length === 0)
  const empty = buildDigest({ issues: [], week, owner: 'owner' })
  ok('digest.empty.1 an empty week says so in words, not a blank table', empty.includes('Nobody opened feedback') && empty.includes('Nothing was closed with a change') && empty.includes('_Nothing yet._') && empty.includes('Discussions are off'))
  ok('digest.dash.1 no em dash', !/—/.test(d + empty))
  if (bad) { console.log(`FAILED: ${bad}`); process.exit(1) }
  console.log('feedback-digest self-test passed')
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const at = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined }
  if (args.includes('--self-test')) selfTest()
  else if (args.includes('--you-asked')) {
    const since = at('--you-asked') || '0000-00-00'
    const files = existsSync(DIR) ? readdirSync(DIR).map((name) => ({ name, text: readFileSync(join(DIR, name), 'utf8') })) : []
    console.log(youAsked(files, since).join('\n'))
  } else run({ dryRun: args.includes('--dry-run'), weekDate: at('--week') }).catch((e) => { console.error(e.message); process.exit(1) })
}

module.exports = { buildDigest, youAsked, weekOf, triedIn, clean, selfTest }
