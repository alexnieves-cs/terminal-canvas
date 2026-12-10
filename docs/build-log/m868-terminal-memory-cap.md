# M868: a cap on terminal memory, a soak ceiling and an idle energy budget

RL5 of the user-ready run (backlog #64).

**Why M508 was not a cap.** M508 trims the scrollback of a session nobody has
looked at for half an hour, from 10,000 lines to 1,000. A clock is not a cap.
A person who sweeps across the canvas every few minutes resets every clock,
and the soak does exactly that. Fifty terminals then keep fifty full buffers
for the life of the renderer. xterm stores a buffer as typed arrays of about
12 bytes a cell, so one full buffer at 120 columns is about 14 MB, and fifty
are about 700 MB that no timer ever gave back.

**The change.** `memory-ration.ts` adds `FULL_BUFFERS_OFFSCREEN`. Of the
off-screen sessions still at full depth, only the most recently seen ones up
to that number keep it, and the rest are trimmed on the next minute's tick,
whatever their clock says. A live session is never trimmed, a rationed one
does not count against the cap, and going live restores the full buffer as
before. Each trim is a `configure`, never a dispose or a kill (`mem.5` still
reads the body). So the renderer's terminal memory is bounded by
`LIVE_BUDGET` plus `FULL_BUFFERS_OFFSCREEN` full buffers, plus a tenth of one
for every other session.

**The soak holds it.** On a judged run `scripts/soak.cjs` now also fails when:

- the whole tree's memory ENDS (its last quarter's median) over `CEILING`, a
  base plus a figure per terminal, so "flat but huge" no longer passes;
- after the last sample, with every terminal stopped (Ctrl-C) and nobody
  touching the canvas, the tree averages more CPU over two minutes than
  `IDLE.budgetPct` (the idle energy budget). On macOS, `top`'s energy-impact
  score and idle wake-ups are printed beside it, reported but not judged.

The first PR smoke measured idle at 1.1% of one core with twenty stopped
terminals (budget 30%, the figure `perf.idle.1` holds fifty fresh shells to).

**Found on the way: "New workflow" was refused from every door.** The
creation verb saved `{ nodes: [] }`, and main's schema refuses a template
with no node, because it instantiates nothing and the layout reader drops it.
So the Create sheet, the palette row, `tc plan create-workflow` and an action
node all failed with "nodes: Too small" and opened nothing. The release tags
6.1.0, 6.3.0, 6.4.0 and 6.4.1 all have it: **6.4.1 as shipped has this bug**,
so it belongs in the next release's notes as a fix. The soak's work profile
(M869) found it on its first smoke. `newWorkflowGraph()` in
`template-library.ts` now gives every door one terminal step to start from.

**Checks.** `verify:registry mem.cap.1` (twenty fresh off-screen sessions keep
only the cap's worth of full buffers, no live one is touched, and the answer
is stable), `mem.cap.2` (a rationed session takes no place under the cap; the
clock still trims), `mem.cap.3` (through the registry: twelve sessions trimmed
to the cap on one tick, oldest seen first, no kill). `verify:layout
library.new.1` holds New workflow's first graph to main's own schema and
requires the verb to save exactly that. Each check was watched red on the old
code first.

**Still owed.** One full fifty-terminal soak run with the cap, one at a time on
the Mac runner, to re-pin `CEILING` from its own figure (today's pin comes from
the 20-terminal runs and a 49-minute fifty-terminal run made before the cap).
