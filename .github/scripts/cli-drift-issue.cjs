'use strict'
// Turns the weekly drift report (scripts/cli-drift.cjs, M842) into ONE issue
// labelled cli-drift: opened or updated when a watched CLI drifted, closed
// with a comment when a later week finds none. Same shape as nightly-red.cjs.

const fs = require('fs')
const { client, ensureLabels } = require('./lib/github.cjs')

const LABEL = 'cli-drift'
const TITLE = 'An agent CLI changed under the app'

const run = async ({ dir, dryRun }) => {
  const gh = client({ dryRun })
  const runUrl = `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${gh.repo}/actions/runs/${process.env.GITHUB_RUN_ID || ''}`
  const data = JSON.parse(fs.readFileSync(`${dir}/report.json`, 'utf8'))
  const text = fs.readFileSync(`${dir}/report.md`, 'utf8').trim()
  const date = new Date().toISOString().slice(0, 10)
  const open = (await gh.all(`/repos/{repo}/issues?state=open&labels=${LABEL}`)).filter((i) => !i.pull_request).sort((a, b) => a.number - b.number)
  if (data.drift === 0) {
    for (const i of open) {
      await gh.call('POST', `/repos/{repo}/issues/${i.number}/comments`, { body: `No drift on ${date}: [the run](${runUrl}). Closing.` })
      await gh.call('PATCH', `/repos/{repo}/issues/${i.number}`, { state: 'closed', state_reason: 'completed' })
      console.log(`closed #${i.number}`)
    }
    if (!open.length) console.log('no drift, and nothing was open')
  } else {
    const body = `<!-- tc-cli-drift: opened and closed by .github/workflows/cli-drift.yml -->\n${text}\n\n[The run](${runUrl}). A preset or flag change is app behaviour, so it goes through a normal PR (and \`verify:meta agent-support.*\` keeps the guide in step).`
    await ensureLabels(gh, [LABEL])
    if (open.length) {
      await gh.call('PATCH', `/repos/{repo}/issues/${open[0].number}`, { body })
      await gh.call('POST', `/repos/{repo}/issues/${open[0].number}/comments`, { body: `Still drifting on ${date}: [the run](${runUrl}).` })
      console.log(`updated #${open[0].number}`)
    } else {
      const made = await gh.call('POST', '/repos/{repo}/issues', { title: TITLE, body, labels: [LABEL] })
      console.log(dryRun ? 'would open the issue' : `opened #${made.number}`)
    }
  }
  if (dryRun) for (const w of gh.log) console.log('would', w.method, w.url, JSON.stringify(w.body || {}).slice(0, 200))
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const i = args.indexOf('--dir')
  run({ dir: i >= 0 ? args[i + 1] : 'out/cli-drift', dryRun: args.includes('--dry-run') }).catch((e) => { console.error(e.message); process.exit(1) })
}
