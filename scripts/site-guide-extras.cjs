/* M822 (GD5). What a guide page has besides its words: a link on every
   heading, the previous and next page, a search box and its index, and a
   copy button on every block of code. build-site.cjs calls these; they live
   here so the shared build file stays small.

   The CSP allows no CDN and the guide had no script at all. It now loads ONE
   file, site/guide.js, from its own origin (`script-src 'self'`, nothing
   inline, nothing remote), and every page still works without it: the
   headings, the previous and next links and the code are plain HTML, and the
   search box stays hidden until the script shows it.

   SEARCH IS BUILT HERE, NOT IN THE BROWSER. docs/search-index.json holds
   one entry per section (a page's opening, or an h2/h3 and what follows it),
   so a hit can land on the heading that holds the word, not on the top of a
   long page. It is made from the same parsed blocks the page is, so the index
   cannot know a word the page does not show. */
const { writeFileSync } = require('fs')
const { join } = require('path')

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * A heading with a link to itself. The link comes after the words, so a
 * screen reader reads the heading first; its label names the section, so a
 * list of links is not a column of "#".
 */
function heading(level, id, inner, plain) {
  return `<h${level} id="${id}">${inner}<a class="anchor" href="#${id}" aria-label="Link to this section: ${esc(plain)}">#</a></h${level}>`
}

/**
 * The page's sections for the search index: [{ id, heading, text }]. The part
 * before the first h2 belongs to the page itself (id '').
 */
function sectionsOf(blocks, { text, slug }) {
  const sections = [{ id: '', heading: '', parts: [] }]
  for (const b of blocks) {
    if (b.kind === 'heading' && b.level === 1) continue
    if (b.kind === 'heading') { sections.push({ id: slug(text(b.children)), heading: text(b.children), parts: [] }); continue }
    const into = sections[sections.length - 1].parts
    if (b.kind === 'paragraph') into.push(text(b.children))
    else if (b.kind === 'list') for (const item of b.items) into.push(text(item))
    else if (b.kind === 'code') into.push(b.text)
    else if (b.kind === 'table') for (const row of [b.header, ...b.rows]) into.push(row.map(text).join(' '))
    else if (b.kind === 'image') into.push(b.alt)
  }
  return sections.map((s) => ({ id: s.id, heading: s.heading, text: s.parts.join(' ').replace(/\s+/g, ' ').trim() }))
    .filter((s) => s.heading !== '' || s.text !== '')
}

/**
 * M823 (ST4). The side list in groups, so twenty-odd pages read as four short
 * lists. A page lands in a group by its NAME (an `agent-*` page is an agent
 * page with no row needed); one no rule names goes to "More", where it is
 * still listed, so a new page is never hidden for want of a group. Inside a
 * group the PAGES order holds. Previous and next follow this order too, so
 * the side list and the foot of the page never disagree about what is next.
 */
// Under Agents, "Set up Codex" reads as "Codex": the group heading already says what the pages are.
const GROUPS = [
  ['Start here', (n) => ['index', 'install', 'first-task', 'concepts'].includes(n)],
  ['Use it', (n) => ['team', 'review', 'overnight', 'recipes', 'kits-and-wires', 'mcp', 'full-mode', 'world', 'keyboard'].includes(n)],
  ['Agents', (n) => n === 'agents' || n.startsWith('agent-')],
  ['Help', (n) => ['troubleshooting', 'faq', 'privacy', 'coming-from', 'uninstall', 'compare'].includes(n)]
]
function grouped(pages) {
  const groups = GROUPS.map(([label, test]) => ({ label, pages: pages.filter((p) => test(p[1])) }))
  const placed = new Set(groups.flatMap((g) => g.pages.map((p) => p[1])))
  groups.push({ label: 'More', pages: pages.filter((p) => !placed.has(p[1])) })
  return groups.filter((g) => g.pages.length > 0)
}
/** PAGES in the side list's order. */
const inSideOrder = (pages) => grouped(pages).flatMap((g) => g.pages)

