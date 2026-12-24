# YF state

Lane YF, the first ten minutes. Only this lane writes here.

**Done**
- M1290: the practice project (`skyline`) and its two doors.
- M1291: the first card on an empty floor.
- M1292: the practice room, in a window of its own, when there is no agent yet.
- M1293: one line at each first meeting, and the accepted change drawn with your own name.
- M1294: five timed runs with a real agent. The middle one is 158 seconds.
- M1295: the practice room answers a question to the lead, and a check finds the next door it lacks.

**Paused** by Alex, 2026-12-24 04:06 UTC. Nothing starts or merges until Alex says to resume. Pick up here:
1. Pull request 348 (M1295) is open, on `claude/project-thread-ix75cq`. The code is finished at `9671c0c`.
2. Its two reviewers looked at `ab43793` and their findings are fixed. They were stopped before they had looked at `9671c0c`: have
   both look again, put their names in the description (`Broke it` and `Read it` still say PENDING), bring `dev` in, and merge when
   `verify` and `line` are green.
3. Then tell the lead that the lane is finished.

**Next**
- A real Mac: the practice window, and the first change with a person at the keys.

**Blocked**
- Nothing.

**By hand**
- The first room's lines stand in `.lead-plan`, `.lead-plan__acts`, `.room__talk` and `.proof .z8-sheet__acts`. Whoever renames one
  tells YF; `verify-one-first-hints` goes red.
- Agreed with YO: with no rooms, the first card shows only when the canvas has no panels and no tasks, and there
  was never a room or a "Not now" on this computer (`useNewHere` in `one/first/new-here.ts`). Everything else is YO's.
