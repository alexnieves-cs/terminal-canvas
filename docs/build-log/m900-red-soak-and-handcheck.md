# M900: a red scheduled soak files itself, and the weekly hand-check stops crying wolf

Two scheduled jobs that nobody watches, found red or late on 13 to 16 December while 6.6.1 went out.

## Why

**The soak.** GitHub starts this repository's schedules late, and not by minutes: the Sunday soak
(08:00 UTC in the file) has started between 15:06 and 23:20 UTC, the nightly run between nine and
nineteen hours after its line. The soak then takes five hours. So nobody is looking when it ends,
and nothing said so when it was red: the soak of 6 December failed on memory growth and was found
two days later by a thread that happened to list the runs. The night ([M860](m860-nightly-red.md))
and the Mac check on a push to `dev` ([M801](m801-red-mac-push.md)) already file themselves. The
soak was the one left.

**The hand-check.** `handcheck.yml`'s first scheduled run (15 December) was red on two arms, and
neither said anything about the app:

- **Arm 28** (a real codex turn, then its session file) ran `codex exec` through `execFile`, which
  hands a child an open stdin pipe. codex 0.177 prints "Reading additional input from stdin..." and
  waits for it to end. It waited the arm's whole three minutes, was killed, and read as "exit 1; no
  thread.started in the stream": not a pass, and not the "codex is not signed in here" skip either,
  because the line that says so is printed after stdin closes. Measured with the same codex and an
  empty home: 20 s (the probe's timeout) with the pipe open, 0.4 s and "Not logged in" with it
  ended. With a signed-in codex the arm would have hung the same way.
- **Arm 19** (`perf:stage1`, frame times with 30 panels) judged the hosted runner against the 16.7 ms
  frame limit and missed it at 68 to 200 ms p95. The script already refuses to judge frames on a
  software GPU ("a VM, xvfb"), but a hosted macOS runner is a VM whose paravirtual GPU gives the
  page a WebGL context, so it did not count as one.

## What changed

- **`.github/scripts/nightly-red.cjs`** takes `--kind soak`: its own label (`soak-red`), title and
  marker. It reads the soak's `summary.md` and quotes the `**Failed** (n):` list `scripts/soak.cjs`
  wrote (which series grew, or the ceiling passed, with the profile from the heading). No list means
  the job died before the soak judged anything, and the issue says that instead.
- **`soak.yml`** gets a `report` job, gated to the schedule, with `issues: write` on that job alone.
  A dispatched soak is somebody's own run and a pull request shows its own check, so neither reports.
  A `report_test` input (`none`, `red`, `green`) skips the soak, writes a canned summary on Ubuntu
  and runs the report, the same door `verify.yml` and `verify-full.yml` have.
- **The reporter's self-test** now reads `scripts/soak.cjs` (`red.17`: the parser matches the lines
  the soak prints), so all three report jobs check that file out.
- **`scripts/handcheck.cjs`**: `run` ends the child's stdin at once. No arm writes to it.
- **`scripts/handcheck-steps.cjs`**: arm 28's failure carries the last lines of output, so a refusal
  the sign-in pattern does not know reads as what it is. Arm 19 is a skip, with the GPU named, when
  `perf:stage1` judged nothing; a pass that measured nothing would read green every week.
- **`scripts/perf-stage1.cjs`**: a paravirtual renderer counts as a VM's GPU. Frame times are still
  recorded there, and neither frame limit is passed or failed.

## Checks

- `nightly-red.cjs --self-test` `red.14` to `red.17`: the failure list is quoted and stops at its
  end, a summary with no list blames what came before, the soak kind never shares a label, title or
  the suites' words, and the parser matches `soak.cjs`'s own lines.
- `verify:meta` `soak-red.1`: the report is gated to the schedule, scoped, called with `--kind soak`,
  and every report job checks out the soak script. Watched red with the file taken out of
  `verify.yml`'s sparse list.
- `verify:meta` `handcheck.runner.1`: the closed stdin, the skip and the paravirtual word. Watched red
  with the `stdin` line removed.

## What it does not do

- It does not make the schedule punctual. That is GitHub's queue; the crons are unchanged (the
  matrix reads `github.event.schedule` to pick the Wednesday profile, so a cron edit has to change
  both).
- Arm 19's frame limits are still owed on a real Mac, with a main worktree to compare against.
- The label and the report only exist once this file is on `main`: a schedule runs the default
  branch's workflow.
