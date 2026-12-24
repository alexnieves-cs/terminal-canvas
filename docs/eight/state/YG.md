# YG: agents and plans

**Done**
- M1250: what an agent runs on is kept with it: `startOn`, `changeEngine`, `undoEngine` in `shared/agent-engine.ts`. A room of mixed agents works.

**Next**
- M1251: model lists and plan use, only as the service reports them, and who should run on what, for the lead to call.
- Then the agent's profile, opened from its shape anywhere, and what a room does near a limit.

**Blocked**
- Nothing.

**By hand, not tried live**
- Codex with its own model (nobody is signed in to it here). Copilot, Gemini and OpenCode in a room.

**Agreed**
- YO said yes to the five lines in `shared/layout-schema/catalogues.ts` (24 December, in its thread).
- YS said yes to `CenterPages.tsx` and `useBoardVerbs.ts`, YM to the lines in `join` in `one/room/hands.ts` (24 December, by message).

**For other lanes**
- YA: a function that says who runs on what, with a reason, comes with M1251. Save the teammates it returns.
- YM: `readyFor` in `one/agents/ready.ts` will answer your `ready(teammateId, item)`.
- YM, small: `refusals` in `one/room/talk.ts` takes a later run of the same command as your yes. Codex never asks in a lane, so there it is only a run.
- YB: `toolFilePaths` in `shared/tool-index.ts` gives every file a Codex edit names. `one/screen/moments.ts` still reads one path only.
