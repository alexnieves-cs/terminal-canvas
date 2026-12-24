# M1270: thirty busy agents in the One zoom window are timed on a Mac, movement by movement

`scripts/bench-one.cjs` runs the built app with fifteen terminals that print and fifteen chats, each its own process
that writes three words every 50 ms, uses a tool, and starts again. It times rest on every level, a slide, a wheel, a
pinch and a flight, and says what the slow frames were spent on. On a Mac: Actions, `bench-panels`, `what: one`.

**What `dev` did before anything was changed** (hosted Mac, 2026-12-24): nothing that can be timed.

| Load | What happened |
|---|---|
| a chat writes every 50 ms | the app stopped answering while the agents were being told to work, for the 90 s it was given |
| every 200 ms | it got through floor, room and screen once, and stopped answering on a terminal's screen |

So the first numbers are of the app after M1271, and are in its log.

**Things that made the measure lie, all found by its reviewer or by a run**
- The rest between two movements was pooled with them: a zoom is 12 frames and then 40 of standing still, so its 95th was
  a standing frame. Only frames under `data-moving` count now.
- A pinch that never left the floor would have been the fastest of all. Each movement says if it did not arrive.
- An app that stops answering ended the job without a word. It is a result now: it is printed, and the other tree still runs.
- Agents told to work before the new window was open met the uncovered canvas, which draws every word of all of them.
- Two hosted Macs are not one machine, and an empty page there has frames of 33 ms in some jobs. Compare inside one job.
