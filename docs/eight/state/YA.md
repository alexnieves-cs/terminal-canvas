# YA: the lead's answers

**Done**
- M1230: the answers, with no screen: `src/shared/answers/`, `src/main/answers.ts`, `scripts/verify-one-answers.cjs`.
- M1231: `lead:answer`, the channel for a question that needs judgment.
- M1232: the answer above the bar, kept in a room, and names tinted as they are typed: `src/renderer/one/answers/`.
- M1233: the lead speaks first, one line and once (`src/shared/answers/news.ts`), and M1136's two left-overs.
- M1234: a room with no seat left says so, and the small things the reviews of #336 found.

**Next**, each once its part is on `dev`
- YG's `staff` (#344, `src/shared/agent-choice.ts`) in `openRoom` and `look`, so the lead chooses what each agent runs on.
- YD's `<Depth>` (#343) on the answer cards.

**Blocked**
- Nothing.

**By hand**
- One question asked of a real planner on a Mac with Claude Code signed in.

**For the others**
- YM: `Between.tsx` calls `whoGoesOn` without saying who can take work, so its card can still name an agent whose profile was deleted.
- YM: `takesWork` in `src/shared/lead` says who the runner gives work to. `pick` in `one/room/run.ts` still has a copy of it.
- YV: `sayToLead` is in `src/renderer/one/answers/say.ts`.
- YL: `namesIn` in `src/shared/answers/ask.ts` finds what the bar will tint.
- YD: the cards are `Card` in `src/shared/answers/types.ts`.
