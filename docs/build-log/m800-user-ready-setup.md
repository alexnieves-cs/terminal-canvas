# M800: the user-ready run starts

Alex asked (2026-12-09) for a full plan of everything that makes the app ready for real users to try
and to keep in their workflow, limited to work Claude can do alone, and then approved running all of it.
The plan is `docs/user-ready/PLAN.md`: 63 items, eight lanes, four waves, each item marked parallel,
sequential or one at a time. This is its setup PR.

- **Lanes.** GD, ST, FR, AG, WF, RL, FB and IN are in `docs/streams/ownership.json`, the map the edit
  hook already reads, each with its files and its ten milestones (M810–M889). Files a finished lane
  owned and this run works in moved to the new lane: `release.yml` and `electron-builder.config.cjs`
  from B, `src/cli/**` from D, `pages.yml` from N, and W's four first-run files.
- **CSS fences.** `st:FR`, `st:AG`, `st:WF`, `st:RL`, `st:FB` and `st:IN` at the end of `styles.css`.
  The hook refuses a registered lane that has no fence.
- **Ledger.** `docs/build-log/m800-m889-ledger.md`, one row per item, linked from CLAUDE.md.
- **Run book.** `docs/user-ready/RUN.md`: target `dev`, merge on a green check, hold a lock before a
  PR that touches a shared file, and Wave 0 changes nothing the app does.
- **Check.** `verify:meta user-ready.1`: the eight lanes are registered with a range inside
  M810–M889, the fenced ones have their fences, and the ledger has a row for every item in the plan.

**Added the same day, after the first lanes opened their pull requests.** `scripts/build-site.cjs`
listed the guide's pages by hand and failed the build on a file it did not name, so every lane that
wrote a guide page had to edit one shared list, and two open pull requests each adding a row met
there. The script now appends any guide file its list does not name (file-name order, the label is
the page's first heading). `PAGES` still decides order and short labels, and a row whose file is gone
still fails the build and `verify:demo demo.docs.1`. Checked by building the site with a throwaway
unlisted page: it was written to `/docs/`, linked from the side list, and its links resolved.

Nothing owed.

## Addendum 2: the a11y check file is shared

`scripts/verify-a11y.cjs` was still owned by lane W (the UI/UX overhaul, finished in November), so
the edit hook refused it to every lane of this run. That stopped draft #196: FR2 names each setup
row's button for its agent, which fixes the fault `fr8.name.3` holds, and a held check that has come
true is red until it is turned into a plain one, in a file the lane could not touch. The file moves
from W to `shared_writable` in `docs/streams/ownership.json`, and the run book says how to touch it.
`verify:meta streams.own.1` still passes: no lane claims a shared file.
