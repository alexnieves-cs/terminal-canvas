/* M820 (ST3). The changelog page and its Atom feed, built from
   docs/release-notes/<version>.md: /changelog/ and /changelog/feed.xml.

   One source on purpose, like the guide: release.yml publishes the same
   file as the GitHub release body, so the page cannot say something the
   release does not.

   The date of each release is in docs/release-notes/dates.json, not read
   from git: Pages checks out one commit (no history to ask) and a feed whose
   dates moved on every build would tell every reader that every entry is new.
   A notes file without a date FAILS the build rather than guessing one.

   Called by build-site.cjs with the app's own Markdown grammar (no Markdown
   library; see loadGrammar there). Kept in its own file so build-site stays
   small and shared. */
const { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = require('fs')
const { join, posix } = require('path')

const SITE = 'https://alexnieves-cs.github.io/terminal-canvas/'
const NOTES = 'docs/release-notes'

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const anchor = (version) => `v${version.replace(/\./g, '-')}`
/** Newest first by semver, never by file name ("6.10.0" sorts after "6.9.0"). */
const byVersion = (a, b) => {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i += 1) if (pa[i] !== pb[i]) return pb[i] - pa[i]
  return 0
}
const longDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/**
 * Every release, newest first: { version, date, title, blocks }.
 * Throws with every problem named when a file and dates.json disagree.
 */
function readReleases({ ROOT, parseMarkdown, normalize }) {
  const dir = join(ROOT, NOTES)
  const dates = JSON.parse(readFileSync(join(dir, 'dates.json'), 'utf8'))
  const versions = readdirSync(dir).filter((f) => /^\d+\.\d+\.\d+\.md$/.test(f)).map((f) => f.slice(0, -3)).sort(byVersion)
  const undated = versions.filter((v) => !/^\d{4}-\d{2}-\d{2}$/.test(dates[v] ?? ''))
  const orphans = Object.keys(dates).filter((v) => !versions.includes(v))
  if (undated.length > 0 || orphans.length > 0) {
    throw new Error(`${NOTES}/dates.json and the notes disagree: ${undated.length > 0 ? `no date for ${undated.join(', ')}` : ''}${undated.length > 0 && orphans.length > 0 ? '; ' : ''}${orphans.length > 0 ? `a date for missing notes ${orphans.join(', ')}` : ''}`)
  }
  return versions.map((version) => {
    const md = readFileSync(join(dir, `${version}.md`), 'utf8')
    const blocks = parseMarkdown(normalize(md), { slides: true })
    // The file's own "# Terminal Canvas x.y.z" is the page's h2 instead.
    const first = blocks.findIndex((b) => b.kind === 'heading' && b.level === 1)
    if (first >= 0) blocks.splice(first, 1)
    return { version, date: dates[version], blocks }
  })
}

/**
 * Blocks to HTML. `base` is what a guide link is written against: '../docs/'
 * on the page, the absolute site URL in the feed (a feed reader has no page
 * to be relative to). Headings drop one level, because the version is the h2.
 */
