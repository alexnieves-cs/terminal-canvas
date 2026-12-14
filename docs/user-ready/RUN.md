# The user-ready run (M800–M889)

**Finished.** Every row in the ledger reads `done`, and the whole run shipped in 6.5.0 on 10 December
2026. This file stays as the record of how the run worked; the rules below bind only a thread that
sets one of these lane ids. What a person must still do by hand is in
[owed-checks.md](../manual/owed-checks.md).

Eight lanes run at once on separate branches, each PR against **`dev`**. What each item is, what it
needs and when it is done are in [PLAN.md](PLAN.md). The state is the ledger,
[m800-m889-ledger.md](../build-log/m800-m889-ledger.md), not memory.

| Lane | What | Milestones | The test it makes pass |
|---|---|---|---|
| GD | The guide | M810–M819 | A person finds the answer themselves |
| ST | The website | M820–M829 | The same, from a search result or a link |
| FR | The first run | M830–M839 | A first result in ten minutes |
| AG | Agent CLIs | M840–M849 | With the agent they already use |
| WF | Fitting the workflow | M850–M859 | From their repo to a pull request |
| RL | Reliability | M860–M869 | No work lost through a crash, a quit or an upgrade |
| FB | Crash reports and feedback | M870–M879 | They can tell us, and are heard |
| IN | Install and release | M880–M889 | Installed in five minutes |

M800 is the setup PR that added this file.

## Starting a lane

```sh
git fetch origin dev && git checkout -B <your branch> origin/dev
echo GD > .git/tc-lane        # your lane id; .git/ is never committed
```

The edit hook (`.claude/hooks/guard-paths.sh`) reads the lane and refuses another lane's files
([ownership.json](../streams/ownership.json), the same map the streams run used). A file nobody owns
is open. With no lane set the hook allows everything, which is the lead's mode.

## The rules

1. **Target `dev`.** `main` moves only when a release candidate on `dev` is merged into it, after the
   full run and a soak are green on that commit ([releasing.md](../releasing.md)); that is what ships
   a release and what rebuilds the Pages site.
2. **One item, one milestone, one PR** where the item is size S. Take the next free number in your
   lane's ten. Each milestone needs a row in [milestones.md](../milestones.md) and a log in
   `docs/build-log/` (`verify:meta milestones.1`).
3. **Update your ledger rows in the same PR**: `open #N` when it is up, `done #N` in the commit that
   merges. Rebase onto `dev` before every push; the ledger and `milestones.md` are where two lanes meet.
4. **Merge on a green `npm run check`.** A change to what the Electron app does also dispatches
   `verify-full.yml` on its branch first, because PR CI does not run those suites.
5. **Hold a lock before you open the PR.** The locks are in [PLAN.md](PLAN.md#the-locks). Look at the
   open PRs for that lock's files; if one is open, take another item and come back.
6. **A critic for a visible surface or a boundary** (CLAUDE.md): pictures from `npm run shot` for the
   first, a fresh-context read of the diff for `outward`, `redactSecrets`, import inertness and
   credentials.
7. **There is no launch freeze.** Wave 0 was docs, the site and repo automation only, ahead of a
   15 Dec launch date. Alex dropped that date on 10 Dec, so an app change merges like any other.
8. **Nothing that needs Alex.** No secret, no signing, no repo setting, no deploy, no post in his name.
   If an item turns out to need one, mark its row `held` with the reason and take the next.
9. **A check before the work.** A new check takes a scoped id and is watched failing first.

## `scripts/build-site.cjs`

A new page in `docs/guide/` is published without a row there: the script appends every guide file
its list does not name, in file-name order, labelled by the page's first heading. So a lane that writes
a guide page does not touch this file. A row in `PAGES` is only for where a page sits in the side list
and for a shorter label, and ordering the list is ST's (ST4), under the SITE lock like the rest of the
file.

## `scripts/verify-a11y.cjs`

Shared since M800's second addendum: every lane that changes a surface adds its own checks here, and
a lane that fixes a fault another lane's check holds turns that check from held to asserted in the
same pull request (FR2 fixing FR8's two "Copy" buttons was the first). Keep each touch to your own
scoped ids, or to the one held check your change makes true.

## `styles.css`

FR, AG, WF, RL, FB and IN have a fence at the end of the file, `/* ── st:<lane> ── */`. Write only
inside your own. The polish thread (M740–M759) edits the same file, so keep the CSS lock in mind.

## When an item is done

Its row in the ledger reads `done #N`, its check is in the plain tier or the nightly run, and anything
a person must still do by hand is a step in `scripts/handcheck-steps.cjs` (which renders
`docs/manual/owed-checks.md`).
