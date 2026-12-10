# M865: after a crash, the previous canvas is one click away (RL4)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane RL). Stacked on M872 to M874
(it adds a verb to the same crash line) and held as a draft until the 15 Dec launch has passed.

The plan's test: one click restores the last good layout.

## Why

After a crash the canvas comes back as it was last saved. That is usually right, and sometimes it
is the very state that crashed: a layout that crashes the app on load crashes it again. The layout
time machine (M93) already keeps the last twenty saves, but finding it after a crash meant knowing
it existed and which row to pick.

## What changed

- **The crash line in the reopen notice offers "open the previous canvas"** when there is one. Its
  tooltip says how many panels it holds and when it was saved. One click restores it the way the
  Workspaces pane's time machine does: as a NEW workspace beside the current one, which is never
  touched, and the app switches to it. The line then says so.
- **Which snapshot (`previousCanvas`, `shared/persistence.ts`):** the newest one taken BEFORE the
  crashed run began and holding at least one panel. Every save of the crashed run is a snapshot
  too, so the newest snapshot overall is the same canvas that came back. Before the run began is
  the canvas as the last run that did not crash left it.
- **When the crashed run began** comes from the run marker's `since` (added in M872); the crash
  record a launch hands out now carries it (`LastExit.since`). A marker from an older build has no
  `since`, and then nothing is offered rather than a guess.

## Checks (each watched red first)

- `verify:layout prev-canvas.1`: the offer is the newest snapshot before the run began with a
  panel; none before it, none with a panel, or no start on record offers nothing.
- `verify:layout prev-canvas.2`: the crash record a launch hands out carries `since`.
- The restore itself is M93's, checked by `verify:layout snap.2`.

Both failed first (`286/288`: the function and the field did not exist).

## Not done

No Electron check: the recovery suite's fixture is one run, so it has no snapshot from before the
crashed run to offer. A two-run fixture belongs with RL6's second soak profile.
