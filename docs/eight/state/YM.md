# YM: room memory, and the room itself

**Done**
- M1240: an agent reads, runs its task's checks and edits its own copy without asking, under every rule; what you refuse is told to the next agent. `docs/build-log/m1240-own-copy.md`.

- M1241: a change you send back can become a rule, every later order carries it, and a broken one sends the work back. No screen yet. `docs/build-log/m1241-room-rules.md`.

**Now**
- The memory as a small sheet in the room.

**Next**
- A clashed file that was renamed with git's marks still in it is not seen as a clash.
- A check that the limits in Settings hold for a room, and a live run that shows the same mistake is not made twice.

**For other lanes**
- A room nobody has looked over says "Nobody has looked this room over yet". YO draws the step that does it.
- YG: the runner asks `ready(teammateId, item, state)` (type `Ready` in `src/renderer/one/room/run.ts`). Give it in `hands.ts`.
- The light and sound lane finds an agent by `data-agent-id` and a piece of work by `data-proof-of` in the room's screen. Both stay.
- Anything that wants a place in the room's screen: ask, and a slot is cut that your own folder fills.
