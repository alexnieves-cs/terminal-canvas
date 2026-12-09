# M823: titles, descriptions, a sitemap, a social card per page and Lighthouse (ST4)

The user-ready run's lane ST, item ST4.

- **Each page names itself.** Every guide page and the changelog now carry a canonical URL, their
  own description (the page's first paragraph cut at a word under 160 characters) and an Open
  Graph and Twitter card with that page's title and description, through `scripts/site-meta.cjs`.
  The card's picture is the one social preview: a picture per page would need a browser in the
  build, and what a shared link mostly needs is the right title and sentence. The landing page
  gains its canonical link.
- **`sitemap.xml`** at the site root lists the landing page, the demo, the changelog and every guide
  page, and each page links it. No robots.txt: on a project site a crawler reads robots.txt only at
  `alexnieves-cs.github.io/`, which this repository does not serve.
- **The side list in groups**: Start here, Use it, Agents, Help, and More for a page no rule names,
  so a new guide page is never hidden for want of a group (`agent-*` pages join Agents by name).
  Previous and next follow the same order. On a phone the list folds into "All guide pages", so a
  page starts with its own words; without the script it stays open. Made for the setup pages,
  recipes and troubleshooting the guide lane is adding.
- **Lighthouse in the Pages job.** `scripts/site-lighthouse.cjs` audits one page of each kind
  (landing, guide index, a guide page, changelog) with Lighthouse 12 fetched by npx at a pinned
  version, and writes the scores to the job summary on every PR. Accessibility, best practices
  and SEO must stay at 95 or more; performance is printed without a floor, because on a shared
  runner it moves by itself. The robots.txt audit is skipped for the reason above.
- **The first run found a real problem:** the light scheme's accent (#0e8b95) measured 3.8:1 on the
  page and 4.1:1 under the primary button's white text, under WCAG AA's 4.5:1, on every link of
  every page. It is now #0a777f (5.0:1 and 5.3:1). The dark scheme was already clear.

Scores on the first local run after the fix: 100 in all four categories on all four pages.

Check: `verify:demo` `demo.meta.1` pins the shared head, the sitemap and the Lighthouse step.
