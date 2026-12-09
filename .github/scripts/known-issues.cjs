'use strict'
// The Known issues list (M870, FB4): ONE open issue, labelled
// `known-issues-list`, whose body is rebuilt from every open issue labelled
// `known-issue`. A maintainer adds or removes that label; this keeps the list.
//
// Run by .github/workflows/known-issues.yml when a label changes, an issue is
// closed, reopened or renamed, by hand, and once a day as a backstop.
// `--self-test` checks the body builder offline; `--dry-run` reads the live
// repo and prints what it would write.

const { client, ensureLabels } = require('./lib/github.cjs')

const LIST_LABEL = 'known-issues-list'
const ITEM_LABEL = 'known-issue'
const TITLE = 'Known issues'

// A known issue's title is someone's text. In a Markdown list item the only
// harm it can do is break the line or ping people, so it is flattened and an
// @ is kept from becoming a mention.
const clean = (s) => String(s || '').replace(/\s+/g, ' ').replace(/@/g, '@​').trim()

const buildBody = (items, now = new Date(), repo = process.env.GITHUB_REPOSITORY || 'alexnieves-cs/terminal-canvas') => {
  const rows = items
    .filter((i) => !i.pull_request)
    .sort((a, b) => a.number - b.number)
    .map((i) => `- #${i.number} ${clean(i.title)}`)
  return [
    '<!-- tc-known-issues: this body is rewritten by .github/workflows/known-issues.yml. Edits here are lost; label an issue `known-issue` instead. -->',
    'Problems we know about and are working on. Each line links to its issue, where any workaround is written down.',
    '',
    rows.length ? rows.join('\n') : '_Nothing known right now._',
    '',
    `Found something that is not here? [Report a bug](https://github.com/${repo}/issues/new?template=bug_report.yml). Help with setup is in the [guide](https://alexnieves-cs.github.io/terminal-canvas/docs/).`,
    '',
    `<sub>Updated ${now.toISOString().slice(0, 10)}.</sub>`,
  ].join('\n')
}

// Compare without the date line, so a run that changes nothing writes nothing.
const sameList = (a, b) => String(a || '').replace(/<sub>Updated .*<\/sub>/, '') === String(b || '').replace(/<sub>Updated .*<\/sub>/, '')

const run = async ({ dryRun }) => {
  const gh = client({ dryRun })
  await ensureLabels(gh, [LIST_LABEL, ITEM_LABEL])
  const items = await gh.all(`/repos/{repo}/issues?state=open&labels=${ITEM_LABEL}`)
  // The issues list is eventually consistent: an issue created seconds ago
  // can be missing from a label query (measured: the second of two runs 10 s
  // apart made a duplicate). So an empty answer is asked again before a new
  // list is made, and any duplicate that still slips through is closed below.
  const listsNow = () => gh.all(`/repos/{repo}/issues?state=open&labels=${LIST_LABEL}`).then((r) => r.filter((i) => !i.pull_request).sort((a, b) => a.number - b.number))
  let lists = await listsNow()
  if (!lists.length && !dryRun) { await new Promise((r) => setTimeout(r, 15000)); lists = await listsNow() }
  const body = buildBody(items)
  let list = lists[0]
  for (const extra of lists.slice(1)) {
    await gh.call('POST', `/repos/{repo}/issues/${extra.number}/comments`, { body: `A second copy of #${list.number}, closed by the known-issues workflow.` })
    await gh.call('PATCH', `/repos/{repo}/issues/${extra.number}`, { state: 'closed', state_reason: 'not_planned', labels: [] })
    console.log(`closed duplicate #${extra.number}`)
  }
  if (!list) {
    list = await gh.call('POST', '/repos/{repo}/issues', { title: TITLE, body, labels: [LIST_LABEL] })
    console.log(dryRun ? 'would create the Known issues issue' : `created the Known issues issue #${list.number}`)
  } else if (!sameList(list.body, body)) {
    await gh.call('PATCH', `/repos/{repo}/issues/${list.number}`, { body })
    console.log(`updated #${list.number}: ${items.length} known`)
  } else {
    console.log(`#${list.number} already lists the ${items.length} known`)
  }
  // Pinning is a GraphQL mutation. It is best effort: GITHUB_TOKEN may not be
  // allowed to pin, three issues are already pinned, or it is pinned already.
  // The list is still found by its label and its title either way.
  if (list && list.node_id && !dryRun) {
    try {
      await gh.call('POST', `${process.env.GITHUB_GRAPHQL_URL || 'https://api.github.com/graphql'}`, { query: 'mutation($id:ID!){pinIssue(input:{issueId:$id}){issue{number}}}', variables: { id: list.node_id } })
    } catch (e) {
      console.log(`could not pin (left as is): ${e.message.slice(0, 160)}`)
    }
  }
  if (dryRun) for (const w of gh.log) console.log('would', w.method, w.url, JSON.stringify(w.body || {}).slice(0, 160))
}

const selfTest = () => {
  let bad = 0
  const ok = (id, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${id}`); if (!cond) bad++ }
  const b = buildBody([{ number: 9, title: 'Second' }, { number: 3, title: 'First\nline @alex' }, { number: 5, title: 'a PR', pull_request: {} }], new Date('2026-12-10'))
  ok('known.1 listed by number', b.indexOf('#3 ') < b.indexOf('#9 '))
  ok('known.2 a title cannot break the line or mention anyone', b.includes('- #3 First line @​alex'))
  ok('known.3 pull requests are not listed', !b.includes('#5'))
  ok('known.4 empty list says so', buildBody([]).includes('Nothing known right now'))
  ok('known.5 the date alone is not a change', sameList(buildBody([], new Date('2026-12-10')), buildBody([], new Date('2026-12-11'))))
  ok('known.6 no em dash', !/—/.test(b))
  if (bad) { console.log(`FAILED: ${bad}`); process.exit(1) }
  console.log('known-issues self-test passed')
}

if (require.main === module) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) selfTest()
  else run({ dryRun: args.includes('--dry-run') }).catch((e) => { console.error(e.message); process.exit(1) })
}

module.exports = { buildBody, sameList, clean }
