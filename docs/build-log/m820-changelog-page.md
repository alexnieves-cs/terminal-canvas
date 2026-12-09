# M820: a changelog page and an Atom feed (ST3)

The user-ready run's lane ST, item ST3. The site gains `/changelog/`, every release newest first,
and `/changelog/feed.xml`, an Atom feed of the same entries, so a person can follow new releases in
a feed reader without a GitHub account.

- **One source.** Both are built from `docs/release-notes/<version>.md`, the same files release.yml
  puts on the GitHub release page, by `scripts/site-changelog.cjs` through the app's own Markdown
  grammar (no Markdown library, as for the guide). A link from a note to a guide page lands on the
  published page; any other relative link points at the file on GitHub, and one that resolves to
  nothing fails the build.
- **Dates are data.** `docs/release-notes/dates.json` holds each release's date. Pages checks out one
  commit, so git has no history to ask, and a feed whose dates moved with every build would show
  every entry as new. A notes file with no date fails the build and `demo.changelog.1`. The dates
  come from the GitHub release where there is one and from the version bump commit before that.
- The landing page and the guide link the changelog in their top bar, the landing page's footer
  links the feed, and both pages advertise it with `<link rel="alternate">` so a reader finds it
  from the address alone.
- No script, as on every site page: the CSP stays `default-src 'none'`.

**Cutting a release now takes one more line:** the version and its date in `dates.json`, beside the
notes file.

Check: `verify:demo` `demo.changelog.1` builds both files into a scratch folder and counts one
section and one entry per notes file.
