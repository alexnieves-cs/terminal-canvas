# M826: pages by use (ST6)

The user-ready run's item ST6, done in lane ST under the SITE lock. Three short pages for the three
ways people most often arrive, each saying what the app does for them and sending them on:

- `/for/claude-code/`: set up Claude Code, and the recipe "From a bug to a pull request".
- `/for/codex/`: set up Codex, and the recipe "Two agents on one repository".
- `/for/overnight/`: start an overnight batch, and the recipe "A list of tasks overnight".

Each page has four points (every one a claim the guide already makes), then cards to its setup
page, its recipe and the live demo, and links to the other two. The landing page's "Works with"
section links all three. No script; per-page title, description and social card through
`site-meta.cjs`; listed in the sitemap.

- Built by `scripts/site-for.cjs` from a table (`USES`), not from Markdown: three short pages are
  clearer as data. The guide stays the one place the steps are written.
- The build checks each page's links against the RENDERED guide: the setup page must exist and the
  recipe must be an `h2` on `docs/recipes.html`, found by its text, so renaming or renumbering a
  recipe fails the build instead of leaving a dead link.
- `/for/claude-code/` joins the Lighthouse pages in the Pages job (100 on all four locally).

Checks: `verify:demo` `demo.for.1` (each row names a real guide page and recipe heading, the landing
page links it, no em dash); `verify:links` `links.site.1` knows the three paths are built.
