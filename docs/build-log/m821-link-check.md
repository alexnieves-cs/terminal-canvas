# M821: a link check for the README, the guide and the site (ST5)

The user-ready run's lane ST, item ST5. Two halves, split by whose fault a red would be.

- **Internal links, on every PR: `verify:links`** (plain tier, so `npm run check` runs it; it is
  picked up by being a `verify:*` key, never added to `verify` by hand). Every relative link,
  picture and `#anchor` in README.md, docs/guide, docs/release-notes and site/*.html must resolve,
  and so must a link to this repository's own files written as a github.com `blob/main` URL.
  Anchors are checked against GitHub's heading slugs (duplicates numbered as GitHub numbers them).
  A site page's link into what build-site makes (`./docs/x.html`, `./changelog/`, `./demo/`,
  `./assets/...`) is checked against its source: a PAGES row, the notes, docs/assets.
  `links.self.1` feeds the checker a fixture with three dead links and one in a code block, so a
  checker that matched nothing could not pass.
- **Outside links, weekly: `.github/workflows/links.yml`** runs `scripts/check-outside-links.cjs`
  (plain node 22 fetch, no dependency, no third-party action) on Monday mornings and on demand.
  A 404, a 410 or a host that does not answer is dead; a 403, 429 or 5xx is listed as unsure,
  because many sites refuse a script. A dead link opens one issue labelled `links`, or comments
  on the open one. It has no pull_request trigger, so someone else's outage never blocks a PR
  (`links.weekly.1`). A scheduled workflow runs from the default branch, so it starts once this
  reaches `main`.

**Found on the first run:** the Full mode page linked `overnight.md#the-night-as-film`, a heading
that reads "The night as a film". Fixed.
