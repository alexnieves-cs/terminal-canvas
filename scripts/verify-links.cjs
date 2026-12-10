/* Run with: node scripts/verify-links.cjs
   M821 (ST5). Every INTERNAL link in the README, the user guide, the release
   notes and the site's own pages resolves. Plain node, no network, no build.

   Why a suite of its own. GitHub renders a dead relative link as a link to a
   404 page, and a dead anchor as a link that scrolls nowhere, both with no
   error anywhere. build-site.cjs already fails on a dead link in what it
   BUILDS, but only in the Pages job and only for what reaches the site; the
   README is never built at all. This reads the sources on every PR.

   What counts as internal:
   - a relative link or picture in Markdown (`[x](../faq.md#y)`, `![x](p.png)`)
     or in raw HTML (`href=` / `src=`), resolved against its own file;
   - a link to this repository's own files on github.com
     (`.../terminal-canvas/blob/main/<path>` or `/tree/main/`), which is a
     relative link written the long way and dies the same way;
   - a `#fragment` on either, checked against the target's headings with
     GitHub's slug rules (a Markdown file) or its `id=` attributes (HTML).
   A site page's link into what build-site GENERATES (`./docs/x.html`,
   `./changelog/`, `./demo/`, `./assets/...`) is checked against where that
   page comes from: a PAGES row, the release notes, the demo build, docs/assets.

   Outside links (any other http/https URL) are not checked here: a PR must
   not go red because someone else's site is down. links.yml checks them
   weekly and opens an issue instead. */
const { existsSync, readFileSync, readdirSync, statSync } = require('node:fs')
const { join, posix, relative, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const REPO_URL = /^https:\/\/github\.com\/alexnieves-cs\/terminal-canvas\/(?:blob|tree)\/main\/([^?#]*)(#.*)?$/
const rel = (abs) => relative(ROOT, abs).split('\\').join('/')
const read = (abs) => readFileSync(abs, 'utf8')

/** Every file under `dir` (repo-relative) whose name passes `keep`. */
function walk(dir, keep) {
  const abs = join(ROOT, dir)
  if (!existsSync(abs)) return []
  return readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`
    return e.isDirectory() ? walk(p, keep) : keep(e.name) ? [p] : []
  })
}

/** Markdown with fenced and inline code blanked, so `[a](b)` in an example is not a link. */
function prose(md) {
  return md.replace(/^(```|~~~)[\s\S]*?^\1/gm, (m) => m.replace(/[^\n]/g, ' ')).replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length))
}

