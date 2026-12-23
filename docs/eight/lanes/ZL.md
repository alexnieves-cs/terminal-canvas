# ZL: Build the merge line (M1050–M1059)

Wave 2 is twelve threads merging into one branch. In the four days before this run, the milestone table
was edited 86 times and one ledger 65. This lane makes twelve threads merge without queueing.

**Done when**
- **Generated tables.** `docs/milestones.md` rows from M1000 on come from the build logs themselves, and
  the run's status page from `docs/eight/state/*.md`. No lane edits a shared table again.
- **`package.json` stops being shared for checks:** a new `scripts/verify-*.cjs` runs because it exists. Keep `npm run
  verify:<name>` working for the suites that have it.
- **`verify-meta.cjs` is split** so that a lane adds a check in its own file.
- **Ownership is checked on the pull request,** not only by the edit hook: the hook does not see a file
  changed from the shell. A pull request names its lane; a change to another live lane's file fails.
- **The critic step is recorded.** A pull request carries who broke it, who read it, on which commit, and
  what they found. CI fails when that is missing or names an older commit with source changes after it. CI checks the record; it does not
  call a model and needs no key.
- One command, `npm run eight`, prints each lane's state, open pull requests and whether `dev` is green.
- `npm run check` stays at about two minutes on the CI runner.

**Watch for**
- `verify:meta` pins much of this (`milestones.1`, `ledger.1`, check 19 on the runner, 22 on ids). Replace a
  pin with one as strong; do not drop it.
- Write the check so that work from before this run still passes.
- ZS needs the old CSS fence checks changed early. Do that first.
- Pull requests from Dependabot and from people outside the run have no lane, and must still pass.
