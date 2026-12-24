# YL: light, sound and settings

## Done
- M1280: the settings sheet and its sections, names tinted in the prompt bar, a Switch. Log: `docs/build-log/m1280-settings-and-names.md`.

## Next
- M1281: the moments, in `one/feel/`: one list, one player, a switch for light and one for sound.
- Accepted work landing (needs YR's proof to leave by itself; agreed), handed-over work travelling.
- The look beyond the prototype, judged beside it.

## Blocked
Nothing.

## For other lanes
- **A settings section:** at the top of your `index.tsx`, `fillSection('voice', VoiceSettings)` from `../settings/sections`. Lines are in `settings/parts.tsx`, what is kept is `useSetting(id)`. A new setting goes in `src/shared/settings-schema.ts`.
- **Names in the prompt bar:** `marks` and `onOpenMark` on `PromptBar`. The label is what is read aloud: "Payments, a room".
- **A missing part or token:** ask in this lane's thread.

## By hand
VoiceOver on the sheet and on a tinted name.
