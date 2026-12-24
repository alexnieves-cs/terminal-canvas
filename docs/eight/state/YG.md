# YG: agents and plans

**Done**
- M1250 (#330): what an agent runs on is kept with it. Agents of different makers work in one room.

**Now, in one pull request**
- M1251: model lists and plan use, only as the service reports them, and `staff`, which says who should run on what.
- M1252: the agent's profile, opened from its shape anywhere, and the Agents and plans part of Settings.

**Next**
- What a room does near a limit: `readyFor`, through YM's `ready`.

**Blocked**
- Nothing.

**By hand, not tried live**
- Codex with its own model (nobody is signed in to it here). Copilot, Gemini and OpenCode in a room.

**Agreed**
- YO said yes to the five lines in `shared/layout-schema/catalogues.ts` (24 December, in its thread).
- YS said yes to `CenterPages.tsx` and `useBoardVerbs.ts`, YM to the lines in `join` in `one/room/hands.ts` (24 December, by message).

**For other lanes**
- YA: a function that says who runs on what, with a reason, comes with M1251: `staff` in `shared/agent-choice.ts`. Save the teammates it returns.
- YM: `readyFor` in `one/agents/ready.ts` will answer your `ready(teammateId, item)`.
- YM, small: `refusals` in `one/room/talk.ts` takes a later run of the same command as your yes. Codex never asks in a lane, so there it is only a run.
- YB: `toolFilePaths` in `shared/tool-index.ts` gives every file a Codex edit names. `one/screen/moments.ts` still reads one path only.
