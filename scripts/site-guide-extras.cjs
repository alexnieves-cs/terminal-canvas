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

/** The previous and next pages in PAGES order, as a footer nav. Empty at either end. */
function prevNext(pages, name) {
  const at = pages.findIndex((p) => p[1] === name)
  const link = (p, rel, word) => p === undefined ? '<span></span>'
    : `<a class="pager__${rel}" href="./${p[1] === 'index' ? '' : `${p[1]}.html`}" rel="${rel}"><span>${word}</span>${esc(p[2])}</a>`
  return `<nav class="pager" aria-label="Previous and next page">
          ${link(pages[at - 1], 'prev', 'Previous')}
          ${link(pages[at + 1], 'next', 'Next')}
        </nav>`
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

module.exports = { heading, sectionsOf, prevNext, searchBox, writeSearchIndex }
