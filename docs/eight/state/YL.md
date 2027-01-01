# YL: light, sound and settings

## Done
- M1280: the settings sheet and its sections, names tinted in the prompt bar, a Switch. Log: `docs/build-log/m1280-settings-and-names.md`.

- M1281: what happens in a room is seen, and heard if you want: `one/feel/`. Log: `docs/build-log/m1281-what-happens-is-seen.md`.
- M1282: one light on every part; judged beside the prototype. Log: `docs/build-log/m1282-one-light.md`.
- M1283: accepted work folds into its room as you leave the proof. Log: `docs/build-log/m1283-accepted-work-goes-home.md`.
- M1284: no passing words over the buttons of what waits for you. Log: `docs/build-log/m1284-no-words-over-the-answer.md`.
- M1285: the light on paper is a gradient, since its blur was the dearest thing in a zoom (measured by YS). Log: `docs/build-log/m1285-light-without-blur.md`.

## Next
- If YS finds more to take out of a pinch, answer it quickly.
- The page check of M1281 was never tried on code broken on purpose.

## Blocked
Nothing.

## For other lanes
- **A settings section:** at the top of your `index.tsx`, `fillSection('voice', VoiceSettings)` from `../settings/sections`. Lines are in `settings/parts.tsx`, what is kept is `useSetting(id)`. A new setting goes in `src/shared/settings-schema.ts`.
- **Names in the prompt bar:** `marks` and `onOpenMark` on `PromptBar`. The label is what is read aloud: "Payments, a room".
- **To have something seen or heard, do nothing.** Write it in the room's record as you do anyway and `one/feel/` plays it. Keep `data-room-card`, `data-agent-id`, `data-proof-of` and `data-proof` on what you draw: that is how it finds the place. A kind that is missing: ask.
- **Light over the ground:** `rippleGround(x, y, mark, 'small' | 'slow' | 'wide')` from `@renderer/eight`.
- **Depth is in three names:** draw paper with `background: var(--z-glow), var(--z-sheet)` and `box-shadow: var(--z-edge), var(--z-lift-1)` and put `data-needs-you` on what waits for somebody; the amber light comes by itself.
- **A missing part or token:** ask in this lane's thread.

## By hand
VoiceOver on the sheet and on a tinted name. The sounds, on a real Mac, for a day.