/** GitHub's heading anchors for a Markdown file, duplicates numbered `-1`, `-2` as GitHub does. */
const slugCache = new Map()
function anchorsOf(file) {
  if (slugCache.has(file)) return slugCache.get(file)
  const seen = new Map()
  const out = new Set()
  const text = read(join(ROOT, file))
  if (file.endsWith('.md')) {
    for (const line of prose(text).split('\n')) {
      const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
      if (m === null) continue
      const plain = m[1].replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*_`]/g, (c) => (c === '_' ? '_' : ''))
      const base = plain.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/ /g, '-')
      const n = seen.get(base) ?? 0
      seen.set(base, n + 1)
      out.add(n === 0 ? base : `${base}-${n}`)
    }
    // An explicit <a id="x"> or name="x" in the Markdown counts too.
    for (const m of text.matchAll(/<a\s+(?:id|name)="([^"]+)"/g)) out.add(m[1])
  } else {
    for (const m of text.matchAll(/\sid="([^"]+)"/g)) out.add(m[1])
  }
  slugCache.set(file, out)
  return out
}

/** The links in one source file: { target, line }. */
function linksIn(file) {
  const text = read(join(ROOT, file))
  const body = file.endsWith('.md') ? prose(text) : text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
  const found = []
  const add = (target, index) => found.push({ target: target.trim(), line: body.slice(0, index).split('\n').length })
  if (file.endsWith('.md')) {
    for (const m of body.matchAll(/!?\[[^\]\n]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) add(m[1], m.index)
    // Reference definitions: `[x]: path`.
    for (const m of body.matchAll(/^\s{0,3}\[[^\]]+\]:\s*(\S+)/gm)) add(m[1], m.index)
  }
  for (const m of body.matchAll(/\s(?:href|src)="([^"]+)"/g)) add(m[1], m.index)
  return found
}

/**
 * Where a site page's link points in the SOURCE tree, or null when it is
 * something build-site makes that has no single source file (checked by name).
 * `page` is the site file, `path` the resolved site path (no fragment).
 */
function siteSource(path, pages) {
  const p = path.replace(/^\.?\/?/, '')
  if (p === '' || p === 'index.html') return { file: 'site/index.html' }
  if (p === 'demo/' || p === 'demo' || p === 'demo/index.html') return { generated: 'the demo build' }
  if (p === 'changelog/' || p === 'changelog/index.html' || p === 'changelog/feed.xml') return { generated: 'the changelog' }
  // M826 (ST6): the pages by use, one per row of site-for.cjs's USES.
  if (require('./site-for.cjs').USES.some((u) => p === `for/${u.slug}/` || p === `for/${u.slug}/index.html`)) return { generated: 'the pages by use' }
  if (p.startsWith('assets/')) return { file: `docs/${p}` }
  const doc = /^docs\/(?:([\w-]+)\.html|)$/.exec(p)
  if (doc !== null) {
    const name = doc[1] ?? 'index'
    const row = pages.find((r) => r[1] === name)
    return row === undefined ? { missing: true } : { file: `docs/guide/${row[0]}` }
  }
  return { file: `site/${p}` }
}

function check(files, pages) {
  const dead = []
  let count = 0
  for (const file of files) {
    for (const { target, line } of linksIn(file)) {
      let path
      let hash = ''
      const repo = REPO_URL.exec(target)
      if (repo !== null) {
        path = repo[1].replace(/\/$/, '')
        hash = (repo[2] ?? '').slice(1)
        count += 1
        const abs = join(ROOT, decodeURIComponent(path))
        if (!existsSync(abs)) { dead.push(`${file}:${line} → ${target}`); continue }
        if (hash !== '' && statSync(abs).isFile() && /\.(md|html)$/.test(path) && !anchorsOf(path).has(decodeURIComponent(hash))) dead.push(`${file}:${line} → ${target} (no such heading)`)
        continue
      }
      if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('//')) continue // outside: links.yml's job
      count += 1
      const [raw, frag = ''] = target.split('#')
      hash = decodeURIComponent(frag)
      if (file.startsWith('site/') && raw !== '') {
        const joined = posix.normalize(posix.join(posix.dirname(file.slice('site/'.length)), raw))
        const sitePath = raw.endsWith('/') && !joined.endsWith('/') ? `${joined}/` : joined
        const src = siteSource(sitePath, pages)
        if (src.missing || (src.file !== undefined && !existsSync(join(ROOT, src.file)))) { dead.push(`${file}:${line} → ${target}`); continue }
        // A fragment into a generated guide page is a heading of its Markdown source.
        if (hash !== '' && src.file !== undefined && /\.(md|html)$/.test(src.file) && !anchorsOf(src.file).has(hash)) dead.push(`${file}:${line} → ${target} (no such heading)`)
        continue
      }
      const resolved = raw === '' ? file : posix.normalize(posix.join(posix.dirname(file), decodeURIComponent(raw)))
      if (resolved.startsWith('..') || !existsSync(join(ROOT, resolved))) { dead.push(`${file}:${line} → ${target}`); continue }
      if (hash !== '' && statSync(join(ROOT, resolved)).isFile() && /\.(md|html)$/.test(resolved) && !anchorsOf(resolved).has(hash)) dead.push(`${file}:${line} → ${target} (no such heading)`)
    }
  }
  return { dead, count }
}

;(async () => {
  const { PAGES } = require('./build-site.cjs')
  const md = (f) => f.endsWith('.md')

  {
    const { dead, count } = check(['README.md'], PAGES)
    ok('links.readme.1 every relative link, picture and anchor in README.md resolves', count > 0 && dead.length === 0, dead.length > 0 ? dead.join('; ') : `${count} links`)
  }
  {
    const { dead, count } = check(walk('docs/guide', md), PAGES)
    ok('links.guide.1 every relative link, picture and anchor in docs/guide resolves', count > 0 && dead.length === 0, dead.length > 0 ? dead.join('; ') : `${count} links`)
  }
  {
    const { dead, count } = check(walk('docs/release-notes', md), PAGES)
    ok('links.notes.1 every relative link in docs/release-notes resolves (the changelog page renders them)', dead.length === 0, dead.length > 0 ? dead.join('; ') : `${count} links`)
  }
  {
    const { dead, count } = check(walk('site', (n) => n.endsWith('.html')), PAGES)
    ok('links.site.1 every local link and anchor in site/ resolves to a file or a page the site build makes', count > 0 && dead.length === 0, dead.length > 0 ? dead.join('; ') : `${count} links`)
  }

  // links.self.1. The checker catches what it is for: a dead file, a dead
  // anchor and a dead repository URL, in a fixture held in memory. A checker
  // that silently matched nothing would pass every file above.
  {
    const { writeFileSync, mkdtempSync, rmSync } = require('node:fs')
    const dir = mkdtempSync(join(ROOT, 'out-links-'))
    const name = rel(join(dir, 'fixture.md'))
    try {
      writeFileSync(join(dir, 'fixture.md'), [
        '# Fixture', '## A heading', '',
        '[good](#a-heading) [good](../README.md) `[not a link](nowhere.md)`',
        '[bad](nowhere.md) [bad](#no-heading) [bad](https://github.com/alexnieves-cs/terminal-canvas/blob/main/no/such.md)',
        '```', '[not a link](nowhere-either.md)', '```'
      ].join('\n'))
      const { dead, count } = check([name], PAGES)
      ok('links.self.1 the checker reports a dead file, a dead anchor and a dead repository URL, and skips code', count === 5 && dead.length === 3, JSON.stringify({ count, dead }))
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }

  // links.weekly.1. Outside links are checked weekly by links.yml, which
  // opens an issue and never fails a PR (it has no pull_request trigger).
  {
    const wf = existsSync(join(ROOT, '.github/workflows/links.yml')) ? read(join(ROOT, '.github/workflows/links.yml')) : ''
    ok('links.weekly.1 links.yml checks outside links on a weekly schedule, opens an issue on failure, and never runs on a pull request',
      /schedule:[\s\S]*?cron:/.test(wf) && /issues:\s*write/.test(wf) && !/pull_request/.test(wf), wf === '' ? 'no links.yml' : '')
  }

  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
  if (results.some((r) => !r.pass)) process.exitCode = 1
})()
