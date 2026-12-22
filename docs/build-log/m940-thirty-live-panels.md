# M940: thirty live panels, measured, then made cheaper

The weekly handcheck said thirty live panels had slow frames of about 50 ms on the CI Mac against a
16.7 ms target. It could not say why. This milestone adds a bench that can, and removes the biggest
cause it found.

## The bench

`node scripts/bench-panels.cjs` opens the built app with thirty agents printing and times the
canvas at rest, a flight between panels, a pan, a zoom (3% a frame) and a pinch (6% a frame). It first times
the same window with no panels (`bare`), which is the floor this machine can reach. It prints frame times and memory. A second, separate pass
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

## The first cause

The stylesheet asked questions such as `.shell:has(.board-pane)` and
`.canvas:has(> .world [role="menu"])`. When a `:has()` sits high in the page, the browser has to ask
it again whenever any element below is added or removed. A terminal does that on every line it prints. Each time, about half
of the page's elements were restyled. Taking away only some of these rules changed nothing
measurable: one is enough to keep the cost, so they go together.

## The first fix

- `canvas/ancestor-mark.ts`: the element that `:has()` was looking for marks its ancestor itself, in the
  commit that mounts it and before paint. The live terminal's frame carries `data-live-slot`.
- `styles.css`: the same rules, same weight and order, keyed on those marks.
- A pan no longer measures the canvas on each wheel event. Only a zoom has a point to zoom about.
- A panel measures its header only while a tier fade is drawing, not on every render.

No terminal is resized and no output is dropped; nothing in the session layer changed.

`:has()` rules whose subject is small (a menu, a row, a chat body) stay. `.panel:has(.panel__chrome:active)`
stays too: measured with and without it, the style time was the same.

`verify:styles` `marks.has.1` keeps page-wide `:has()` out, and `marks.names.1` / `marks.hold.1` keep the
marks and the rules that read them in step.

## The second cause, and its fix

A zoom was still slow. `--chrome-scale` and `--far-scale` sat on `.world` and changed on every zoom frame,
and every element of every panel inherits them, so each frame restyled all of it.
`canvas/held-scale.ts` holds the value those two are computed from until the zoom has moved 10%, and
settles it exactly 120 ms after the zoom stops. Panel names therefore change size in a few steps during a
zoom and are always the right size at rest (`verify:viewport` `held.scale.1`).

Two things were tried and dropped: `will-change: transform` on the world was slower, and stopping the
variables from inheriting inside a panel barely helped.

## Before and after, on one Mac

Five runs of each, in turns in one job, same app except for M940's changes
([run](https://github.com/alexnieves-cs/terminal-canvas/actions/runs/50948527924)). All frames pooled:

| Phase | fps before | fps after | p95 before | p95 after | median of the five p95s, before → after |
|---|---|---|---|---|---|
| bare (no panels) | 50.8 | 52.8 | 33.4 ms | 33.3 ms | 33.4 → 33.3 ms |
| rest | 44.7 | 48.1 | 34.5 ms | 33.5 ms | 34.1 → 33.3 ms |
| flight | 30.4 | 39.5 | 84.0 ms | 35.4 ms | 100.4 → 33.8 ms |
| pan | 23.4 | 32.7 | 117.7 ms | 81.0 ms | 84.3 → 83.4 ms |
| zoom | 10.0 | 25.2 | 200.6 ms | 99.2 ms | 200.6 → 97.7 ms |
| pinch | 10.8 | 21.1 | 233.0 ms | 100.0 ms | 182.7 → 68.6 ms |

Style work in a slow frame went from 17.3 to 4.4 ms in a pan, 27.7 to 12.5 in a zoom and 30.6 to 16.0 in a
pinch. **Memory did not change**: 1197–1242 MB before, 1102–1411 after.

**The target is still missed.** 16.7 ms at p95 is not met in any phase. On this machine the empty window
misses it too (33 ms), so at rest and in a flight thirty panels now cost about what no panels cost.
Pan, zoom and pinch are still clearly above that floor.

How far to trust it: the machine is noisy. Across the five runs one phase's p95 ranged from 34 to 149 ms
(pan, after), and in the fourth pair the new code's zoom and pinch were the slower ones. Two earlier jobs
of five runs each, before the held scale, agreed on the direction for flight and pan but not on the size,
and showed no reliable gain for pinch. A real Mac with a real graphics card has not been measured.

## What is left

In a slow pan frame 16 of about 32 ms is React rendering, because the camera is React state and a pan
renders the canvas. In a zoom, 15 ms is still the wheel handler's own measurement of the canvas box.
Those are the next two places to look.
