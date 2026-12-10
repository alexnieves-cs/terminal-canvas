# M877 (FB5): the weekly feedback digest

Every Monday at 07:17 UTC, `feedback-digest.yml` writes `docs/feedback/<year>-W<week>.md` for the
week that just ended and opens it as a pull request into `dev` from its own `feedback/<week>`
branch. A dispatch can digest any week (`week: YYYY-MM-DD`).

- **What counts** (`.github/scripts/feedback-digest.cjs`): issues, never pull requests, labelled by
  the intake forms (M870: `feedback`, `bug`, `enhancement`), opened by someone other than the
  repository owner and not by a bot. The owner's starter issues and notes are work items, and
  counting them would invent interest.
- **The file**: counts (opened, closed with a change, closed without one, still open), themes (by
  form, with feedback grouped by the form's "Where did you try it?" answer), what shipped in
  answer (closed as completed that week), and a **You asked** list between markers.
- **Release notes**: `--you-asked <date>` prints the You asked lines from every digest of a week
  ending after that date. `docs/releasing.md` step 1 says when to use it.
- **Honest when empty**: a week with nothing says so in words. Discussions are off in this
  repository, and the file says they weren't read. The first file, `2026-W49.md`, is empty for
  that reason.
- Titles are flattened and kept from mentioning anyone, as the Known issues list does.

## Checks

- `verify:feedback-digest` (new suite) runs the script's `--self-test`: the ISO week edges,
  counts that leave out the owner, bots and pull requests, the themes, the title cleaning, You
  asked and its date cut-off, the empty week, and no em dash.
- `verify:meta feedback.1` pins the workflow: weekly or by hand, no issue triggers, the self-test
  first, the dispatched week checked, and pushes only to its own branch.

## Owed

The first Monday run (14 Dec). It's the first time we'll know whether Actions may open pull
requests here. If they can't, the run warns and puts the compare link in its summary.
