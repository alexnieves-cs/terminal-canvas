# YA: the lead's answers

**Done**
- M1230: the answers, with no screen: `src/shared/answers/`, `src/main/answers.ts`, `scripts/verify-one-answers.cjs`.
- M1231: `lead:answer`, the channel for a question that needs judgment.
- M1232: the answer above the bar, kept in a room, and names tinted as they are typed: `src/renderer/one/answers/`.
- M1233: the lead speaks first, one line and once (`src/shared/answers/news.ts`), and M1136's two left-overs.
- M1234: a room with no seat left says so, and the small things the reviews of #336 found.
- M1235: the lead chooses what each agent runs on as it joins (`src/shared/lead/staffed.ts`).
- M1237: a goal never starts in an agent's own copy of the repository (`src/renderer/one/lead/folder.ts`).
- M1236: the answer cards at three depths (YD's `<Depth>`).
- M1238: a room's plan at three depths, the same way.

**Next**
- Nothing of this lane's own. What the other lanes ask for.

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
