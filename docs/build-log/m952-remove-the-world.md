# M952: the World is gone

Lane FD of the [finish run](../finish/RUN.md). The app had two 3D views of the same agents. The back of
the window (M920) is the one that belongs to it, so the World was removed instead of kept as an extra.

## What went

- `src/renderer/world/`, its robot model, its settings switch, its shortcuts (⌘⇧W, `[`, `]`, `L`), its
  rows in the palette and menus, **View in World** and **Show in World**.
- `src/shared/{attention-line,repo-shape,world-space}.ts` and `src/main/repo-shape.ts` with the
  `git:shape` channel: the World was their only reader.
- 336 style rules, and `@react-three/drei`, which nothing else imported.
- `verify:world`, `verify:world-lens`, `verify:rd-w0` to `rd-w6`, their shot scenes and the
  `world-guard` agent.

## What stayed, and where it lives now

- The agent store and its journal: `src/renderer/feed/`. The watch reads both. Their checks moved to
  `verify:feed` and keep their `world.*` ids, because the load-bearing entries cite them.
- One attention cursor for ⌘J and the pill: `src/renderer/canvas/attention-cursor.ts`.
- Which fields and overlays own a key press: `src/renderer/movement/key-owners.ts`.
- The channel names `world:events` and `world:status`. They name the feed, not the view.
- A saved layout with the old `labs.world` setting loads as before; the key is ignored.

## Two bugs found on the way

An earlier removal (Sheets) had left an unmatched `}` in `styles.css`. A browser recovers by dropping the
next rule without a word. The stylesheet now parses cleanly.

The Mac run failed now and then on "a click focuses the terminal". The Mac runner has Reduce Motion on,
and that rule gave every element a `.01ms` transition. `transition-property` starts as `all`, so an
inherited `visibility` reached each child only after its parent's transition had ended: one frame per
level. A terminal shown again after a zoom had a hidden textarea for about a dozen frames, and `focus()`
on a hidden element does nothing. The rule is `0s` now (`verify:styles` `reduced.transition.1`). Before the
fix three of eight runs failed; after it ten of ten passed.
