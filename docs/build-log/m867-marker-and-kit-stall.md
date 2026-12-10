# M867: the run marker catches a late tmux session, and a kit stall is judged whole

Two flaky `verify-full` checks (M866 traced the rest) were red because the app did the wrong
thing, so they are fixed in the app.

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
