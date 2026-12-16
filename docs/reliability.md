# Reliability: crashes, recovery, budgets and the soak

What the app does when something breaks, how that is checked, and how to read
and re-pin the numbers. Landed as M650–M654 (ledger: `docs/build-log/m457-m509-ledger.md`, section W).

## What happens when something breaks

| What broke | What the app does | Where |
|---|---|---|
| An exception or an unawaited rejection in main, after the window exists | Recorded (scrubbed) in `crash-log.jsonl` in the app's data folder; main keeps running, because exiting would end every agent on the direct backend | `main/crash-guard.ts` |
| The same, before the first window | An error box, then exit. There is nothing to carry on behind | `main/crash-guard.ts`, `main/index.ts` |
| The boot sequence itself rejects | The same error box and exit, instead of an app with no window | `main/index.ts` (the `.catch` on `whenReady`) |
| The renderer crashes | Recorded, and the window loads again by itself, at most three times a minute. On tmux the terminals reattach | `main/index.ts` (`render-process-gone`) |
| The whole app is killed, force quit, or loses power | The next launch finds the run marker (`running.json`) nobody cleared, puts the saved canvas back, and says in one sentence what came back | `main/last-exit.ts`, `shared/persistence.ts` |

`crash-log.jsonl` never leaves the machine by itself. It keeps the newest 100
records; each has the error's name, message and stack with the data folder, the
home folder and anything shaped like a token replaced, and a count of what was
replaced.

## Reporting a crash without a server (M872)

After a crash the reopen notice's crash line has **report this**. It asks main
for a draft (`crash:report-draft`, `main/crash-report.ts`): the newest three
records the CRASHED run wrote (from its start, kept as `since` in the run
marker, to this launch), each path-scrubbed again as it is read,
then the whole body scrubbed again by `buildCrashReport` (`shared/feedback.ts`).
The notice shows how many records go and how many secrets were replaced (when
written and now, added together) and the body itself, and only **open the
draft** opens anything: a GitHub `issues/new` link in the person's browser
through `link:open`. Nothing is posted. A crash with no record (a force quit, a
power loss) still gets a draft that says no error was recorded.

The second scrub is not redundant: a record written by an older build predates
any scrubber rule added since, and a file on disk is something anything could
have appended to. `verify:reliability report.1` plants a raw token in the log
of a killed app and finds it gone, and counted, in the preview.

The same line offers **open the previous canvas** (M865) when the layout time
machine has a snapshot from before the crashed run began: one click restores it
as a new workspace beside the current one, in case the last save is the state
that crashed.

The diagnostics export (⌘⌥D, M874) carries the crash log too, scrubbed again,
and lists every file with its size and scrub count before anything is written;
it writes exactly that preview.

The title ends in `[crash xxxxxxxx]` (M873), a fingerprint of what broke that is
the same on every Mac, and the body starts with it as a comment.
`.github/workflows/crash-duplicates.yml` closes a second report of an open crash
onto the first and keeps a fixed crash that comes back open as a regression.

## Crash reports that leave the machine

Off by default, and there are two separate switches in Settings, Privacy & export:

- **Sentry DSN** (since M112): a person's own Sentry project. Reports go there and nowhere else.
- **Send crash reports to the maintainers** (M652): the opt-in toggle for the
  project's own address. **That address does not exist yet**: `PROJECT_DSN` in
  `main/telemetry.ts` is empty, so the toggle sends nothing, and its description
  says so. When a DSN is added, it goes in that constant and the description
  loses its last clause in the same change. `verify:file telemetry.6` fails if
  only one of the two moves.

Either way every event passes `scrubEvent`, an allowlist that drops
breadcrumbs, request, user, tags and frame variables, and runs each kept
string through `redactSecrets`. A native dump (process memory) rides only its
own setting and never the maintainers' toggle.

## The checks

`npm run verify:reliability` (in `npm run verify`, Electron tier) launches the
built app as a child process and drives it from outside
(`scripts/lib/real-app.cjs`: stdout, the control socket, DevTools).

