# ZB: the lead

**Done**
- M1130: the judgment, with no screen: `src/shared/lead/`, `src/main/lead-planner.ts`, `verify:one-lead`.
- M1131: `lead:plan`, the desk and the keeper: `verify:one-lead-desk`.
- M1132: the prompt bar, the lead's sheet and `LeadPlan`: `scripts/verify-one-lead-bar.cjs`. See them with `npm run dev:web`, then `/one-lead/?scene=draft`.
- M1133: one real goal with real agents, the button that sends a stuck piece on, the lead's tokens in the usage ledger: `scripts/one-lead-live.cjs`.

**Next**
- Swap `say.ts`'s `tellAgent` for ZV's when it is on dev.
- A name tinted while it is typed: needs a change in ZM's `PromptBar.tsx`.

**Blocked**
- Nothing.

**For the others**
- ZH: `LeadPlan` scrolls inside the box you give it. Until Start the room's `plan` is empty: there is nothing to run.
- ZH: when a step has nobody who may take it, wait. The lead looks within half a second and brings somebody, or says what it needs.
- ZF: the bar stands over the bottom 90 px of the window, at every level.
- ZH: `whoGoesOn` and `goOn` in `src/shared/lead/go-on.ts` say who gets a stuck or blocked piece when you press on. Use them where you show the same choice.
