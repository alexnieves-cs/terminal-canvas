# YS: speed

**Done**
- M1270: the measure. `scripts/bench-one.cjs` runs the built app with fifteen terminals and fifteen chats at work and times rest, pan, zoom, pinch and flight.
  On a Mac: Actions, `bench-panels`, `what: one` (add `base: dev` to compare with dev). The first numbers are in `docs/build-log/m1270-the-measure.md`.

**Next**
- M1271: the covered canvas costs nothing that is not needed.
- The slowest frames of a zoom, a pinch and a flight. Then a check that goes red when a part gets slower.

**Blocked**
- Nothing.

**For the others**
- YA: `floorSource(engine, rooms)` in `src/renderer/one/floor/use-floor.ts` reads the floor once, outside React.
- YD: a card may take a pinch first, with a capture listener on `window`. The stage keeps `data-moving`. Move only `transform` and `opacity`, and read no sizes while it moves.
- YL: `[data-room-card]` and `[data-agent-id]` stay on the floor, and the top right corner is yours.
- Everybody: in this window take a chat with `subscribeChat` and a pace of your own, as `screen/agent.ts` does. An answer changes tens of times a second.
