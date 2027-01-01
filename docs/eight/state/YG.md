# YG: agents and plans

**Done**
- M1250 (#330): what an agent runs on is kept with it. Agents of different makers work in one room.

- M1251 and M1252 (#344): model lists and plan use, only as the service reports them, and `staff`, which says who should run on what. The agent's profile, opened from its shape anywhere, and the Agents and plans part of Settings.
- M1254 (#357): the sheet that starts a task shows the program its agent really runs on, and which sides a program may take is worked out.
- M1253 (#360): what a room does near a plan limit. One at a time near the end, another model where that is allowed, or wait and go on by itself. A live run with Claude Code signed in went from given to read in 80 seconds.

**Now**
- Nothing. The lane has done its brief.

**Next**
- Nothing planned.

**Blocked**
- Nothing.

**By hand, not tried live**
- A signed-in plan that really runs out. The live run's plan never came near its end; only scripted agents have been through the waiting.
- Codex with its own model (nobody is signed in to it here). Copilot, Gemini and OpenCode in a room.

**Agreed**
- YO said yes to the five lines in `shared/layout-schema/catalogues.ts` (24 December, in its thread).
- YS said yes to `CenterPages.tsx` and `useBoardVerbs.ts`, YM to the lines in `join` in `one/room/hands.ts` (24 December, by message).

**For other lanes**
- YA: a function that says who runs on what, with a reason, is there since M1251: `staff` in `shared/agent-choice.ts`. Save the teammates it returns.
- YM, small: `refusals` in `one/room/talk.ts` takes a later run of the same command as your yes. Codex never asks in a lane, so there it is only a run.
- YB: `toolFilePaths` in `shared/tool-index.ts` gives every file a Codex edit names. `one/screen/moments.ts` still reads one path only.
