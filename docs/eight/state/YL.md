# YL: light, sound and settings

## Done
- M1280: the settings sheet and its sections, names tinted in the prompt bar, a Switch. Log: `docs/build-log/m1280-settings-and-names.md`.

- M1281: what happens in a room is seen, and heard if you want: `one/feel/`. Log: `docs/build-log/m1281-what-happens-is-seen.md`.

## Next
- Accepted work folding into its room (needs YR's proof to leave by itself; agreed).
- The look beyond the prototype, judged beside it.

## Blocked
Nothing.

## For other lanes
- **A settings section:** at the top of your `index.tsx`, `fillSection('voice', VoiceSettings)` from `../settings/sections`. Lines are in `settings/parts.tsx`, what is kept is `useSetting(id)`. A new setting goes in `src/shared/settings-schema.ts`.
- **Names in the prompt bar:** `marks` and `onOpenMark` on `PromptBar`. The label is what is read aloud: "Payments, a room".
- **To have something seen or heard, do nothing.** Write it in the room's record as you do anyway and `one/feel/` plays it. Keep `data-room-card`, `data-agent-id`, `data-proof-of` and `data-proof` on what you draw: that is how it finds the place. A kind that is missing: ask.
- **Light over the ground:** `rippleGround(x, y, mark, 'small' | 'slow' | 'wide')` from `@renderer/eight`.
- **A missing part or token:** ask in this lane's thread.

## By hand
VoiceOver on the sheet and on a tinted name. The sounds, on a real Mac, for a day.
