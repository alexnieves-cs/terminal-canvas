# YS: speed

**Done**
- M1270, M1271 (merged, #353): the measure, `scripts/bench-one.cjs`, and the covered canvas that draws nothing.
  On a Mac: Actions, `bench-panels`, `what: one` (`base: origin/dev` compares with dev, `flags: --without shadows,ground` takes parts of the picture away).
- M1272: the floor counts the rooms to look over, and names an agent one way.
- M1273: a frame of the camera restyles only what reads it.
- M1274: the 7.x app underneath hears of its agents once a second, and waits while the camera moves. 13 renders a second became 2.
- M1275, M1277: a measure of opening the app to ten rooms, and the app opens straight to its floor: 1.85 s after the window on the Mac, now 0.91 s.
- M1276: `verify:one-speed-cost` goes red when a part of the new window gets dearer, and names its lane.
- M1278: the floor and the lead's line count one list of what waits for you.
- M1279: the levels beside you stay drawn. On the Mac runner a pinch went from 100 to 43 ms for 95 of 100 frames, a flight from 83 to 50.
- M1490: a room pressed while the floor still coasts is opened, and a flicked list that coasts on after Escape no longer zooms the floor.
- M1491: a measure of a room's first drawing. Nothing was gained by taking layouts out of it, so it stays as it is.

**What is measured, and on what**
- All of it on GitHub's Mac runner, a virtual M1 with a virtual graphics card, 15 terminals and 15 chats, scripted input.
  Numbers compare only inside one run: the same code gives 18 to 50 ms for 95 of 100 frames on different days.
- At rest: the floor and a terminal under 20 ms, a full room 33. An empty window there is 33 too, so the runner cannot show better.
- Moving: a pinch 43 ms, a flight 50, a slide 50 in run 53116326625. The goal (20, none over 50) is missed. In the quieter run
  53122344300 a flight took 19 on dev, with 4 of 591 frames over 50.
- A room's first drawing: React and its layout take 18.5 ms of the press. It is 43 ms to the start of the frame after the one that shows it.

**What only a real Mac can say**
- Whether a movement meets the goal. What is left is mostly pixels made by the graphics process, and the runner's is not a real one.
- Whether a full room at rest does, for the same reason.
- How a trackpad coasts: the scroll in the checks is a script's. Flick a long floor, press a room at once; flick a list, press Escape.
- Whether scrolling a list with a hand that wobbles sideways throws you out of the room. Made-up events do, on dev too (log of M1490).

**Next**
- Nothing in this lane until somebody has tried it on a real Mac.

**Blocked**
- Nothing.

**For the others**
- Your part went red in `verify:one-speed-cost`? It says what you change most. `TC_COST=1` prints everything.
- YM, YA, YB, YR, YL: an agent's name comes from `agentName(engine, agentId, panelId)` in `src/renderer/one/floor/agent-name.ts`.
- YA: `floorSource(engine, rooms)` in `src/renderer/one/floor/use-floor.ts` reads the floor once, outside React.
- YD: a card may take a pinch first, with a capture listener on `window`. The stage keeps `data-moving`. Move only `transform` and `opacity`, and read no sizes while it moves.
- YL: `[data-room-card]` and `[data-agent-id]` stay on the floor, and the top right corner is yours.
- Everybody: in this window take a chat with `subscribeChat` and a pace of your own, as `screen/agent.ts` does. An answer changes tens of times a second.
