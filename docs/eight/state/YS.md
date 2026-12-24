# YS: speed

**Done**
- M1270: the measure. `scripts/bench-one.cjs` runs the built app with fifteen terminals and fifteen chats at work and times rest, pan, zoom, pinch and flight.
  On a Mac: Actions, `bench-panels`, `what: one` (add `base: dev` to compare with dev). The numbers are in `docs/build-log/m1271-the-covered-canvas.md`.
- M1271: the covered canvas draws nothing, and thirty agents no longer stop the app. At rest it is at the goal but for its longest frames; movement is not.

**Paused by Alex, 2026-12-24 04:06Z. Start again only when Alex says so. Where to pick up:**
1. The first pull request (M1270, M1271) is ready but not opened. The source was attacked and read cold at a2ded3c, nothing left to fix; since then only documents and a merge of `dev`.
   `npm run check` on the merge: 134 of 136, and the two red ones (`verify:toolbox`, `verify:rd-l-f`) are red in the container on `dev` too. Still to do: the window suites on the merge, then open, then merge.
2. M1272 (floor words, agent names) and M1273 (camera numbers) are two patches in the project files, `2026-12-24-ys-speed-lane/`, made on a2ded3c. `git am` them on this branch after the first pull request. M1272 passes `verify:one-floor` and types; M1273 passes `verify:one-floor` and builds, and has not been measured on a Mac. Nobody has reviewed either.
3. `bench-one.cjs` zoom phase: hold the command key (`metaKey`), because on the runner's 677 px window a bare wheel scrolls the floor. Also: a timeout inside `__bench.start` loses the earlier runs, and a FAILED phase of the `before` tree should not turn the job red.
4. Then the slow frames of movement: why the covered `Canvas` renders fifteen times a second; `Choice` (YL's file) measures at every render because callers pass a new `options`; the graphics process, 20 to 95 ms of a slow frame.
5. Tell the lead: `zoom.in.3` failed because the check looked at painted frames too late (fixed here), and their two floor asks are M1272. Tell YA that `floorSource` is in. Tell YL the new look's numbers (m1271's log).

**Next**
- M1272: the floor counts the rooms to look over, and names an agent one way.
- The covered canvas still renders fifteen times a second.
- The slowest frames of a zoom, a pinch and a flight. Then a check that goes red when a part gets slower.

**Blocked**
- Nothing.

**For the others**
- YA: `floorSource(engine, rooms)` in `src/renderer/one/floor/use-floor.ts` reads the floor once, outside React.
- YD: a card may take a pinch first, with a capture listener on `window`. The stage keeps `data-moving`. Move only `transform` and `opacity`, and read no sizes while it moves.
- YL: `[data-room-card]` and `[data-agent-id]` stay on the floor, and the top right corner is yours.
- Everybody: in this window take a chat with `subscribeChat` and a pace of your own, as `screen/agent.ts` does. An answer changes tens of times a second.
