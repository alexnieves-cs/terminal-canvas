# ZB: the lead

**Done**
- M1130: the judgment, with no screen: `src/shared/lead/`, `src/main/lead-planner.ts`, `verify:one-lead`.
- M1131: `lead:plan`, the desk and the keeper: `verify:one-lead-desk`.
- M1132: the prompt bar, the lead's sheet and `LeadPlan`: `scripts/verify-one-lead-bar.cjs`. See them with `npm run dev:web`, then `/one-lead/?scene=draft`.

**Next**
- Swap `say.ts`'s `tellAgent` for ZV's when it is on dev.
- What the lead costs in the app's usage ledger, like any agent's.
- One real goal end to end, when ZH's runner is on dev. A name tinted while it is typed.

**Blocked**
- Nothing.

**For the others**
- ZH: `LeadPlan` scrolls inside the box you give it. Until Start the room's `plan` is empty: there is nothing to run.
- ZH: when a step has nobody who may take it, wait. The lead looks within half a second and brings somebody, or says what it needs.
- ZF: the bar stands over the bottom 90 px of the window, at every level.
