# M806: a pull request's check runs on Linux

On 10 Dec the merge train for the user-ready run stalled on the runners, not on the code.
`verify.yml` ran `npm run check` on `macos-latest`, and the repository gets about five Mac
jobs at once. That day those slots held full-harness runs (40 to 60 minutes each) and a
five-hour soak, so a pull request's ten-minute check waited over an hour. While it waited,
other lanes merged, the branch conflicted with dev (a ledger row, a milestones row), GitHub
stopped creating a check for it at all, and the lane had to merge dev in and queue again.

`npm run check` is the plain-node tier, the typecheck and the bundle. None of it needs a Mac:
the suites are node scripts, and the two native pieces they touch (tmux, node-pty) build on
Linux, where `host.yml` already builds and runs them.

So the job picks its runner from the event:

- `pull_request`: `ubuntu-latest`. Linux runners are plentiful, so a check starts at once.
- a push to dev or main, and a manual dispatch: `macos-latest`, as before. Every merge is
  still checked on the Mac within one run, and `cancel-in-progress` keeps that to one slot.

The Electron tier is unchanged: nightly on dev and on demand in `verify-full.yml`, on macOS.

## What this does not cover

A plain suite that passes on Linux and fails on macOS is now found on the push to dev, after
the merge, not before it. That is the same place an Electron-tier failure is already found.
The job name is still `verify`, so nothing that reads the check by name changes.

## Checks

- The pull request that made this change ran its own check on `ubuntu-latest` (a
  `pull_request` run uses the workflow from the branch), which is the proof that the plain
  tier and the build pass there.
- `verify:meta` 16 and `branches.1` still pin that pull requests run `npm run check` and
  that pushes to dev run it too.

## Found on the first Linux runs

`verify:rd-l-f` `rd-l-f.kill.1` failed on several pull requests' first Linux checks with
`answered: true` straight after `kill-server`, and passed on others in the same minute. tmux
3.4 on Linux answers a client that reaches a server already going down with `server exited
unexpectedly` and status 1. `listAnswered` (`src/shared/exit-explain.ts`) read that as "a tmux
complaint we still heard", so the host counted as answering for that one sample. It is the
app's rule that was incomplete, not the test: a server that exited did not answer. The phrase
joins "no server running" and "error connecting", and `rd-l-f.answer.1` pins it.
