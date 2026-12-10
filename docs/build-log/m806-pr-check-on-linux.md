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
