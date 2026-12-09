/* Run with: npm run build:site && node scripts/site-lighthouse.cjs
   M823 (ST4). Lighthouse on the assembled site, run by pages.yml on every
   site build: the scores go into the job summary, so every PR that touches
   the site shows them, and a page under the BUDGET below fails the job.

   Performance is printed but has no floor: on a shared runner it moves by
   ten points between runs of the same page, and a gate that flips on noise
   gets ignored. Accessibility, best practices and SEO do not move by
   themselves, so a drop there is the PR's.

   Lighthouse is fetched by npx at a pinned version (no change to
   package.json or the lock), and finds the runner's Chrome by itself, or
   CHROME_PATH where that is set. */
'use strict'
const { createServer } = require('node:http')
const { readFile, mkdtemp } = require('node:fs/promises')
const { spawn } = require('node:child_process')
const { existsSync, readFileSync, appendFileSync } = require('node:fs')
const { join, extname, resolve, normalize } = require('node:path')
const { tmpdir } = require('node:os')

const ROOT = resolve(__dirname, '..', 'out/site')
const LIGHTHOUSE = 'lighthouse@12.8.2'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.gif': 'image/gif', '.xml': 'application/xml', '.txt': 'text/plain' }
/** The floor per category, 0 to 100. Performance is absent on purpose (see above). */
const BUDGET = { accessibility: 95, 'best-practices': 95, seo: 95 }
/** One page of each kind the build makes; the demo is the app and has its own smoke test. */
const PAGES = ['', 'docs/', 'docs/install.html', 'changelog/', 'for/claude-code/']

;(async () => {
  if (!existsSync(join(ROOT, 'index.html'))) {
    console.error('out/site is missing: run `npm run build:site` first')
    process.exit(1)
  }
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
    const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path)
    try {
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
      res.end(body)
    } catch { res.writeHead(404); res.end() }
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}/`
  const dir = await mkdtemp(join(tmpdir(), 'tc-lighthouse-'))

  const rows = []
  const failures = []
  try {
    for (const page of PAGES) {
      const out = join(dir, `${page.replace(/\W+/g, '_') || 'root'}.json`)
      // An async child, never a sync one: a sync call would pause this process's event loop,
      // and with it the server the audit is loading pages from.
      await new Promise((done, fail) => {
        const child = spawn('npx', ['--yes', LIGHTHOUSE, base + page,
          '--quiet', '--output=json', `--output-path=${out}`,
          '--only-categories=performance,accessibility,best-practices,seo',
          // robots.txt is read at the HOST's root, alexnieves-cs.github.io/robots.txt, which
          // another repository serves; this local server has none, and Lighthouse then fails the
          // audit on some pages and not others. Not this site's to pass or fail.
          '--skip-audits=robots-txt',
          '--chrome-flags=--headless=new --no-sandbox'], { stdio: ['ignore', 'inherit', 'inherit'] })
        child.on('exit', (code) => (code === 0 ? done() : fail(new Error(`lighthouse exited ${code} on /${page}`))))
      })
      const report = JSON.parse(readFileSync(out, 'utf8'))
      const score = (id) => Math.round((report.categories[id]?.score ?? 0) * 100)
      const row = { page: `/${page}`, performance: score('performance'), accessibility: score('accessibility'), 'best-practices': score('best-practices'), seo: score('seo') }
      rows.push(row)
      for (const [id, floor] of Object.entries(BUDGET)) {
        if (row[id] < floor) {
          const misses = Object.values(report.audits).filter((a) => a.score !== null && a.score < 1 && report.categories[id].auditRefs.some((r) => r.id === a.id && r.weight > 0)).map((a) => a.id)
          failures.push(`/${page} ${id} ${row[id]} < ${floor} (${misses.join(', ')})`)
        }
      }
    }
  } finally {
    server.close()
  }

  const table = [
    '| Page | Performance | Accessibility | Best practices | SEO |',
    '|---|---|---|---|---|',
    ...rows.map((r) => `| \`${r.page}\` | ${r.performance} | ${r.accessibility} | ${r['best-practices']} | ${r.seo} |`),
    '',
    `Budget: ${Object.entries(BUDGET).map(([k, v]) => `${k} ${v}`).join(', ')}. Performance is printed, not gated.`
  ].join('\n')
  console.log(table)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Lighthouse\n\n${table}\n${failures.length > 0 ? `\n**Under budget:** ${failures.join('; ')}\n` : ''}`)
  if (failures.length > 0) {
    console.error(`under budget: ${failures.join('; ')}`)
    process.exitCode = 1
  }
})().catch((error) => { console.error(error); process.exit(1) })
