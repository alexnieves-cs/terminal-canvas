# M727: a simpler CI, and the screenshot goldens deleted

Alex, 2026-12-09: "get rid of the screenshot baseline and CI stuff", then "make it a simpler CI
so more progress can be made", and yes to deleting the screenshot system from the repo.

## What changed

- **Pull requests run `npm run check`.** That is `verify-all.cjs` with `TC_VERIFY_FAST=1`: the
  plain-node tier concurrently, then the typecheck and the bundle, and it stops before the
  real-Electron tier. About ten minutes on the Mac runner instead of 45 to 90, and the
  Electron tier's timing flakes no longer hold a pull request. `verify.yml`'s timeout is 30.
- **The whole harness runs nightly.** `verify-full.yml` runs `npm run verify` (all three
  waves) on main at 07:17 UTC and on demand. It blocks nothing; a red night is fixed like any
  red build. `verify:meta` 16 now pins both halves: `check` on pull requests and the scheduled
  full run, so the Electron tier cannot quietly stop running anywhere.
- **The screenshot goldens are gone.** `verify:visual`, `scripts/verify-visual.cjs`,
  `verify/visual/` (the goldens and the pending list), `shots.yml` and `shot-gallery.cjs` are
  deleted, and `visual.1` with them. The goldens had drifted stale (99 of 101 by 2026-12-09)
  because the suite was hand-run since #113, and re-taking them cost a Mac gallery run, a look
  and a goldens run per restyle. `HAND_RUN` is now `verify:packaged` alone.
- **What stays.** `npm run shot` still paints every scene of the real renderer, and
  `shot-composite.cjs` still writes the reference composite a critic reads (reference over the
  fresh capture, without the golden row). The review guide's picture moved to
  `docs/assets/screens/approval.png`, and the site build no longer maps `shots/` to goldens.

## Docs

CLAUDE.md, AGENTS.md, CONTRIBUTING, README, PRODUCT, product-rules (the golden rule became "a
restyle is looked at before it lands"), verify-suites and its table, CAPTURE.md, the renderer's
CLAUDE.md and the agents' hooks and settings no longer name goldens. Build logs and archives
keep their history.
