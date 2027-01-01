# YM: room memory, and the room itself

**Done**
- M1240: an agent reads, runs its task's checks and edits its own copy without asking, under every rule; what you refuse is told to the next agent. `docs/build-log/m1240-own-copy.md`.

- M1241: a change you send back can become a rule, every later order carries it, and a broken one sends the work back. `docs/build-log/m1241-room-rules.md`.
- M1242: what a room has learned is a sheet you read in one look and change in place. `docs/build-log/m1242-memory-sheet.md`.
- M1243: an agent that waits for its turn gets it, the limits in Settings are shown to hold for a room, a clashed file renamed with git's marks in it is still a clash, and a room holds what you opened yourself (`yours`). `docs/build-log/m1243-room-holds.md`.
- M1244: the keyboard after Stop, four screens in a small window, limits by the names Settings shows. `docs/build-log/m1244-room-corners.md`.

**Now**
- M1242, M1243 and M1244 in one pull request.
- M1245: the room in the built app with real agents, with `scripts/one-room-live-screen.cjs`.

**Next**
- An agent's screen without its raw verdict, and a file with only `=======` left in it.
- Left from review: a clashed file renamed over one git already tracks reads as clean; an agent's own queue goes ahead of others who waited longer; a usage window that starts anew is heard of from the next agent that works.

**For other lanes**
- A room nobody has looked over says "Nobody has looked this room over yet". YO draws the step that does it.
- YG: the runner asks `ready(teammateId, item, state)` (type `Ready` in `src/renderer/one/room/run.ts`). Give it in `hands.ts`.
- The light and sound lane finds an agent by `data-agent-id` and a piece of work by `data-proof-of` in the room's screen. Both stay.
- Anything that wants a place in the room's screen: ask, and a slot is cut that your own folder fills.
- YO: `room.yours`, the moves `bring` and `take-out`, and `YoursTiles` in `src/renderer/one/yours/` to draw them.
