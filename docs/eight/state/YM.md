# YM: room memory, and the room itself

**Done**
- M1240: an agent reads, runs its task's checks and edits its own copy without asking, under every rule; what you refuse is told to the next agent. `docs/build-log/m1240-own-copy.md`.

- M1241: a change you send back can become a rule, every later order carries it, and a broken one sends the work back. `docs/build-log/m1241-room-rules.md`.
- M1242: what a room has learned is a sheet you read in one look and change in place. `docs/build-log/m1242-memory-sheet.md`.
- M1243: an agent that waits for its turn gets it, the limits in Settings are shown to hold for a room, a clashed file renamed with git's marks in it is still a clash, and a room holds what you opened yourself (`yours`). `docs/build-log/m1243-room-holds.md`.
- M1244: the keyboard after Stop, four screens in a small window, limits by the names Settings shows. `docs/build-log/m1244-room-corners.md`.

**Paused on 2026-12-24, at Alex's word. Start again only when Alex says so. Where to pick up:**
- M1240 and M1241 are on dev. M1242, M1243 and M1244 are finished on `claude/project-thread-s239aq` and not merged; no pull request is open.
- Review. Read cold at d57e667: would keep it, nothing stops the merge. Its two untrue sentences and most of its small points are fixed in 56ddf79, which nobody has reviewed. The breaker was stopped half way through d57e667 and gave no verdict on it (at 2425b7f: nothing has to stop the merge, and its three points are fixed).
- So: have the last commit broken and read, open the pull request into dev (`Lane: YM`), merge when `verify` and `line` are green, then tell YO that `yours` and `YoursTiles` are there, and the lead.
- Checks: every suite of the room, `rooms`, `agent-session` and the two window suites passed at d57e667; after 56ddf79 only `one-room-limits` (9), the web types and the build were run. `npm run check` at d57e667 fails here only in `verify:toolbox`, `verify:meta panels-split.2` and `verify:rd-l-f` `kill.1`; the last fails on plain dev in the same container too.
- `scripts/one-room-live-screen.cjs` (M1245, no log yet) is half proven: the app opened, the room was entered by a press and a real agent built the first task. It was stopped before the send back, the sheet and the accept.

**Next**
- The room in the built app with real agents, to the end, with that script.
- An agent's screen without its raw verdict, and a file with only `=======` left in it.
- Left from review: a clashed file renamed over one git already tracks reads as clean; an agent's own queue goes ahead of others who waited longer; a usage window that starts anew is heard of from the next agent that works.

**For other lanes**
- A room nobody has looked over says "Nobody has looked this room over yet". YO draws the step that does it.
- YG: the runner asks `ready(teammateId, item, state)` (type `Ready` in `src/renderer/one/room/run.ts`). Give it in `hands.ts`.
- The light and sound lane finds an agent by `data-agent-id` and a piece of work by `data-proof-of` in the room's screen. Both stay.
- Anything that wants a place in the room's screen: ask, and a slot is cut that your own folder fills.
- YO: `room.yours`, the moves `bring` and `take-out`, and `YoursTiles` in `src/renderer/one/yours/` to draw them.
