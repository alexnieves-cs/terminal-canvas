/* `npm run eight`: where the One zoom run stands, in one screen (M1054).

   npm run eight               each lane, the open pull requests, whether dev is green
   npm run eight -- pr <n>     would the "line" check pass on that pull request
   npm run eight -- tables     rebuild the shared tables here (dev does it by itself)

   Read-only, except `tables`, which writes two files in this checkout. It asks
   GitHub through `gh api`; with no answer it says so and prints what it has. A
   lane with an open pull request is shown from that branch's state file, which
   is newer than dev's.

   DEV IS GREEN is read off the last FINISHED `verify` run of a push to dev, not
   off dev's newest commit: the commit that rebuilds the tables starts no run,
   and two merges a minute apart cancel the first one's. What it covers is named. */
'use strict'
const { join } = require('node:path')
const { spawnSync } = require('node:child_process')
const T = require('./tables.cjs')
const P = require('./pr.cjs')

const ROOT = join(__dirname, '..', '..')

const api = (path) => {
  const r = spawnSync('gh', ['api', `repos/{owner}/{repo}/${path}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.error || r.status !== 0) return { error: (r.error ? r.error.message : r.stderr).trim().split('\n').pop() || 'no answer' }
  try { return { value: JSON.parse(r.stdout) } } catch { return { error: 'the answer was not JSON' } }
}

/* passed, failed, running, or none: a check that has not started is not a pass. */
const checkWord = (runs, name) => {
  const mine = runs.filter((r) => r.name === name).sort((a, b) => b.id - a.id)[0]
  if (!mine) return 'none'
  if (mine.status !== 'completed') return 'running'
  return mine.conclusion === 'success' ? 'passed' : 'failed'
}

const devLine = (runs) => {
  const done = runs.filter((r) => r.status === 'completed' && r.conclusion !== 'cancelled' && r.conclusion !== 'skipped')
  const last = done[0]
  if (!last) return 'dev: unknown, no finished run was found'
  const newer = runs.slice(0, runs.indexOf(last)).filter((r) => r.status !== 'completed').length
  return `dev: ${last.conclusion === 'success' ? 'GREEN' : 'RED'} at ${last.head_sha.slice(0, 8)}${newer ? ', and a newer run is going' : ''}  ${last.html_url}`
}

const laneText = ({ id, name, finished, state }, pulls) => {
  const open = pulls.length ? `  open: ${pulls.map((p) => `#${p}`).join(' ')}` : ''
  const lines = [`${id.padEnd(4)} ${name}${finished ? ' (finished)' : ''}${open}`]
  if (!state) lines.push('       no state file yet')
  else {
    lines.push(`       done ${(state.done || []).length}, next: ${(state.next || [])[0] || 'nothing listed'}`)
    for (const b of state.blocked || []) lines.push(`       BLOCKED: ${b}`)
  }
  return lines.join('\n')
}

const show = () => {
  const lanes = T.lanesIn(ROOT)
  const answer = api('pulls?state=open&base=dev&per_page=100')
  if (!answer.error && !Array.isArray(answer.value)) answer.error = 'the answer was not a list'
  const pulls = (answer.error ? [] : answer.value).map((p) => ({ number: p.number, title: p.title, draft: p.draft, sha: p.head.sha, branch: p.head.ref, lane: P.parseBody(p.body).lane }))
  for (const lane of lanes) {
    const mine = pulls.filter((p) => p.lane === lane.id)
    const newest = mine.sort((a, b) => b.number - a.number)[0]
    const file = newest && api(`contents/docs/eight/state/${lane.id}.md?ref=${newest.sha}`)
    if (file && file.value && file.value.content) lane.state = T.parseState(Buffer.from(file.value.content, 'base64').toString('utf8'))
    console.log(laneText(lane, mine.map((p) => p.number)))
  }
  console.log('\nOpen pull requests into dev')
  if (answer.error) console.log(`  not known: ${answer.error}`)
  else if (pulls.length === 0) console.log('  none')
  for (const p of pulls) {
    const checks = api(`commits/${p.sha}/check-runs?per_page=100`)
    const runs = (checks.value && checks.value.check_runs) || []
    const words = checks.error ? 'checks not known' : `verify ${checkWord(runs, 'verify')}, line ${checkWord(runs, 'line')}`
    console.log(`  #${p.number} ${(p.lane || '-').padEnd(4)} ${words}${p.draft ? ', draft' : ''}  ${p.title}`)
  }
  const runs = api('actions/workflows/verify.yml/runs?branch=dev&event=push&per_page=20')
  console.log(`\n${runs.error ? `dev: not known: ${runs.error}` : devLine((runs.value && runs.value.workflow_runs) || [])}`)
  // A rebuild that failed leaves the tables behind with nothing red on any pull request.
  const built = api('actions/workflows/roadmap.yml/runs?branch=dev&per_page=10')
  const last = ((built.value && built.value.workflow_runs) || []).find((r) => r.status === 'completed' && r.conclusion !== 'cancelled')
  if (last && last.conclusion !== 'success') console.log(`the built tables: the last rebuild FAILED  ${last.html_url}`)
  return 0
}

module.exports = { checkWord, devLine, laneText }

if (require.main === module) {
  const [verb, ...rest] = process.argv.slice(2)
  const other = { pr: 'pr.cjs', tables: 'tables.cjs' }[verb]
  if (verb === undefined) process.exitCode = show()
  else if (other) process.exitCode = spawnSync(process.execPath, [join(__dirname, other), ...rest], { stdio: 'inherit' }).status ?? 1
  else { console.log(`no such command: ${verb}. Try: npm run eight, npm run eight -- pr <number>, npm run eight -- tables`); process.exitCode = 1 }
}
