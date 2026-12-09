# M741: what main and the CLI say, as sentences

M647 rewrote about 1,400 renderer and shared strings that joined two clauses with a spaced em dash,
and left `src/main` and `src/cli` for a later pass. This is that pass: about 280 string literals,
mostly refusal reasons and notes a person reads in a toast, a sheet or the terminal (`tc`), plus
the tray menu.

- `X — do Y` became `X; do Y`. The two "not delivered" notes use a colon, matching the renderer's
  own fallback (`chat-model.ts`). The tray tooltip is `Terminal Canvas · 3 need you`.
- Kept on purpose, as M647 kept them: TITLE separators that name a thing rather than join two
  clauses (`presets.ts`'s auto names, preset labels and subtitles, which `verify:layout` 38/40 read;
  the team record title in `permissionRecordTitle`'s form), log lines (`console.*`), comments, and
  `world-sim.ts`, the scripted demo night.
- A merge receipt's title and the share consent's detail use a colon, since they introduce a list.
- New check: `verify:a11y unslop.copy.main.1` fails on any spaced em dash in a string literal in
  `src/main` or `src/cli`, outside the files above.

No goldens: nothing here is drawn at rest.