/** The side list's HTML: a heading and a list per group. */
function sideNav(pages, name) {
  // A <details> that is OPEN in the markup: on a phone guide.js folds it, so the page starts with
  // the page and not with every page's name; without the script, or on a wide screen, it stays open.
  const current = pages.find((p) => p[1] === name)
  return `<details class="docs__menu" open>
        <summary>All guide pages${current === undefined ? '' : ` <span>(on ${esc(current[2])})</span>`}</summary>
        ${grouped(pages).map((g, i) => `<p class="docs__group" id="side-${i}">${esc(g.label)}</p>
        <ul aria-labelledby="side-${i}">
            ${g.pages.map(([, page, label]) => `<li><a href="./${page === 'index' ? '' : `${page}.html`}"${page === name ? ' aria-current="page"' : ''}>${esc(g.label === 'Agents' ? label.replace(/^Set up /, '') : label)}</a></li>`).join('\n            ')}
        </ul>`).join('\n        ')}
        </details>`
}

/** The previous and next pages in PAGES order, as a footer nav. Empty at either end. */
function prevNext(all, name) {
  const pages = inSideOrder(all)
  const at = pages.findIndex((p) => p[1] === name)
  const link = (p, rel, word) => p === undefined ? '<span></span>'
    : `<a class="pager__${rel}" href="./${p[1] === 'index' ? '' : `${p[1]}.html`}" rel="${rel}"><span>${word}</span>${esc(p[2])}</a>`
  return `<nav class="pager" aria-label="Previous and next page">
          ${link(pages[at - 1], 'prev', 'Previous')}
          ${link(pages[at + 1], 'next', 'Next')}
        </nav>`
}

/**
 * M824 (FB8). "Was this page helpful?" at the foot of every guide page: a link
 * to a new GitHub issue whose title and body already name the page, so a
 * reader only has to say what was missing. A plain issue, not one of the
 * forms: the feedback form asks where the app was tried, which a reader of the
 * docs may not have done yet. No script and no counter: a page view is not
 * recorded anywhere, the issue is the whole channel.
 */
function helpful(repo, siteUrl, { name, title, file }) {
  const page = `${siteUrl}docs/${name === 'index' ? '' : `${name}.html`}`
  const body = [
    `Page: ${page}`,
    `Source: docs/guide/${file}`,
    '',
    'What were you looking for, and what did the page leave out or get wrong?',
    '',
    ''
  ].join('\n')
  // %20, not URLSearchParams' "+", so a space survives whatever decodes the query.
  const q = (k, v) => `${k}=${encodeURIComponent(v)}`
  const href = `${repo}/issues/new?${[q('title', `Docs: ${title}`), q('labels', 'docs'), q('body', body)].join('&')}`
  return `<aside class="helpful" aria-label="Feedback on this page">
          <p><strong>Was this page helpful?</strong> <a href="${esc(href)}">Tell us what was missing</a>. It opens a GitHub issue that names this page.</p>
        </aside>`
}

/** The search box. Hidden until guide.js runs, because without the script it could do nothing. */
function searchBox() {
  return `<form class="search" role="search" hidden>
          <label class="search__label" for="search-q">Search the guide</label>
          <input id="search-q" class="search__input" type="search" placeholder="Search the guide" autocomplete="off" spellcheck="false" aria-describedby="search-hint" aria-controls="search-results" />
          <span id="search-hint" class="search__hint">Press / to search</span>
          <ol id="search-results" class="search__results" aria-live="polite"></ol>
        </form>`
}

/**
 * docs/search-index.json: [{ p: page title, h: heading, u: url from /docs/, x: text }].
 * Returns the entry count.
 */
function writeSearchIndex(OUT, pages) {
  const entries = pages.flatMap(({ name, title, sections }) => sections.map((s) => ({
    p: title,
    h: s.heading,
    u: `${name === 'index' ? './' : `./${name}.html`}${s.id === '' ? '' : `#${s.id}`}`,
    x: s.text
  })))
  writeFileSync(join(OUT, 'docs', 'search-index.json'), JSON.stringify(entries))
  return entries.length
}

module.exports = { sideNav, inSideOrder, heading, sectionsOf, prevNext, searchBox, writeSearchIndex, helpful }
