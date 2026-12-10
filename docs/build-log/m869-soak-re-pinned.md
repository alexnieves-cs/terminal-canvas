# M869: soak limits re-pinned from measured runs, and a work profile

RL6 of the user-ready run.

**Re-pinned.** The soak's growth limits were a first pin from before any
full-length run existed. Three full-length runs of the `terminals` profile
are now on record: 6 Dec (weekly), 8 Dec and 10 Dec (dispatched). The
per-minute lines were read from their job logs (the proxy here does not reach
artifact storage, and the log holds the same samples). Each limit is about
three times the largest figure among them, with a floor where a series did
not move at all. The figures are in `docs/reliability.md` ("How the limits
were pinned") and beside each limit as `measured`. Most limits got tighter
(main memory 15 to 5 MB/h, heap 20 to 5 MB/h, DOM 1,500 to 300 nodes/h, open
files 5 to 2/h). The whole tree's limit got looser (40 to 75 MB/h) because it
is set from the one run that did not dip and return. Its absolute size is now
the ceiling's job (M868).

**A second profile.** `TC_SOAK_PROFILE=work` is what a person's canvas holds
while agents work. Most terminals run `scripts/soak-agent.cjs`, which replays
the real Claude Code TUI recording from `scripts/fixtures/agent-bench` at its
recorded pace (alternate screen, title, bell and all), then edits a rolling
`work.md` in its own git repo, commits, and prints the diff stat. On top of
those sit four review nodes over agents (their diffs change every turn but
stay one size) and three workflow panels, and the camera visits them all. No
model, key or network is used, so the soak measures the app and not a vendor.
A review or workflow that fails to appear breaks the run outright rather than
letting a smaller fixture pass.

**The workflow.** `soak.yml` gains a `profile` input. A second weekly
schedule (Wednesdays) runs `work`, and a pull request smokes both profiles.
Dispatched runs no longer share one concurrency group per branch, which had
made a second dispatch cancel the first. Soaks run **one at a time** anyway:
four at once on 10 Dec held four Mac runners and queued every other thread's
checks for over an hour, so three were cancelled.

**Still owed.** The work profile has only a smoke so far. Its first full run is
the Wednesday schedule, or a dispatch when the runner is free. Its growth
judged against the `terminals` limits is the test of whether it needs
its own.
