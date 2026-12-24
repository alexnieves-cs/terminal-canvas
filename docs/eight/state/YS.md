# YS: speed

**Done**
- M1270: the measure. `scripts/bench-one.cjs` runs the built app with fifteen terminals and fifteen chats at work and times rest, pan, zoom, pinch and flight.
  On a Mac: Actions, `bench-panels`, `what: one` (add `base: dev` to compare with dev). The numbers are in `docs/build-log/m1271-the-covered-canvas.md`.
- M1271: the covered canvas draws nothing, and thirty agents no longer stop the app. At rest it is at the goal but for its longest frames; movement is not.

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
