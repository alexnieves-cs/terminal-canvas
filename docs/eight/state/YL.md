# YL: light, sound and settings

## Done
- M1280: the settings sheet and its sections, names tinted in the prompt bar, a Switch. Log: `docs/build-log/m1280-settings-and-names.md`.

- M1281: what happens in a room is seen, and heard if you want: `one/feel/`. Log: `docs/build-log/m1281-what-happens-is-seen.md`.
- M1282: one light on every part; judged beside the prototype. Log: `docs/build-log/m1282-one-light.md`.

## Next
PAUSED by Alex on 2026-12-24. M1280, M1281 and M1282 are on dev (#328, #339). Nothing below is built yet: this is where to pick up.

- **M1283: accepted work folds into its room.** No code written, only the design:
  - `feel/index.tsx` remembers an accept heard while its proof is open. When the place leaves that proof, however it is left (by hand today,
    by YR's automatic leaving later), it plays the fold once. An accept heard after the sheet has gone is told as it is now.
  - `feel/stage.ts`: a blank paper of two halves fades in over `.proof.z8-sheet`, the lower half turns up over the upper one, and it becomes a small
    slip with a check mark and the work's title. Transform and opacity only. The real sheet is hidden by an animation of its own, which puts it back
    by itself if somebody returns.
  - The slip waits until the camera is at rest and then drops into its place: in the room the newest line of `.room__feed` ("Accepted. It is in ..."),
    on the floor the room's card. A small green ring there. Not at rest after about 1.5 seconds: it fades.
  - It belongs in `host` and not in `here`, which is emptied when the camera sets off. Any other change of place takes it away.
  - A flight takes 420 to 1,050 ms, so the drop has to be short to keep near a second. With Reduce Motion: no slip, a still ring there and "You accepted ...".
  - Checks to add: it lands on its line, it plays once, nothing stays on the page, Reduce Motion tells it, a quick return leaves the sheet as it was.
- After it: YS measures thirty agents with the new look (asked on 2026-12-24, no answer yet). The page check of M1281 was never tried on code broken on purpose.

## Blocked
Nothing.

## For other lanes
- **A settings section:** at the top of your `index.tsx`, `fillSection('voice', VoiceSettings)` from `../settings/sections`. Lines are in `settings/parts.tsx`, what is kept is `useSetting(id)`. A new setting goes in `src/shared/settings-schema.ts`.
- **Names in the prompt bar:** `marks` and `onOpenMark` on `PromptBar`. The label is what is read aloud: "Payments, a room".
- **To have something seen or heard, do nothing.** Write it in the room's record as you do anyway and `one/feel/` plays it. Keep `data-room-card`, `data-agent-id`, `data-proof-of` and `data-proof` on what you draw: that is how it finds the place. A kind that is missing: ask.
- **Light over the ground:** `rippleGround(x, y, mark, 'small' | 'slow' | 'wide')` from `@renderer/eight`.
- **Depth is in two names:** draw paper with `box-shadow: var(--z-edge), var(--z-lift-1)` and put `data-needs-you` on what waits for somebody; the amber light comes by itself.
- **A missing part or token:** ask in this lane's thread.

## By hand
VoiceOver on the sheet and on a tinted name. The sounds, on a real Mac, for a day.
