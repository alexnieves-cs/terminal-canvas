#!/usr/bin/env node
/* M885 (IN5). The release train: one dispatch prepares the pull request that
   moves main, so a release is that dispatch, one merge, then release.yml.

   Usage (release-train.yml runs it on a checkout of the candidate sha):
     node scripts/release-train.cjs <sha>
   Env: GITHUB_TOKEN, GITHUB_REPOSITORY, optional GITHUB_STEP_SUMMARY.

   WHY A WORKFLOW AND NOT A SESSION. 6.4.1's main moved through a hand-built
   pull request (#208), because a Claude session's proxy refuses the merges
   endpoint and new refs. A workflow's own token can make the branch, so the
   steps that were done by hand live here once:

   1. GATE. The candidate is the sha the full harness (verify-full.yml) and the
      soak (soak.yml, a dispatched or scheduled run, never the ten-minute
      pull-request smoke) BOTH passed. Any other sha is refused by name, so a
      dev commit that arrived after the runs can't ride along untested.
   2. NOTES. package.json at that sha names the version, and
      docs/release-notes/<version>.md must exist: the pull request's body IS
      those notes, written for users, plus an upgrade note. No notes, no train.
   3. BRANCH. `release/<version>` is created at the sha (an existing one at the
      same sha is reused; at another sha it is refused, never moved).
   4. PULL REQUEST into main, titled "release: <version>", to be merged with a
      MERGE COMMIT (a squash would leave main's history apart from dev's and the
      carry-back in release.yml would merge unrelated histories). If the
      repository does not let Actions open pull requests, the run stays green,
      says so, and the summary carries the one link that opens it by hand.

   The pure parts (gate, body) are exported for verify:release-train. */
const { readFileSync, existsSync, appendFileSync } = require('node:fs')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')

// A run counts only if it ran on exactly this sha and succeeded. The soak's
// pull_request trigger is a ten-minute smoke of its own files, not a soak.
function gate(sha, verifyFullRuns, soakRuns) {
  const passed = (runs, events) => (runs || []).find((r) => r.head_sha === sha && r.status === 'completed' &&
    r.conclusion === 'success' && events.includes(r.event)) || null
  const verifyFull = passed(verifyFullRuns, ['workflow_dispatch', 'schedule'])
  const soak = passed(soakRuns, ['workflow_dispatch', 'schedule'])
  const missing = []
  if (!verifyFull) missing.push(`no green verify-full run on ${sha.slice(0, 7)}; dispatch verify-full.yml on dev at that sha`)
  if (!soak) missing.push(`no green soak on ${sha.slice(0, 7)}; dispatch soak.yml on dev at that sha (the pull-request smoke does not count)`)
  return { ok: missing.length === 0, verifyFull, soak, missing }
}

function upgradeNote(version) {
  return [
    '## Upgrading',
    '',
    `- **Homebrew:** \`brew upgrade --cask terminal-canvas\` moves you to ${version} once the release is out.`,
    '- **Download:** open the new DMG for your Mac\'s chip and drag Terminal Canvas into Applications, replacing the old one.',
    '- Your canvases, settings and history are kept: they live outside the app, so replacing it changes nothing you made.',
    '- The app checks for a newer version when it opens (Settings, "Check for updates at launch") and says when one is out.'
  ].join('\n')
}

function prBody({ version, notes, sha, verifyFull, soak }) {
  const run = (r) => r ? `[run ${r.id}](${r.html_url})` : 'none'
  return [
    notes.trim(),
    '',
    upgradeNote(version),
    '',
    '---',
    '',
    `**Candidate:** \`${sha}\`, the sha both runs below passed. Nothing on dev after it comes along.`,
    `- Full harness (verify-full): ${run(verifyFull)}`,
    `- Soak: ${run(soak)}`,
    '',
    '**Merge this with a merge commit, not a squash.** Then dispatch release.yml on main with `release: true`.',
    '',
    '_Prepared by release-train.yml (M885)._'
  ].join('\n')
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(body ? { 'content-type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let json = null
  try { json = text ? JSON.parse(text) : null } catch { json = { message: text } }
  return { status: res.status, json }
}

function summary(lines) {
  const text = lines.join('\n') + '\n'
  process.stdout.write(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
}

async function main() {
  const sha = (process.argv[2] || '').trim()
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`give the candidate as a full 40-character sha, not "${sha}"`)
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
  const notesPath = join(ROOT, 'docs', 'release-notes', `${version}.md`)
  if (!existsSync(notesPath)) throw new Error(`docs/release-notes/${version}.md is missing at ${sha.slice(0, 7)}; the release PR's body is those notes`)
  const notes = readFileSync(notesPath, 'utf8')

  const tag = await api(`/git/ref/tags/v${version}`)
  if (tag.status === 200) throw new Error(`v${version} is already released; bump the version on dev first`)

  const runs = async (file) => (await api(`/actions/workflows/${file}/runs?head_sha=${sha}&per_page=50`)).json?.workflow_runs || []
  const g = gate(sha, await runs('verify-full.yml'), await runs('soak.yml'))
  if (!g.ok) throw new Error(g.missing.join('; '))

  const branch = `release/${version}`
  const made = await api('/git/refs', { method: 'POST', body: { ref: `refs/heads/${branch}`, sha } })
  if (made.status === 422) {
    const have = await api(`/git/ref/heads/${branch}`)
    if (have.json?.object?.sha !== sha) throw new Error(`${branch} already exists at ${(have.json?.object?.sha || '?').slice(0, 7)}, not ${sha.slice(0, 7)}; delete it or bump the version`)
  } else if (made.status !== 201) {
    throw new Error(`could not create ${branch}: ${made.status} ${made.json?.message || ''}`)
  }

  const title = `release: ${version}`
  const body = prBody({ version, notes, sha, verifyFull: g.verifyFull, soak: g.soak })
  const open = await api(`/pulls?state=open&base=main&head=${process.env.GITHUB_REPOSITORY.split('/')[0]}:${branch}`)
  if (Array.isArray(open.json) && open.json.length > 0) {
    summary([`## ${title}`, '', `The pull request is already open: ${open.json[0].html_url}`])
    return
  }
  const pr = await api('/pulls', { method: 'POST', body: { title, head: branch, base: 'main', body, maintainer_can_modify: true } })
  if (pr.status === 201) {
    summary([`## ${title}`, '', `Opened ${pr.json.html_url} from \`${branch}\` at \`${sha.slice(0, 7)}\`.`, '', 'Merge it with a merge commit, then dispatch release.yml on main.'])
    return
  }
  // The repository setting "Allow GitHub Actions to create and approve pull
  // requests" is off: the branch exists, so opening the PR is one click.
  const compare = `https://github.com/${process.env.GITHUB_REPOSITORY}/compare/main...${branch}?expand=1&title=${encodeURIComponent(title)}`
  console.log(`::warning::the branch ${branch} is ready, but Actions may not open pull requests here (${pr.status} ${pr.json?.message || ''}); open it from the run summary`)
  summary([`## ${title}`, '', `\`${branch}\` is at \`${sha.slice(0, 7)}\`. Actions could not open the pull request (${pr.status}).`,
    '', `Open it here, paste the body below, and merge it with a merge commit: ${compare}`, '', '<details><summary>Body</summary>', '', body, '', '</details>'])
}

module.exports = { gate, prBody, upgradeNote }

if (require.main === module) {
  main().catch((e) => { console.error(`::error::${e.message}`); process.exit(1) })
}