function renderBlocks(blocks, { ROOT, REPO, pageOf, base, file, problems }) {
  const href = (raw) => {
    if (/^(https?:|mailto:|#)/.test(raw)) return raw
    const [path, hash = ''] = raw.split('#')
    const target = posix.normalize(posix.join(NOTES, path))
    const tail = hash === '' ? '' : `#${hash}`
    if (target.startsWith('docs/guide/') && pageOf.has(target.slice('docs/guide/'.length))) return base + pageOf.get(target.slice('docs/guide/'.length)) + tail
    if (target.startsWith('..') || !existsSync(join(ROOT, target))) problems.push(`${file}: link to ${raw}`)
    return `${REPO}/blob/main/${target}${tail}`
  }
  const inline = (runs) => runs.map((r) =>
    r.kind === 'text' ? esc(r.text)
      : r.kind === 'code' ? `<code>${esc(r.text)}</code>`
        : r.kind === 'bold' ? `<strong>${inline(r.children)}</strong>`
          : r.kind === 'italic' ? `<em>${inline(r.children)}</em>`
            : `<a href="${esc(href(r.href))}">${esc(r.text)}</a>`).join('')
  const text = (runs) => runs.map((r) => r.kind === 'text' || r.kind === 'code' || r.kind === 'link' ? r.text : text(r.children)).join('')
  return blocks.map((b) => {
    switch (b.kind) {
      case 'heading': { const level = Math.min(b.level + 1, 6); return `<h${level}>${inline(b.children)}</h${level}>` }
      case 'paragraph': {
        // The grammar has no raw HTML: a line outside it reaches the page as its own text. Refuse it, as the guide does.
        if (/^\s*(?:<[a-z!/]|\||```|#{1,6}\s|!\[)/i.test(text(b.children))) problems.push(`${file}: a block outside the site's Markdown grammar: ${JSON.stringify(text(b.children).slice(0, 60))}`)
        return `<p>${inline(b.children)}</p>`
      }
      case 'list': { const tag = b.ordered ? 'ol' : 'ul'; return `<${tag}>\n${b.items.map((item) => `<li>${inline(item)}</li>`).join('\n')}\n</${tag}>` }
      case 'code': return `<pre><code>${esc(b.text)}</code></pre>`
      case 'table': return `<div class="docs__table"><table><thead><tr>${b.header.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>\n${b.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('\n')}\n</tbody></table></div>`
      // Release notes carry no pictures; one would need copying like the guide's, so say so instead of dropping it.
      case 'image': problems.push(`${file}: a picture (${b.src}); release notes are words only`); return ''
      default: return ''
    }
  }).join('\n')
}
function page({ REPO, releases, bodies }) {
  const side = releases.map((r) => `<li><a href="#${anchor(r.version)}">${esc(r.version)}</a></li>`).join('\n            ')
  const sections = releases.map((r, i) => `        <section class="release" id="${anchor(r.version)}" aria-labelledby="${anchor(r.version)}-h">
          <h2 id="${anchor(r.version)}-h"><a href="#${anchor(r.version)}">${esc(r.version)}</a></h2>
          <p class="release__meta"><time datetime="${r.date}">${esc(longDate(r.date))}</time> · <a href="${REPO}/blob/main/${NOTES}/${r.version}.md">Notes on GitHub</a></p>
${bodies[i]}
        </section>`).join('\n')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Changelog · Terminal Canvas</title>
    <meta name="description" content="What changed in each release of Terminal Canvas, newest first, with an Atom feed to follow new releases." />
    ${require('./site-meta.cjs').head({ title: 'Changelog · Terminal Canvas', description: 'What changed in each release of Terminal Canvas, newest first, with an Atom feed to follow new releases.', path: 'changelog/' })}
    <meta name="color-scheme" content="dark light" />
    <!-- No script on this page at all: it is words and links. -->
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'" />
    <link rel="icon" type="image/png" href="../assets/logo.png" />
    <link rel="stylesheet" href="../site.css" />
    <link rel="alternate" type="application/atom+xml" title="Terminal Canvas releases" href="./feed.xml" />
  </head>
  <body>
    <a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <a class="brand" href="../">
        <img src="../assets/logo.png" alt="" width="28" height="28" />
        <span>Terminal Canvas</span>
      </a>
      <nav aria-label="Site">
        <a href="../docs/">Docs</a>
        <a href="./" aria-current="page">Changelog</a>
        <a href="../demo/">Live demo</a>
        <a href="${REPO}/releases/latest">Download</a>
        <a href="${REPO}">GitHub</a>
      </nav>
    </header>
    <div class="docs">
      <nav class="docs__side" aria-label="Releases">
        <ul>
            ${side}
        </ul>
      </nav>
      <main id="main" class="docs__page changelog">
        <h1>Changelog</h1>
        <p class="changelog__lede">Every release, newest first. Follow new ones with the <a href="./feed.xml">Atom feed</a> in any feed reader, or watch releases on <a href="${REPO}/releases">GitHub</a>.</p>
${sections}
      </main>
    </div>
    <footer class="foot">
      <span>MIT licensed</span>
      <a href="${REPO}">Source</a>
      <a href="${REPO}/releases">Releases</a>
      <a href="./feed.xml">Atom feed</a>
      <a href="${REPO}/issues/new?template=feedback.yml">Feedback</a>
    </footer>
  </body>
</html>
`
}

function feed({ releases, bodies }) {
  const updated = releases.length === 0 ? '1970-01-01' : releases.map((r) => r.date).sort().at(-1)
  const entries = releases.map((r, i) => `  <entry>
    <title>Terminal Canvas ${esc(r.version)}</title>
    <id>${SITE}changelog/#${anchor(r.version)}</id>
    <link rel="alternate" type="text/html" href="${SITE}changelog/#${anchor(r.version)}" />
    <updated>${r.date}T00:00:00Z</updated>
    <content type="html">${esc(bodies[i])}</content>
  </entry>`).join('\n')
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Terminal Canvas releases</title>
  <subtitle>What changed in each release of Terminal Canvas.</subtitle>
  <id>${SITE}changelog/</id>
  <link rel="self" type="application/atom+xml" href="${SITE}changelog/feed.xml" />
  <link rel="alternate" type="text/html" href="${SITE}changelog/" />
  <updated>${updated}T00:00:00Z</updated>
  <author><name>Terminal Canvas</name></author>
  <icon>${SITE}assets/logo.png</icon>
${entries}
</feed>
`
}

/**
 * Build both files into `${OUT}/changelog/`. `pages` is build-site's PAGES, so
 * a note's link to a guide page lands on the published page, not on GitHub.
 * Returns the release count; throws with every problem named.
 */
function buildChangelog({ ROOT, OUT, REPO, pages, parseMarkdown, normalize }) {
  const releases = readReleases({ ROOT, parseMarkdown, normalize })
  const pageOf = new Map(pages.map(([file, name]) => [file, name === 'index' ? '' : `${name}.html`]))
  const problems = []
  const onPage = releases.map((r) => renderBlocks(r.blocks, { ROOT, REPO, pageOf, base: '../docs/', file: `${r.version}.md`, problems }))
  const inFeed = releases.map((r) => renderBlocks(r.blocks, { ROOT, REPO, pageOf, base: `${SITE}docs/`, file: `${r.version}.md`, problems: [] }))
  if (problems.length > 0) throw new Error(`${NOTES}: ${[...new Set(problems)].join('; ')}`)
  mkdirSync(join(OUT, 'changelog'), { recursive: true })
  writeFileSync(join(OUT, 'changelog', 'index.html'), page({ REPO, releases, bodies: onPage }))
  writeFileSync(join(OUT, 'changelog', 'feed.xml'), feed({ releases, bodies: inFeed }))
  return releases.length
}

module.exports = { buildChangelog, readReleases, byVersion, anchor }
