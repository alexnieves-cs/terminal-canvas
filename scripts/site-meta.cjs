/* M823 (ST4). What a search engine and a link preview read from each page,
   and the file that lists the pages: sitemap.xml.

   Every page the build writes gets its own title, description, canonical
   URL and social card (Open Graph and Twitter tags). The card's picture is
   the one social preview for now: a link to any page shows that page's own
   title and first sentence over it, which is what a reader of a shared link
   needs; a picture per page would need a browser in the build.

   URLs are absolute, because a crawler and a chat app's link preview have no
   page to be relative to. */
const { writeFileSync } = require('fs')
const { join } = require('path')

const SITE = 'https://alexnieves-cs.github.io/terminal-canvas/'
const CARD = `${SITE}assets/social-preview.png`
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * The tags for one page. `path` is the page's path from the site root
 * ('docs/review.html', 'changelog/'); `title` is the full <title> text.
 */
function head({ title, description, path }) {
  const url = SITE + path
  return [
    `<link rel="canonical" href="${url}" />`,
    `<link rel="sitemap" type="application/xml" href="${SITE}sitemap.xml" />`,
    `<meta property="og:site_name" content="Terminal Canvas" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${CARD}" />`,
    `<meta property="og:image:alt" content="The Terminal Canvas window with agents at work on one canvas." />`,
    `<meta name="twitter:card" content="summary_large_image" />`
  ].join('\n    ')
}

/** A description fit for a search result: one line, cut at a word under 160 characters, never empty. */
function describe(text, fallback) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (flat === '') return fallback
  if (flat.length <= 160) return flat
  const cut = flat.slice(0, 157)
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

/**
 * sitemap.xml at the site root, for every path given (the demo included). No
 * robots.txt: this is a project site under alexnieves-cs.github.io, and a
 * crawler reads robots.txt only at the host's root, which is another repository.
 * The sitemap is found from the link in each page's head and by submitting it.
 */
function writeSitemap(OUT, paths) {
  const urls = [...new Set(paths)].map((p) => `  <url><loc>${esc(SITE + p)}</loc></url>`).join('\n')
  writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`)
  return paths.length
}

module.exports = { head, describe, writeSitemap, SITE }
