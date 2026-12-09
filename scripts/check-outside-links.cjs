/* Run with: node scripts/check-outside-links.cjs [--report <file>]
   M821 (ST5). The OUTSIDE half of the link check: every http(s) URL in the
   README, the user guide, the release notes and the site's pages is fetched,
   and the dead ones are listed. Run weekly by .github/workflows/links.yml,
   which opens (or updates) one issue with the report. NEVER part of
   `verify` and never on a pull request: someone else's server being down
   for an hour must not turn a PR red. The internal half is verify:links.

   Plain node 22 (global fetch), no dependency. A URL is DEAD on a 404 or 410,
   or when its host does not answer at all. Anything else that is not a
   success (403, 429, a 5xx) is listed as UNSURE: many sites refuse a script,
   and the issue should not cry wolf about a page a person can open.

   Exit 1 when anything is dead, so the workflow knows to file. */
const { readFileSync, readdirSync, writeFileSync, existsSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')

/** Hosts not worth a request: the site itself is checked by verify:links, and badges are images that change by design. */
const SKIP = [/^https:\/\/alexnieves-cs\.github\.io\/terminal-canvas\//, /^https:\/\/img\.shields\.io\//, /\/badge\.svg$/, /^https?:\/\/(localhost|127\.0\.0\.1)/]

function walk(dir, keep) {
  const abs = join(ROOT, dir)
  if (!existsSync(abs)) return []
  return readdirSync(abs, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`, keep) : keep(e.name) ? [`${dir}/${e.name}`] : []))
}

function urls() {
  const files = ['README.md', ...walk('docs/guide', (n) => n.endsWith('.md')), ...walk('docs/release-notes', (n) => n.endsWith('.md')), ...walk('site', (n) => n.endsWith('.html'))]
  const where = new Map()
  for (const file of files) {
    // Code blocks hold commands and examples, not links a reader clicks.
    const text = readFileSync(join(ROOT, file), 'utf8').replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '')
    for (const m of text.matchAll(/https?:\/\/[^\s)"'<>\]`]+/g)) {
      const url = m[0].replace(/[.,;:!?]+$/, '')
      if (SKIP.some((re) => re.test(url))) continue
      if (!where.has(url)) where.set(url, new Set())
      where.get(url).add(file)
    }
  }
  return where
}

async function probe(url) {
  const attempt = async (method) => {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 20000)
    try {
      const res = await fetch(url, { method, redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': 'terminal-canvas-link-check (+https://github.com/alexnieves-cs/terminal-canvas)' } })
      return res.status
    } finally { clearTimeout(timer) }
  }
  try {
    let status = await attempt('HEAD')
    // Plenty of servers answer HEAD with 404/405/403 and GET with the page.
    if (status >= 400) status = await attempt('GET')
    return status
  } catch (error) {
    return `no answer (${error.cause?.code ?? error.name})`
  }
}

;(async () => {
  const where = urls()
  const list = [...where.keys()].sort()
  const results = []
  const queue = [...list]
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (queue.length > 0) {
      const url = queue.shift()
      results.push({ url, status: await probe(url) })
    }
  }))
  const dead = results.filter((r) => typeof r.status !== 'number' || r.status === 404 || r.status === 410)
  const unsure = results.filter((r) => typeof r.status === 'number' && r.status >= 400 && r.status !== 404 && r.status !== 410)
  const line = (r) => `- ${r.url} (${r.status}), in ${[...where.get(r.url)].join(', ')}`
  const report = [
    `The weekly outside-link check found ${dead.length} dead link${dead.length === 1 ? '' : 's'} among ${list.length}.`,
    '',
    '## Dead',
    '',
    ...(dead.length === 0 ? ['None.'] : dead.sort((a, b) => a.url.localeCompare(b.url)).map(line)),
    '',
    '## Unsure (the site refused a script; check by hand)',
    '',
    ...(unsure.length === 0 ? ['None.'] : unsure.sort((a, b) => a.url.localeCompare(b.url)).map(line)),
    '',
    'Made by `node scripts/check-outside-links.cjs` in `.github/workflows/links.yml`. Internal links are checked on every PR by `verify:links`.'
  ].join('\n')
  const at = process.argv.indexOf('--report')
  if (at > 0) writeFileSync(process.argv[at + 1], `${report}\n`)
  console.log(report)
  if (dead.length > 0) process.exitCode = 1
})()
