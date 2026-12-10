# M867: the run marker catches a late tmux session, and a kit stall is judged whole

Two flaky `verify-full` checks (M866 traced the rest) were red because the app did the wrong
thing, so they are fixed in the app. A third, `verify:review publish.1`, went red on every Mac
run after WF2 landed and is fixed here too, because it blocked this milestone's proof.

## `verify:reliability recover.0`: the run marker missed a terminal

Seen red on run 48465967668: six terminals, the layout saved, but `running.json` did not name
all six within 20 s. recover.1 found the marker in place and all six tmux sessions alive.

**Cause.** The marker is rewritten from the PTY manager's spawn and exit events, coalesced to one
`list()` 250 ms after the first. On tmux the spawn event fires when the tmux CLIENT starts, and
`list()` asks the tmux server, which on a loaded machine (or while it starts its first session)
may not list the newest session yet. The 250 ms mark wrote five, no later event came, and the
marker stayed one short for the life of the run. After a crash the reopen notice would then name
one terminal too few.

**Fix.** `main/index.ts`: every change also re-arms two trailing marks, 1.5 s and 5 s after the
burst goes quiet. The marker is still never polled, so an idle canvas still costs nothing, and
`alive` still writes only when the set changed.

## `verify:app-kits:electron appkit.e2e.8` and `.9`: one stall counted three times

Seen red on the 6.4.0 run 48391514670: `tc crash hang` stalled the shared kit process, and all
three kits went through `backoff` (counted crashes) instead of moving to their own sites. e2e.9
then failed because crash-test, with the stall counted against it, ran out of restarts (`stopped`).

**Cause.** The kits on the shared site answer pings from one process, so a stall silences them
together, but their last answers land a few ms apart. `judgeSharedStall` grouped only the kits
already past the limit; a tick that fell between those answers saw crash-test alone, which
crashed, and each Chart then crossed the line alone on the next tick and crashed too.

**Fix.** `renderer/kits/kit-host.ts`: once one kit on the shared site is past the limit, every
kit there that is a ping short of it is in the same stall. A healthy frame answers every ping, so
two missed pings cannot be one that is still working. `verify:app-kits appkit.move.3` pins the
rule; e2e.8 and e2e.9 are the real-app proof.

## `verify:review publish.1`: the main tree passed as a lane on a Mac

Red on every Mac `verify-full` since M858 (dev run 48516003521, this branch's 48517184377); green
on the Linux PR check. "Open pull request" from the main tree itself was not refused as the main
tree; it fell through to "nothing to push".

**Cause.** `lane-publish.ts` refused the main tree by comparing strings: the common root git
answers, against the lane path it was given. git resolves symlinks, so on a Mac a folder under
`/var` comes back as `/private/var` and the two never match. Any lane reached through a symlink
had the same hole.

**Fix.** The two are compared as real folders. The plan thread landed the same fix for
`lane-publish.ts` first as #232 (with `publish.link.1`), and this branch takes that version. Reproduced on Linux by pointing `TMPDIR` at a
symlink: publish.1 fails before the fix and passes after. `lane-merge.ts` had the same string
compare and takes the same fix (its own check realpaths its folders, so it never showed).


## `verify:slow-mac slow-mac.echo.1`: the line was typed into a shell that was not up yet

Red once on this branch's run 48518416460 (green on the five runs before it): the typed
`echo` came back as `bash: 276: command not found` and `bash: 0c2026: command not found`.
Those are xterm's answers to the shell's startup queries (device attributes, a mode report)
landing in the typed line. At 4x with twenty terminals the shell can take more than the ten
seconds the old wait allowed, and a quiet gap in its output does not mean it is reading.

**Fix (test only).** Once the terminal is quiet, the check sends an empty Enter, which asks the
shell for a fresh prompt and runs any stray reply on a line of its own. It types when that
prompt's OSC 133 B mark has arrived, xterm has drained what it was given (an idle callback),
and nothing has come for half a second, with Ctrl-U ahead of the line. A shell with no marks
falls back to the old quiet wait after twelve seconds. The echo is still timed from the moment
the line is typed, against the same 3000 ms budget.

## `verify:panels:agents graph.3`: a wake click sent to a point the terminal was not under

Red once on run 48524720461 (green on the runs before it): `sUp: false`. The gS terminal
never started because the click meant to wake it did not land on it. The block opens the
inspector just before (to read gT's result row), and `cardPoint` fell back to the panel's
centre even when none of its probe points had the panel on top.

**Fix (test only).** `wakeG` clicks only a point whose top element is inside the panel, and
waits for one to appear. If the panel stays covered for six seconds it closes the inspector,
clicks, and opens the inspector again for the result rows. When a wake had to wait, the detail
names what was on top (`wakeWhy`), so a further red shows its cause.
