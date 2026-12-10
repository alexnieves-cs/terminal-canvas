# M822: search, previous and next, copy buttons and heading links in the guide (GD5)

The user-ready run's item GD5, done in lane ST under the SITE lock. The guide on the site now has:

- **Search**, in the side column (`/` focuses it). `build-site.cjs` writes
  `docs/search-index.json` at build time, one entry per section (a page's opening, or a heading
  and what follows it), from the same parsed blocks the page is made of. A hit lands on the
  heading that holds the word. Every word must match; a word in a page title outranks one in a
  heading, which outranks the body. Nothing remote: the index is a file beside the pages.
- **Previous and next** links at the foot of every page, in the side list's order.
- **A link on every h2 and h3**, after the words and labelled with the section's name, shown on
  hover or focus.
- **A copy button** on every block of code.

The guide had no script at all. It now loads one file, `site/guide.js`, from its own origin: the
frame's CSP gains `script-src 'self'; connect-src 'self'` and nothing inline or remote, and the
script writes with `textContent` only. Every page still reads without it: the links, headings
and code are plain HTML, and the search box stays `hidden` until the script shows it. The landing
page stays script-free (`demo.site.3`).

The new pieces live in `scripts/site-guide-extras.cjs`, so `build-site.cjs`, which the guide lane
also edits, changes by a few lines.

Checks: `scripts/site-smoke.cjs` runs in pages.yml after the site is assembled, in a real browser
with every outside request refused: the search box appears (the CSP let the script run), a word
found only in one section's body (picked from the index, so it does not rot) is the first hit and
Enter opens it, every code block has a button, every h2 has its link, and nothing errs. It was seen
failing with the CSP's script source removed. `verify:demo` `demo.guide.1` pins the CSP, the one
script tag and the workflow step.
