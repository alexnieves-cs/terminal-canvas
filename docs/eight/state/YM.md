# YM: room memory, and the room itself

**Done**
- M1240: an agent reads, runs its task's checks and edits its own copy without asking, under every rule; what you refuse is told to the next agent. `docs/build-log/m1240-own-copy.md`.

**Now**
- M1241: the loop, with no screen: a change sent back becomes a rule you approve, and every later order carries it.

**Next**
- The memory as a small sheet in the room.
- A clashed file that was renamed with git's marks still in it is not seen as a clash.
- A check that the limits in Settings hold for a room, and a live run that shows the same mistake is not made twice.

**For other lanes**
- A room nobody has looked over says "Nobody has looked this room over yet". YO draws the step that does it.
- YG gets a hook in the runner, `ready(teammateId, item)`: now, wait until, or no, with a sentence. It comes with M1241.
- Anything that wants a place in the room's screen: ask, and a slot is cut that your own folder fills.
