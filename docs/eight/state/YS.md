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

**Next**
- Movement still misses the goal (20 ms for 95 of 100, none over 50). What is left is a room's first render, and tiles the graphics process makes. At rest the floor and a terminal meet it on a quiet Mac, a screen in most runs, a full room not (33 ms, as an empty window there).
- A flicked list that coasts on after a flight has landed still zooms. Plain wheel events could wait for a short gap after a landing.

**Blocked**
- Nothing.

**For the others**
- Your part went red in `verify:one-speed-cost`? It says what you change most. `TC_COST=1` prints everything.
- YM, YA, YB, YR, YL: an agent's name comes from `agentName(engine, agentId, panelId)` in `src/renderer/one/floor/agent-name.ts`.
- YA: `floorSource(engine, rooms)` in `src/renderer/one/floor/use-floor.ts` reads the floor once, outside React.
- YD: a card may take a pinch first, with a capture listener on `window`. The stage keeps `data-moving`. Move only `transform` and `opacity`, and read no sizes while it moves.
- YL: `[data-room-card]` and `[data-agent-id]` stay on the floor, and the top right corner is yours.
- Everybody: in this window take a chat with `subscribeChat` and a pace of your own, as `screen/agent.ts` does. An answer changes tens of times a second.
