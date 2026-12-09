/* Run with: npm run build:site && node scripts/site-smoke.cjs
   M822 (GD5). The guide's script in a real browser, run by pages.yml after
   the site is assembled. Not a verify suite, for the reason demo-smoke.cjs
   gives: it needs a browser and a built site.

   What it proves is what the build cannot see: that the page's CSP lets its
   one script run and fetch the index (a refused script is silent: the
   search box just never appears), that search finds a page by a word that
   is only in its BODY, offline, and lands on the section that holds it, and
   that code blocks get their copy buttons.

   The browser is found the way demo-smoke.cjs finds it. */
'use strict'
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const { existsSync, readFileSync } = require('node:fs')
const { join, extname, resolve, normalize } = require('node:path')

const ROOT = resolve(__dirname, '..', 'out/site')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.gif': 'image/gif', '.xml': 'application/xml' }

function loadPlaywright() {
  for (const name of ['playwright', 'playwright-core']) {
    try { return require(name) } catch { /* next */ }
  }
  throw new Error('neither playwright nor playwright-core is installed')
}
async function launch(chromium) {
  if (process.env.CHROMIUM_PATH) return chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  try { return await chromium.launch() } catch { return chromium.launch({ channel: 'chrome' }) }
}

const results = []
const ok = (id, pass, detail) => {
  results.push({ id, pass })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id}${detail ? `  ${detail}` : ''}`)
}

;(async () => {
  if (!existsSync(join(ROOT, 'docs/search-index.json'))) {
    console.error('out/site/docs/search-index.json is missing: run `npm run build:site` first')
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
  const url = `http://127.0.0.1:${server.address().port}/`

  // A word in a section's body and in no title or heading anywhere, picked
  // from the index itself, so the check does not rot when the guide is edited.
  const index = JSON.parse(readFileSync(join(ROOT, 'docs/search-index.json'), 'utf8'))
  const titles = index.map((e) => `${e.p} ${e.h}`.toLowerCase()).join(' ')
  const counts = new Map()
  for (const e of index) for (const w of new Set(e.x.toLowerCase().match(/[a-z]{7,}/g) ?? [])) counts.set(w, (counts.get(w) ?? 0) + 1)
  const word = [...counts].filter(([w, n]) => n === 1 && !titles.includes(w)).map(([w]) => w).sort()[0]
  const owner = index.find((e) => e.x.toLowerCase().includes(word))

  const { chromium } = loadPlaywright()
  const browser = await launch(chromium)
  // Offline: every request that is not this server fails, so search cannot lean on anything remote.
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.route((u) => !u.href.startsWith(url), (route) => route.abort())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  try {
    await page.goto(`${url}docs/`)
    const shown = await page.locator('form.search').isVisible()
    ok('site.script.1 the guide\'s script runs under its CSP and shows the search box', shown)

    await page.keyboard.press('/')
    await page.keyboard.type(word)
    await page.waitForSelector('.search__results a', { timeout: 5000 }).catch(() => {})
    const first = await page.locator('.search__results a').first().getAttribute('href').catch(() => null)
    ok('site.search.1 search finds a section by a word only in its body, offline', first === owner.u, JSON.stringify({ word, expected: owner.u, first }))

    await page.keyboard.press('Enter')
    await page.waitForURL((u) => u.href.includes(owner.u.replace(/^\.\//, '')), { timeout: 5000 }).catch(() => {})
    ok('site.search.2 Enter opens the best hit', page.url().endsWith(owner.u.replace(/^\.\//, '').replace(/^$/, '')), page.url())

    await page.goto(`${url}docs/install.html`)
    const pres = await page.locator('.docs__page pre').count()
    const buttons = await page.locator('.docs__page pre .copy').count()
    ok('site.copy.1 every code block on a guide page gets a copy button', pres > 0 && buttons === pres, `${buttons}/${pres}`)

    const anchors = await page.locator('.docs__page h2 > a.anchor').count()
    const h2 = await page.locator('.docs__page h2').count()
    ok('site.anchor.1 every h2 links to itself', h2 > 0 && anchors === h2, `${anchors}/${h2}`)

    // M824 (FB8). The page's feedback link opens an issue that already names this page.
    const ask = await page.locator('.helpful a').getAttribute('href').catch(() => null)
    const asked = ask === null ? null : new URL(ask)
    const h1 = (await page.locator('.docs__page h1').textContent())?.trim()
    ok('site.helpful.1 "Was this page helpful?" opens a new GitHub issue whose title and body name the page',
      asked !== null && asked.pathname.endsWith('/issues/new') && asked.searchParams.get('title') === `Docs: ${h1}` && (asked.searchParams.get('body') ?? '').includes('docs/install.html'),
      ask?.slice(0, 120))

    // M825 (ST1): the landing page's own script runs under its CSP. The
    // brew line gets its copy button, and the download button either keeps
    // the release page (no chip answer) or names one of the two stable .dmgs.
    // Which one depends on the browser, so only the shape is checked.
    await page.goto(url)
    await page.waitForSelector('.brew__line .copy', { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(300)
    const landing = await page.evaluate(() => ({
      copy: document.querySelectorAll('.brew__line .copy').length,
      href: document.getElementById('download')?.getAttribute('href') ?? '',
      text: document.getElementById('download')?.textContent ?? '',
      works: [...document.querySelectorAll('.works__list li')].map((li) => li.textContent),
    }))
    const dmg = /releases\/latest\/download\/Terminal-Canvas-(arm64|x64)\.dmg$/.test(landing.href)
    ok('site.landing.1 the landing page\'s script runs: the brew line has a copy button and the download button is the release page or a stable .dmg',
      landing.copy === 1 && (landing.href.endsWith('/releases/latest') || (dmg && /Download for (Apple Silicon|Intel)/.test(landing.text))) &&
        landing.works.length >= 4 && landing.works.includes('Claude Code'),
      JSON.stringify(landing))

    ok('site.errors.1 no script error or CSP refusal on the way', errors.length === 0, errors.join(' | '))
  } finally {
    await browser.close()
    server.close()
  }
  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
  if (results.some((r) => !r.pass)) process.exitCode = 1
})().catch((error) => { console.error(error); process.exit(1) })