- `recover.*`: six terminals, `SIGKILL`, relaunch. The same panels in the same
  places, the same process ids on tmux, one sentence in the notice. Then the
  renderer alone is crashed and must come back. Then a clean quit must not be
  called a crash.
- `perf.*`: the budgets below.

Plain-node halves: `verify:file crash.1`–`crash.3` (the guard's policy),
`crash-report.1`–`.5` (the draft, its count, which records it reads, and the run's window),
`telemetry.6` (the toggle), `verify:layout persist.6` (the run marker and the words).

## The budgets

Budgets are for the hosted macOS runner, where the gate runs. Each is the
runner's measured figure with wide headroom: they catch a start that takes
three times as long or a canvas that drops to a slideshow, not a 15% drift.
Every run prints its figures as `MEASURE` lines whether it passes or not.

| Budget | Check | Limit | Measured on the runner |
|---|---|---:|---|
| Cold start: spawn to a mounted canvas and an answering control door, best of the suite's launches | `perf.cold.1` | see `BUDGETS` | see the ledger |
| Frame time while panning, 50 terminals, p95 of 120 frames | `perf.frame.1` | see `BUDGETS` | see the ledger |
| Frame time while pinch-zooming, 50 terminals, p95 of 120 frames | `perf.frame.2` | see `BUDGETS` | see the ledger |
| Idle CPU: whole process tree, 50 idle terminals, 20 s, percent of one core | `perf.idle.1` | see `BUDGETS` | see the ledger |

The limits live in one place, `BUDGETS` at the top of
`scripts/verify-reliability.cjs`, each beside the figure it was pinned from.

**To re-pin one:** take the `MEASURE` lines from three green runs of the
`verify` job on `main`, write the worst of the three into `measured`, and set
`budget` to about three times that. Tighten only with a reason; a budget that
flakes gets fixed, never moved out of the gate.

`TC_PERF_BUDGET_SCALE=<n>` multiplies every budget for a machine that is not
the runner. CI never sets it.

Idle CPU is the part of energy impact this suite can measure from outside.
The soak holds the same figure after hours of use (its idle phase, below).

## The soak

`npm run soak` (`scripts/soak.cjs`), and `.github/workflows/soak.yml` on the Mac runner:

- **Weekly**, 08:00 UTC, 20 terminals for 5 hours: Sundays the `terminals`
  profile (every panel a shell printing), Wednesdays the `work` profile (M869:
  most terminals replay a real Claude Code turn on a loop and commit in their
  own git repo, with four review nodes over them and three workflow panels).
- **On demand** (Actions, soak, Run workflow): up to 330 minutes, which is what
  one hosted job allows, with `panels` and `profile` inputs. **One run at a
  time:** a soak holds a Mac runner for hours, and the project's other checks
  queue behind it.
- **On a pull request that touches the soak's own files**: a 10-minute smoke
  of each profile.

GitHub starts the weekly run hours after its line (the Sunday one has started
anywhere from 15:06 to 23:20 UTC), so nobody is watching when it ends. A red
scheduled soak opens one issue labelled `soak-red` that quotes the run's own
failure list, and the next green scheduled soak closes it (M900). A dispatched
soak never reports there: read its summary yourself.

It samples once a minute from outside the app: memory (whole tree and main),
main's open file descriptors, process count, the renderer's JS heap and DOM
node count, sessions alive (main's list and tmux's), CPU, and disk.

It fails when the app exits, when any terminal's process dies, when scrollback
on disk passes its per-panel cap, when a clean quit leaves a session behind,
or, on a run of 90 minutes or more, when a series **grew** after the warm-up:
both its slope per hour and its first-to-last-quarter difference over the
limits in `LIMITS`. A shorter run is a smoke and reports growth without judging it.
The two memory series (`reclaimable` in `LIMITS`) must also END above the highest
sample of their own warm-up: `ps` reports resident size, and macOS compresses or
purges pages under the runner's memory pressure and hands them back later, so a
flat app can dip and return. The 2026-12-06 run did exactly that (1,204 → 871 →
1,085 MB, flat after) and read as 58 MB/hour until this rule. The summary marks
such a series "returned to its warm-up level".

Two more rules on a judged run (M868):

- **A ceiling.** Flat is not small. Where the whole tree's memory ENDED (the
  last quarter's median) must be under `CEILING`, a base plus a figure per
  terminal. It is the line the terminal memory cap is held to: at most
  `FULL_BUFFERS_OFFSCREEN` off-screen terminals keep their full 10,000-line
  buffer (`memory-ration.ts`), so fifty terminals cost a bounded amount however
  often a person sweeps across them.
- **An idle energy budget.** After the last sample every terminal gets a
  Ctrl-C, nobody touches the canvas for a minute, and the tree's CPU is
  averaged over the next two minutes against `IDLE.budgetPct`. On macOS, `top`'s
  energy-impact score and idle wake-ups for the same window are printed beside
  it, reported and not yet judged.

Each run prints a line per sample to its log and uploads `samples.csv`,
`summary.md` and `chart.svg`, and writes the summary to the job page.

**How the limits were pinned (M869).** From three full-length runs of the
`terminals` profile on the hosted runner, read from their logs:

| Run | Tree, slope / difference | Main | Files | Heap | DOM | Tree at the end |
|---|---|---|---|---|---|---|
| 6 Dec, weekly | 58.1/h, 189 (dipped and returned) | -0.3/h, 2 | 0, 0 | 0.8/h, 3 | 0, 0 | 1,091 MB |
| 8 Dec, dispatched | 59.6/h, 207 (dipped and returned) | 0.5/h, 2 | -0.1/h, 0 | 0.6/h, 2 | 0.1/h, 0 | 1,098 MB |
| 10 Dec, dispatched on dev | 25.7/h, 109 | -0.2/h, 3 | 0, 0 | -3.2/h, -9 | 0.1/h, 0 | 988 MB |

Each limit is about three times the largest figure, and never under a floor
of one step that would matter (a series that did not move at all would
otherwise get a limit of zero). The tree's figure comes from the 10 Dec run
only: the other two dipped and returned, which the reclaim test judges, so
their slope measures the OS. The idle phase and the ceiling are newer than
those runs. The ceiling was re-pinned on 11 Dec (M869) from the runs below, made after
the cap, on both Electron 43 and Electron 45:

| Run | Electron | Profile | Terminals | Tree at the end |
|---|---|---|---|---|
| 10 Dec, 6.5.0 candidate (d09aeb0) | 43 | terminals | 20 | 1,075 MB |
| 10 Dec, 6.5.0 candidate (2395c35) | 43 | terminals | 20 | 1,218 MB |
| 10 Dec, dispatched on dev | 43 | terminals | 50 | 1,367 MB |
| 11 Dec, 6.6.0 candidate (67abac5) | 45 | terminals | 20 | 1,127 MB |
| 11 Dec, dispatched on dev | 45 | work | 20 | 1,021 MB |

Fifty terminals end only about 150 MB above twenty, because the cap holds the
off-screen buffers to a fixed count. Most of the figure is therefore the base,
not the per-terminal cost. Two identical 20-terminal runs ended about 150 MB
apart, so the ceiling sits about a fifth above the highest reading at each
size: `1300 + 8 per terminal`, which is 1,460 MB at twenty and 1,700 MB at
fifty. The first pin (`800 + 25`) was too tight at twenty (1,218 of 1,300) and
far too loose at fifty (2,050).

**To re-pin:** run the soak (one at a time), read the per-minute lines from the
job logs, write the largest slope and difference into `measured`, and set the
limits to about three times them. Tighten only with a reason; a limit that
flakes gets fixed, never moved out of the soak.

## Running these off a Mac

The suite and the soak also run on Linux under `xvfb-run`, which is how they
were developed. Two things to know: tmux needs a UTF-8 locale
(`LANG=C.UTF-8`), or it rewrites the tabs in its listing and the app sees no
sessions; and software rendering needs `TC_PERF_BUDGET_SCALE`.
