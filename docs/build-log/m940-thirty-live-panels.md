# M940: thirty live panels, measured, then made cheaper

The weekly handcheck said thirty live panels had slow frames of about 50 ms on the CI Mac against a
16.7 ms target. It could not say why. This milestone adds a bench that can, and removes the biggest
cause it found.

## The bench

`node scripts/bench-panels.cjs` opens the built app with thirty agents printing and times four things:
the canvas at rest, a flight between panels, a pan and a pinch. It prints frame times and memory. A second, separate pass
records a trace and a CPU profile, looks only at frames over 25 ms, and says what the main thread did in
them. The two passes are apart because tracing slows the thing it measures.

`--base <dir>` measures a second tree in the same run, taking turns. That is the only comparison worth
reading: the CI Mac's graphics card is virtual, and the same code there differs by more than a third
between two runs of the same job (pinch p95 118 and 183 ms for identical app code). `.github/workflows/bench-panels.yml` runs
the pull request's tree against its base on one Mac.

## What the Mac said before any fix

| Phase | p50 | p95 | Frames over 25 ms |
|---|---|---|---|
| rest | 17.4 ms | 33.7 ms | 27% |
| flight | 17.9 ms | 35.2 ms | 29% |
| pan | 19.0 ms | 54.5 ms | 48% |
| pinch | 66.7 ms | 117.9 ms | 98% |

About 1.2 GB. In a slow pan frame, 19 of 38 ms were inside one `getBoundingClientRect` in the wheel
handler; in a slow pinch frame, 44 of 73 ms. Measuring a box is not slow. It makes the browser finish
the restyling it owes first, and that was the cost.

## The cause

The stylesheet asked questions such as `.shell:has(.board-pane)` and
`.canvas:has(> .world [role="menu"])`. When a `:has()` sits high in the page, the browser has to ask
it again whenever any element below is added or removed. A terminal does that on every line it prints. Each time, about half
of the page's elements were restyled. Taking away only some of these rules changed nothing
measurable: one is enough to keep the cost, so they go together.

## The fix

- `canvas/ancestor-mark.ts`: the element that `:has()` was looking for marks its ancestor itself, in the
  commit that mounts it and before paint. The live terminal's frame carries `data-live-slot`.
- `styles.css`: the same rules, same weight and order, keyed on those marks.
- A pan no longer measures the canvas on each wheel event. Only a zoom has a point to zoom about.
- A panel measures its header only while a tier fade is drawing, not on every render.

No terminal is resized and no output is dropped; nothing in the session layer changed.

`:has()` rules whose subject is small (a menu, a row, a chat body) stay. `.panel:has(.panel__chrome:active)`
stays too: measured with and without it, the style time was the same.
