# YA: the lead's answers

**Done**
- M1230: the answers, with no screen: `src/shared/answers/`, `src/main/answers.ts`, `scripts/verify-one-answers.cjs`.
- M1231: `lead:answer`, the channel for a question that needs judgment.
- M1232: the answer above the bar, kept in a room, and names tinted as they are typed: `src/renderer/one/answers/`.
- M1233: the lead speaks first, one line and once (`src/shared/answers/news.ts`), and M1136's two left-overs.

**Next** (paused by Alex on 2026-12-24; do nothing until they say resume)
- This branch, `claude/project-thread-w3aeq0`, holds M1234 with no pull request yet: a room with all its seats taken says so (`look.ts`, `lead.look.18`). It still needs its build log, both reviewers and `npm run check`.
- In the same pull request, once they are on `dev`: YD's `<Depth>` on the answer cards, and YG's `staff` in `openRoom` and `look`.
- Left from the reviews of #336: "Go on" may offer a deleted agent profile first (`whoGoesOn` cannot see profiles, and `Between.tsx`, which calls it too, is YM's), and an agent's request could be told twice if its line is put away before its id arrives.
- Start by merging `origin/dev` into this branch.

**Blocked**
- Nothing.

**By hand**
- One question asked of a real planner on a Mac with Claude Code signed in.

**For the others**
- YM: `takesWork` in `src/shared/lead` says who the runner gives work to. `pick` in `one/room/run.ts` still has a copy of it.
- YV: `sayToLead` is in `src/renderer/one/answers/say.ts`.
- YL: `namesIn` in `src/shared/answers/ask.ts` finds what the bar will tint.
- YD: the cards are `Card` in `src/shared/answers/types.ts`.
