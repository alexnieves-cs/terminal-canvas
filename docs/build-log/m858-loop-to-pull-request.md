# M858: the loop ends at a pull request (WF2)

The user-ready run's lane WF, item WF2. FR1's walk (M830) stopped at **Mark reviewed**. A person's
work does not stop there: it ends at a pull request. This extends the walk from start through
review, commit, push and PR, against a local remote, with `gh` signed out and then signed in, and
closes each gap it found.

## What the walk found

1. **No way out of a reviewed task.** After Mark reviewed, a task started from the new-task sheet
   offered Accept… (merge into the main tree), Commit… and Discard…, and nothing that pushed or
   opened a request. The board's Open PR only works for a GitHub-issue item (`board:open-pr`, through
   the broker); a task typed into the sheet has no issue. The guide's recipe 1 already told people
   to "choose Open pull request in the review".
2. **A fresh Mac cannot commit.** A clean HOME has no git identity. On Linux git refuses outright;
   on a Mac it often guesses `user@host.local`. Either way nothing told the person what to set.
3. **No `gh` sign-in, no word about it.** Nothing in the app read whether the GitHub CLI was there or
   signed in.

## What changed

- **`lane:publish`** (one new invoke channel), `src/main/lane-publish.ts` over the shared contract in
  `src/shared/lane-publish.ts`. Accept's twin, held to its gates: a dry-run plan first (branch, base,
  remote, the uncommitted files, `gh`'s standing), then the confirm, which re-reads the head and the
  dirty list and answers `moved` if either changed. It commits the reviewed files under the task's
  title, pushes with `-u` and no prompt (`GIT_TERMINAL_PROMPT=0`), and runs `gh pr create` with the
  branch, base, title and body as single arguments. Every refusal names the fix: no remote
  (`git remote add origin`, `gh repo create`), no git name (`git config --global user.name/email`),
  `gh` signed out (`gh auth login`), `gh` missing (`brew install gh`). A push that opened nothing
  still names the GitHub compare page for a GitHub remote. A remote URL is shown without a
  `user:token@`. A second press finds the request already open.
- **Open pull request…** in the task's focus view (`FocusTask.tsx`, `review/useLanePublish.ts`), next
  to Accept…, blocked until the current changes are marked reviewed.
- **The body is the task's evidence**: `prBody` with the files reviewed on the canvas, the checks the
  canvas saw run (or that none was witnessed) and the open comments, through `outward`. It now takes
  a lead line, so a sheet task's request says "Opened from a Terminal Canvas task." rather than
  "Dispatched from the Terminal Canvas board."
- The guide's recipe 1 now says what the button does and what it asks of a fresh machine.

## Checks

- `verify:review publish.1`–`.8` (plain tier, real git, a bare remote whose push URL is a folder and
  whose fetch URL names GitHub, a fake `gh` runner): every refusal before a write, the plan, a lane
  that moved, the identity refusal, signed out (pushed, upstream set, compare URL), signed in
  (opened, body as one argument, a second press finds it), `gh` missing, and the pure readers.
  `publish.2` was watched going red with the dirty-list re-read taken out.
- `verify:first-run:walk fr-walk.pr.1`–`.4` and `fr-walk.pr-steps.1` (Electron tier, nightly): the
  clean machine gains a bare `origin` and a `useConfigOnly` git config, so the walk takes the same
  path on Linux and the Mac. Reviewed to an open request takes 8 steps on a fresh machine: three
  rounds of Open pull request… and Push and open, with `git config --global` and `gh auth login`
  run in a terminal between them (a machine with both takes 2). The reviewed-result budget is
  counted before the request, so it is unchanged. A fake `gh`
  (`scripts/fixtures/first-run/bin/gh`) is signed in once the file the real one writes exists, and
  records what `pr create` was given.
- `verify:ipc` counts the new channel.

## Not done

- The app does not run `gh auth login` itself: it needs a browser and a one-time code, so it stays
  the person's terminal command, named in the answer.
- A remote that is not GitHub gets a pushed branch and no request (the answer says to open it where
  the repository is hosted).
