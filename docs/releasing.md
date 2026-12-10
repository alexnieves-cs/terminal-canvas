# Releasing

A release moves one tested commit from `dev` to `main` and then builds it. Each step below is a
button or a merge. Nothing has to be done by hand on a branch.

1. **Bump on dev.** In one pull request to `dev`: raise the version in `package.json` (and the
   lock file), write `docs/release-notes/<version>.md` for users, add the date to
   `docs/release-notes/dates.json`, a CHANGELOG entry, and update `verify:meta version.1` and the
   README status line. If people asked for something this release answers, add a "You asked"
   section to the notes: `node .github/scripts/feedback-digest.cjs --you-asked <last release date>`
   prints those lines from the weekly digests in `docs/feedback/`. Merge it. Its merge commit is
   the **candidate**. `guide-shots.yml` re-takes the guide pictures on this PR and pushes them
   to its branch, so they are part of the candidate.
2. **Test the candidate.** Dispatch `verify-full.yml` and `soak.yml` on `dev` while the candidate
   is dev's head (or note its sha). Both must go green. One re-run of a failed job at most, and
   the failure is understood first.
3. **Open the release pull request.** Dispatch **release-train** (Actions → release-train → Run
   workflow) with the candidate sha, or leave it empty for dev's head. It refuses a sha that
   doesn't have both green runs, makes `release/<version>` at it and opens `release: <version>`
   into `main`, with the notes and an upgrade note as its body. If the repository doesn't let
   Actions open pull requests, the run summary has the link that opens it in one click.
4. **Merge it with a merge commit** (never a squash), then dispatch `release.yml` on `main` with
   `release: true`. It builds both DMGs, installs each on a fresh runner, attests them, publishes
   the release, points the Homebrew cask at it and merges `main` back into `dev`.

Guide-shots skips the release pull request into `main` (M895), so nothing lands on
`release/<version>` after the train makes it. If a commit does appear there, don't merge: the
release would no longer be the sha the runs passed.

Later commits on `dev` don't come along: only the candidate the runs passed is released.
