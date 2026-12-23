# ZB: the lead

**Done**
- M1130: the judgment, with no screen: `src/shared/lead/`, `src/main/lead-planner.ts`, `verify:one-lead`.
- M1131: `lead:plan`, the desk and the keeper: `verify:one-lead-desk`.
- M1132: the prompt bar, the lead's sheet and `LeadPlan`: `scripts/verify-one-lead-bar.cjs`. See them with `npm run dev:web`, then `/one-lead/?scene=draft`.
- M1133: one real goal with real agents, the button that sends a stuck piece on, the lead's tokens in the usage ledger: `scripts/one-lead-live.cjs`.
- M1134: work the lead planned can be accepted by the room's rule. A real goal went from one sentence to merged with nobody pressing anything.
- M1135: `verify:ipc` counts `lead:plan`, and `verify:meta` checks that count on every pull request.

**Next**
- When ZH's room is on dev: go on through its `giveTo` (it waits until the last agent has stopped), `unblock` for finished work that is blocked, and say "Stopped" in the rows of a stopped room.
- Wave 2: a name tinted while it is typed, which needs a change in ZM's `PromptBar.tsx`.

**Blocked**
- Nothing.

**For the others**
- ZH: `LeadPlan` scrolls inside the box you give it. Until Start the room's `plan` is empty: there is nothing to run.
- ZH: when a step has nobody who may take it, wait. The lead looks within half a second and brings somebody, or says what it needs.
- ZF: the bar stands over the bottom 90 px of the window, at every level.
- ZH: `whoGoesOn` and `goOn` in `src/shared/lead/go-on.ts` say who gets a stuck or blocked piece when you press on. Use them where you show the same choice.
