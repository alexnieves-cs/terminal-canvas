# YG: agents and plans

**Done**
- M1250 (#330): what an agent runs on is kept with it. Agents of different makers work in one room.

**Paused on 24 December, at Alex's word. Nothing goes on until Alex says so.**

**Ready to merge: #344**
- M1251: model lists and plan use, only as the service reports them, and `staff`, which says who should run on what.
- M1252: the agent's profile, opened from its shape anywhere, and the Agents and plans part of Settings.
- Broken and read at 7b503fba, `verify` and `line` green. It merged cleanly with `dev` at 0b0d989b (253 channels, checked). If `dev` has moved since: merge it in, count the channels again, run the lane's suites, then merge the pull request.

**Then**
- Tell YA that `staff` is there, and YM that `rankFor` is.
- M1253, what a room does near a limit: built, not wired. The patch is in the project's files, `2026-12-24-yg-agents-lane/m1253-near-a-limit.patch`, on top of 7b503fba. Left to do: give `readyIn(live)` (`one/agents/keep-ready.ts`) as `ready` in `one/room/hands.ts` (YM's hook, on `dev` with #340; YM said that line is ours to add), take the `Ready` type from `one/room/run.ts`, write the log, both reviews, a pull request of its own. YM: an agent that has a side of the work and says wait is waited for; "no" takes it out, and with nobody left the work stops with our sentence.
- Which sides each program may take, and a start sheet that knows the agent's engine.

**Blocked**
- Nothing.

**By hand, not tried live**
- Codex with its own model (nobody is signed in to it here). Copilot, Gemini and OpenCode in a room.

**Agreed**
- YO said yes to the five lines in `shared/layout-schema/catalogues.ts` (24 December, in its thread).
- YS said yes to `CenterPages.tsx` and `useBoardVerbs.ts`, YM to the lines in `join` in `one/room/hands.ts` (24 December, by message).

**For other lanes**
- YA: a function that says who runs on what, with a reason, comes with M1251: `staff` in `shared/agent-choice.ts`. Save the teammates it returns.
- YM, small: `refusals` in `one/room/talk.ts` takes a later run of the same command as your yes. Codex never asks in a lane, so there it is only a run.
- YB: `toolFilePaths` in `shared/tool-index.ts` gives every file a Codex edit names. `one/screen/moments.ts` still reads one path only.
