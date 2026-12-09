# M825: the landing page pass (ST1)

The user-ready run's item ST1, done in lane ST under the SITE lock, after AG1 (#145) gave the app
one table of supported agents.

- **Proof above the fold.** The hero is two columns from 1000px: the words and the buttons on the
  left, the app's own canvas screenshot on the right, so a visitor sees the product before they
  scroll. On a phone the picture follows the buttons.
- **One download button that names the chip.** `site/landing.js` asks Chromium's client hints for
  the architecture, then reads the WebGL renderer ("Apple M…" or "Apple GPU" is Apple Silicon;
  Intel, AMD or NVIDIA is Intel). With an answer, the button says "Download for Apple Silicon" or
  "Download for Intel" and points at the versionless `.dmg` release.yml uploads under
  `releases/latest/download/`; the line under it links the other build. With no answer it keeps the
  release page, which has both, because a wrong `.dmg` costs more than one click. Safari's user
  agent says "Intel Mac OS X" on every Mac, so the user agent is never read for the chip.
- **Homebrew in one line** with a copy button, the same command the install guide gives; the
  install section's commands get copy buttons too.
- **Works with**, a strip of agent names as text, filled in at build time by
  `scripts/site-landing.cjs` from `supportedAgentNames()` in `src/shared/agent-support.ts`, so a new
  agent row reaches the page with no edit here. No logos: a logo is someone's trademark used as
  decoration, and the name says the same thing. The version in the eyebrow comes from
  `package.json` the same way. A marker missing from the page fails the build.
- **The page's CSP** gains `script-src 'self'` for that one file. Nothing inline, nothing remote,
  no `innerHTML`, and every link works without it.

Checks: `verify:demo` `demo.site.3` (the one script and its CSP, the button's own href) and
`demo.landing.1` (the strip and version are markers filled from their sources, the script names
only the two stable `.dmg` names release.yml makes, the brew line matches the guide);
`scripts/site-smoke.cjs` `site.landing.1` runs the script in a browser on the built site.
A fresh-context critic looked at screenshots at three widths before merge; from its notes the brew line became one scrolling line with its copy button on the label row, the picture comes before the command on a phone, the picture got the wider column, and the headline breaks after "side by side."
