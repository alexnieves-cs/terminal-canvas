# M817 — Guide truth check (GD7)

**Lane:** GD (the guide), user-ready plan. **Status:** finished 2026-12-09.

## What landed

`scripts/guide-truth.cjs` and `verify:meta guide.truth.1` (plain tier, so `npm run check` runs
it on every PR). For every page in `docs/guide/` it looks up, as text:

- each `⌘` chord in backticks in `src/shared/shortcuts.ts`;
- each dotted setting key in backticks in `src/shared/settings-schema.ts`;
- each bold name ending in `…` (a palette row or button) somewhere in `src/`;
- each quoted heading of `troubleshooting.md` in `src/`, with `…` for the part the app fills in.

A count clause keeps it from passing by reading nothing.

## Red first

The first run, before the guide was fixed, found seven real misses: **Add a custom command…**
lives in `shared/onboarding.ts`, not the renderer (the lookup widened to `src/`); a bare `⌘` in
prose was read as a chord (skipped now); and three troubleshooting headings quoted one variant
of a sentence the code builds from parts (`Install it`/`Install them`, `ended`/`all ended`). The
headings now use `…` for the part that varies, with an example under each.
