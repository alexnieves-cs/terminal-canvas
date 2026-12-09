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

Nothing owed.
