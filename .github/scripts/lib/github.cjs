'use strict'
// A tiny REST client for the repo automation in .github/scripts (M870).
//
// Why not actions/github-script or a marketplace action: these scripts run on
// `issues` events, where the event body is written by anyone with a GitHub
// account. Plain node reading GITHUB_EVENT_PATH keeps that text out of every
// shell line and every `${{ }}` expansion, and a plain module can be run and
// tested from a laptop or a cloud session with the same code (see --self-test
// in each script). The token is always the workflow's own GITHUB_TOKEN.

const API = process.env.GITHUB_API_URL || 'https://api.github.com'

const client = ({ token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN, repo = process.env.GITHUB_REPOSITORY, dryRun = false } = {}) => {
  if (!repo) throw new Error('GITHUB_REPOSITORY is not set')
  const log = []
  const call = async (method, path, body) => {
    const url = path.startsWith('http') ? path : `${API}${path.replace('{repo}', repo)}`
    // A dry run still READS (so the decision is made on real data) and only
    // records the writes it would have made.
    if (dryRun && method !== 'GET') { log.push({ method, url, body }); return {} }
    // TC_GH_CLI=1 sends the call through an installed `gh` instead, for a
    // session whose credentials live in gh (a cloud session's do).
    if (process.env.TC_GH_CLI === '1') {
      const { execFileSync } = require('child_process')
      const args = ['api', '-X', method, '-H', 'X-GitHub-Api-Version: 2022-11-28', url.startsWith(API) ? url.slice(API.length + 1) : url]
      if (body) args.push('--input', '-')
      try {
        const text = execFileSync('gh', args, { input: body ? JSON.stringify(body) : undefined, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] })
        return text.trim() ? JSON.parse(text) : {}
      } catch (e) {
        const err = new Error(`${method} ${url} via gh: ${String(e.stderr || e.message).trim()}`)
        err.status = Number((String(e.stderr || '').match(/HTTP (\d{3})/) || [])[1]) || 0
        throw err
      }
    }
    const res = await fetch(url, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'terminal-canvas-repo-automation',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (res.status === 204) return {}
    const text = await res.text()
    const data = text ? JSON.parse(text) : {}
    if (!res.ok) {
      const err = new Error(`${method} ${url} -> ${res.status}: ${data.message || text}`)
      err.status = res.status
      throw err
    }
    return data
  }
  // Pages by hand: per_page=100 and a page counter, stopping on a short page.
  const all = async (path) => {
    const out = []
    for (let page = 1; page < 50; page++) {
      const sep = path.includes('?') ? '&' : '?'
      const rows = await call('GET', `${path}${sep}per_page=100&page=${page}`)
      out.push(...rows)
      if (rows.length < 100) break
    }
    return out
  }
  return { call, all, repo, log, dryRun }
}

// The labels the automation applies. A label that does not exist is silently
// dropped by an issue form's `labels:` (that is how `feedback` went missing
// before M870), so every script makes sure of its labels before using them.
const LABELS = {
  bug: { color: 'd73a4a', description: "Something isn't working" },
  enhancement: { color: 'a2eeef', description: 'New feature or request' },
  feedback: { color: '0e8a16', description: 'First impressions from the feedback form' },
  'needs-info': { color: 'fbca04', description: 'Waiting on details from the person who opened it' },
  'known-issue': { color: 'b60205', description: 'Confirmed, and listed in the pinned Known issues issue' },
  'known-issues-list': { color: 'ededed', description: 'The one Known issues issue itself, kept up to date by a workflow' },
  'nightly-red': { color: 'e11d21', description: 'The nightly full verification failed' },
  'dev-red': { color: 'e11d21', description: 'The macOS check for a push to dev failed' },
  'soak-red': { color: 'e11d21', description: 'The scheduled soak failed' },
  'cli-drift': { color: 'c5def5', description: 'An agent CLI changed under the app (weekly drift watch)' },
  crash: { color: 'b60205', description: 'A crash report drafted by the app, grouped by its fingerprint' },
  duplicate: { color: 'cfd3d7', description: 'This issue or pull request already exists' },
  regression: { color: 'e99695', description: 'Something that was fixed came back' },
}

const ensureLabels = async (gh, names) => {
  const have = new Set((await gh.all('/repos/{repo}/labels')).map((l) => l.name.toLowerCase()))
  for (const name of names) {
    if (have.has(name.toLowerCase())) continue
    const spec = LABELS[name] || { color: 'ededed', description: '' }
    try {
      await gh.call('POST', '/repos/{repo}/labels', { name, ...spec })
    } catch (e) {
      // 422 = another run created it a moment ago.
      if (e.status !== 422) throw e
    }
  }
}

const readEvent = () => {
  const p = process.env.GITHUB_EVENT_PATH
  return p ? JSON.parse(require('fs').readFileSync(p, 'utf8')) : {}
}

module.exports = { client, ensureLabels, readEvent, LABELS }
