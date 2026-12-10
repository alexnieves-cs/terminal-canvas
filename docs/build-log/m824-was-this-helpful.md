# M824: "Was this page helpful?" on every guide page (FB8)

The user-ready run's item FB8, done in lane ST under the SITE lock. Every page of the guide on the
site ends with a line above previous and next: **Was this page helpful?** and a link, "Tell us what
was missing", to a new GitHub issue whose title (`Docs: <page title>`) and body (the page's URL and
its source file under `docs/guide/`) already name the page, followed by one question. The reader
only has to answer it.

- A plain issue, not one of the issue forms: the feedback form asks where the app was tried, which
  a reader of the docs may not have done yet, and the form templates are the FB lane's files. The
  `labels=docs` in the link applies only for someone who can triage; for anyone else GitHub drops it
  without a word, so the title prefix is what marks the issue.
- No script and no counter. Nothing about a visit is recorded; the issue is the whole channel.
- Built by `helpful()` in `scripts/site-guide-extras.cjs`.

Check: `scripts/site-smoke.cjs` `site.helpful.1` reads the link on a built page and decodes its
title and body.
