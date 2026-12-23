# ZC: Split the canvas, move the camera out of React (M1020–M1029)

`Canvas.tsx` is 3,923 lines, and the camera is React state, so every pan and zoom step renders the whole
canvas. The new design is one continuous zoom, so this has to be fast before anything is built on it.

**Done when**
- **A pan and a zoom render no panel.** A check counts panel renders during both and expects zero, except
  where a panel really changes detail level.
- The camera lives in a store outside React. The world layer's transform is written straight to the DOM once a
  frame. React reads the camera only through a selector that changes when its answer changes.
- `Canvas.tsx` is under 1,500 lines, split by job.
- The app behaves the same: every canvas suite passes, and `bench-panels` is run before and after inside
  one Mac job, five runs each, with the numbers written down whatever they are.
- The camera store has a small documented way to fly to a rectangle, interrupt a flight, and subscribe. ZF
  builds the four levels on it in wave 1.

**Watch for**
- `src/renderer/canvas/CLAUDE.md`: hooks were split at exactly their old position because some refs are
  assigned below where they are created. Reordering one makes a ref read null, silently.
- `CLAUDE.md`, Gotchas: drag deltas, `applyDrag`, `ctrlKey` pinch. `docs/build-log/m940-thirty-live-panels.md`
  has what was already tried.
- Tiering, the minimap, snapping, wires, presence and the saved camera all read the viewport.
- About 27 scripts read `Canvas.tsx` as text. Update what they read; do not loosen them.
- Merge in steps: the split first with no change in behavior, then the camera.
