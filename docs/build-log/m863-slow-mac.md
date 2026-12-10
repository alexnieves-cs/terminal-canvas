# M863: a slow-Mac figure, printed every night (RL8)

The user-ready run's lane RL, item RL8. `verify:reliability`'s budgets are the hosted runner's numbers,
and the runner is a fast machine. Many people's Macs are not.

## The suite (Electron tier, `verify:slow-mac`, nightly)

`scripts/verify-slow-mac.cjs` slows the renderer four times (DevTools `Emulation.setCPUThrottlingRate`,
rate 4) and checks the throttle took (the same loop runs at least 2x slower), then measures:

- **First run**: the FR1 walk (`scripts/lib/first-run-walk.cjs`), launch to the reviewed diff, and the time
  the person waits on the app.
- **Frames**: a second launch on the harness profile, twenty terminals opened at full speed, then panned
  and pinch-zoomed by a wheel event every frame at 4x; p95 frame interval.
- **Typing**: a line typed into a terminal through the renderer's pty door, to the frame after its echo
  arrives back. Not to its pixels: under WebGL xterm draws no DOM text to read
  (`verify-xterm-detach.cjs` says why).

Only the renderer is slowed: DevTools has no throttle for main or the shells, and the renderer is where a
slow Mac is felt. Cold start is not throttled, since the throttle can only be set once the page exists.

These are figures, not a gate. Budgets are about 3x the first figures and scale with
`TC_PERF_BUDGET_SCALE`, there to catch the run that falls over.

## Printed nightly

`scripts/night-figures.cjs` reads the night's `verify.log` and writes a table to the run page
(`$GITHUB_STEP_SUMMARY`, a `verify-full.yml` step that runs whether or not the night passed and never
fails it): the slow-Mac figures, the FR1 walk's wait and steps, the FR8 keyboard walk's keys, and the
100,000-file repository's time to the diff. A figure no suite printed reads "not measured tonight".

Plain-tier checks on every PR (`verify:night-figures`): the suite is filed in the Electron tier with
the 4x throttle and its check; every figure the printer looks for is an id some suite measures (watched
red by renaming `slow-mac.echo` in the printer); the printer's table on a canned log; and the workflow
step's place after the harness.

## First figures (Linux cloud container, Xvfb, software paint)

| Figure at 4x | Measured |
|---|---|
| throttle ratio | 4.0 to 6.4 |
| first run, waiting on the app | 2.8 to 3.1 s, 8 steps |
| pan, 20 terminals, p95 | 217 ms (median 33) |
| pinch-zoom, 20 terminals, p95 | 183 ms (median 83) |
| typed line to echo | 225 ms |

Re-pin from the Mac runner's MEASURE lines once a few nights have run.

Found on the way: `R.openPanels` waits for each panel's session to show in the control door's `list`
after walking the camera to it, and in the Linux container a started shell never showed there, so this
suite opens its terminals with the control door and waits for them on the canvas instead.

On the Mac runner the echo needed three changes before it read true: the terminal typed into is one
the control door lists as running (on a Mac a session starts when the camera reaches it); the line
is typed only once the terminal has been quiet for a second, because a shell still starting answers
the terminal's own queries and those replies landed inside the typed line and ran as commands; and
the line is `echo tc""123`, so the marker only arrives in the shell's answer. The throttle's own
check takes the best of three readings each way, since one reading caught the page busy after the
walk.
