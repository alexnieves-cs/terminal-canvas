# YG: agents and plans

**Done**
- M1250: what an agent runs on is kept with it: `startOn`, `changeEngine`, `undoEngine` in `shared/agent-engine.ts`. A room of mixed agents works.

**Next**
- M1251: model lists and plan use, only as the service reports them, and who should run on what, for the lead to call.
- Then the agent's profile, opened from its shape anywhere, and what a room does near a limit.
- In M1251: name the folder when a Codex conversation is resumed (`exec -C <folder> resume`). It keeps the folder it began in, so one that began in the home folder, because its lane was gone, could write there after a relaunch once the lane is back.

**Blocked**
- Nothing.

**By hand, not tried live**
- Codex with its own model (nobody is signed in to it here). Copilot, Gemini and OpenCode in a room.

**Agreed**
- YO said yes to the five lines in `shared/layout-schema/catalogues.ts` (24 December, in its thread).

**For other lanes**
- YA: a function that says who runs on what, with a reason, comes with M1251. Save the teammates it returns.
- YM: `readyFor` in `one/agents/ready.ts` will answer your `ready(teammateId, item)`.
- YM: `couldHaveWritten` in `one/room/talk.ts` should count an `unknown` block: it can be an edit by a helper Codex started. Told on 24 December.
- YB: `toolFilePaths` in `shared/tool-index.ts` gives every file a Codex edit names. `one/screen/moments.ts` still reads one path only.
