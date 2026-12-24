# YO state

Lane YO, moving old work over. Only this lane writes here.

**Done**
- M1300: the plan of a move, with no screen. `docs/build-log/m1300-the-plan-of-a-move.md`.
- M1301: the move itself, in main: a kept copy, undo, nothing starts, 7.0.0 still reads it.
  `docs/build-log/m1301-the-move-itself.md`.

- M1302: the screen, and the look over of any room nobody has read. `docs/build-log/m1302-bringing-your-work-along.md`.

**Next**
- M1303: things you opened yourself, in a room beside its agents (`src/renderer/one/yours/`). It needs `yours` on a room (lane YM).

**Paused by Alex, 2026-12-24 04:06Z. Do nothing here until Alex says to resume. Then pick up M1303 here:**
- Saved on `claude/project-thread-fj5jkb`, no pull request: a first draft of `src/renderer/one/yours/` (`which`, `acts`,
  `use-own`, `index`, `YourScreen`). Never built, type checked, run or looked at. It does not compile on `dev` alone: it needs
  `Room.yours`, `ROOM_YOURS_MAX` and the moves `bring` and `take-out`, on lane YM's `claude/project-thread-s239aq`
  (d57e6675, not on `dev` at the pause; it renders `<YoursTiles>` in `Team.tsx`). `yours.css` is imported and not written.
- 1. Bring `dev` in. When YM's part is there, type check and write `yours.css`.
- 2. `one/screen/FullScreen.tsx`: a small component above it returns `<YourScreen>` when the room lists the panel in `yours`.
  Lane YB said yes to that line, and to one in `one/screen/index.tsx`. Send YB the pull request's number.
- 3. The move: in `shared/moving/plan.ts` a plain terminal goes with its group or folder into a room that exists anyway
  (24 at most), `make.ts` adds a `bring`, `sheet.tsx` and `words.ts` show it, and the counting check follows.
- 4. Left from M1302: a task sent to a cloud agent keeps its card at "to do", so it is listed as fresh. `startedOf` should call
  it begun when `laneForItem` (`renderer/work/cloud-lanes-store.ts`) knows it, at the press too. Log that a card put back to
  "to do" is taken at its word.
- 5. Notes, files, browser and pictures only if the same frame carries them. Then checks (`scripts/verify-one-yours*.cjs`),
  pictures, the build log, `npm run check`, a breaker and a cold reader, and the pull request.

**Blocked**
- Nothing.

**For the lead**
- The floor says of an unread room that it came from somewhere else. A moved one did not. "Nobody has looked this
  room over yet" is true of both (`one/floor/index.tsx`, `one/floor/facts.ts`).
- What has no home in a room is listed in the build log, with how many layouts hold one.
- Kinds with no home in a room, of the 17 layouts kept: terminal 11; note, review, browser, workflow, picture 7;
  file, github, toolbox, memory, watcher, skill, shape 6; kit, agents 1.
