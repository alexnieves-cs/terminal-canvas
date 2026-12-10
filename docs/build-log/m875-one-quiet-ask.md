# M875: one quiet ask for feedback (FB6)

Lane FB of the user-ready run (`docs/user-ready/PLAN.md`), on the ONB chain after IN3. **Held until
after the 15 Dec launch**: it adds something the app shows.

**Before.** Feedback had one door, Help, Prepare feedback (and its palette row), which a new person
has no reason to look for. Nothing asked at the moment they had just finished something.

**Now.** The first time the person marks a task reviewed in this app, a small card in the
bottom-left corner says "You reviewed a task here. Is anything in the way so far?" with
**Prepare feedback** and **No thanks**. Prepare feedback runs the palette's own `prepareFeedback`,
so it opens the same scrubbed draft as Help, Prepare feedback; the person reads it and sends it.
The card is a region: no dialog, no scrim, no focus taken. It waits while setup or the merged view
owns the screen.

**When, exactly.** A review mark recorded AFTER the app opened, read from the mark's own `at`
(`work-items.ts`). Counting marks would ask on a switch to a workspace with older reviews, and would
ask someone upgrading with reviews made before this existed. **Never twice:** the ask is recorded in
the renderer's storage the moment it shows, so an ignored ask is still an ask. If storage refuses
the write, it does not show at all, rather than risk a second time.

**Where things live.** `src/shared/feedback-ask.ts` (the words and `shouldAsk`, pure) and
`src/renderer/shell/FeedbackAsk.tsx` (the card and its host), drawn by `HostOverlays`. It does not
touch `src/shared/feedback.ts`, which the crash-report stack (#197 onward) reworks: the ask only
calls the existing draft.

**Checks** (`verify:onboarding`, plain tier), watched failing first (48/56: the missing module
failed the build of the whole block):
- `ask.1` only a review after the app opened asks; an old mark, an unreviewed item or an earlier
  ask never does; no em dash in its words;
- `ask.2` the rendered card: a region, the sentence, Prepare feedback and No thanks, nothing modal;
- `ask.3` the host records the ask as it shows, and the overlays wire Prepare feedback to
  `paletteActions.prepareFeedback()`.

**Not done here.** The guide's privacy page could say the app asks once (lane GD's file). No shot
scene yet.
