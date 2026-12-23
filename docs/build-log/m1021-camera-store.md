# M1021: the camera left React, and a pan or a zoom renders no panel

The viewport was `useViewport`'s state, so every wheel event rendered `Canvas` and every panel it draws. It is a
plain store now (`canvas/camera.ts`). A gesture writes it, one write a frame reaches the page
(`canvas/camera-paint.ts`), and React hears only the answers it asked for (`canvas/useCamera.ts`).

## What still renders during a pan

Leaves that draw the camera: the minimap, the off-screen pips, the readout, lane headers, other people's
cursors. Each sits in a `CameraView`, and nothing above it renders. `Canvas` itself renders when an answer it
asked for changes: a panel going live or resting, ports hidden, the chrome that would sit over a panel's rim. In
the check below, sixty frames of a pan rendered it zero times here; the check allows twelve, for a session's own
news, and fails at one a frame.

When it does, a panel's element is reused unless something that panel reads changed (`createPanelNodes`). That
needed the hooks whose results reach a panel to keep their identity: `usePalette`, `useLinkMode`, the flip and
the diagram's exporter each made a new object or function every render, and the palette's whole table of verbs
was rebuilt with them. The reuse has the opposite danger, a panel that shows an old fact, and the reviewer found
one: a task's card kept its old readiness when only the git reading behind it had changed. `verify-camera.cjs`
`camera.panels.1` names the kinds of change that must draw a panel again.

It had a second danger. Those objects were new on every render, so every hook that depended on one was rebuilt
with it, and a hook whose list was incomplete still worked. The React lint rule was run once over `canvas/` and
`palette/` for hooks that lost that help: one door the tests use was stale (`useTestDoors.ts`), and no verb of
the app was. What lint cannot see, a review found: the Connections pane drew its panel names and its "ago" times
only because the canvas kept redrawing it. It now asks for both. `camera.door.2` keeps the palette's list whole, but for twelve verbs named there by hand.

## For the level the four zoom levels are built on

`camera.flyToRect(rect, { clearOf, maxScale })` frames a rectangle and says whether it arrived; `camera.framing`
answers where that is, for a jump that ⌘[ should undo.
`camera.interrupt()`, `camera.subscribe(fn)`, `camera.onFlight(fn)`. The header of `camera.ts` is the guide.

A camera is made, not shared: `createCamera(start, { limits })` once per world, `paintCamera` for the elements
that world owns, `keepCamera` if its position should be saved. The 7.x canvas is the first user.

## What is different

- The zoom buttons and ⌘+ / ⌘− now stop a flight in progress, as the wheel always did. Before, the two wrote
  over each other until the flight ended.
- The camera is saved as it starts to move, at most every 150 ms while it moves, and once more when it stops. It was handed to the
  saver on every frame. Quitting or reloading within 150 ms of a movement loses that last stretch of it. It is not saved while a workspace switch is under way: that save used to be possible,
  and would have written the old workspace's panels into the new one.
- A pinch measures where the canvas is when it starts, and again after a resize or 200 ms without an event.
- A window that is covered or hidden is given few frames. A camera move there is painted after 50 ms at the
  latest, because an agent moves the camera too and what it asks next is measured on the page.
- Which terminals are live is worked out just after the frame is painted, not inside it.

## The checks

- `scripts/verify-camera.cjs`: the store on its own.
- `scripts/verify-camera-app.cjs`: the built app with six terminals, a chat, a note, a file and a browser. It
  counts the renders of every panel, and of the canvas, through a pan, a pinch and a drag, and expects none from
  a panel that did not change detail. It runs nightly, with the other checks that need a window.
- `scripts/lib/canvas-source.cjs` now stops on any hook of Canvas it neither puts back nor names.

## Before and after on a Mac

Thirty terminals printing, five runs each of this change (35ab1a3) and `dev` before it, in one job on the CI
runner's virtual M1. Milliseconds a frame; "slow" is the share of frames over 25 ms.

| | p50 before | after | p95 before | after | slow before | after |
|---|---|---|---|---|---|---|
| nothing moving | 17.6 | 17.4 | 33.6 | 33.7 | 26.5% | 27.2% |
| a flight | 17.8 | 17.3 | 34.3 | 33.7 | 29.1% | 27.6% |
| a pan | 16.7 | 16.7 | 37.7 | 28.7 | 13.4% | 5.4% |
| a zoom | 17.9 | 16.8 | 51.6 | 34.0 | 36.2% | 12.3% |
| a pinch | 32.1 | 17.5 | 65.9 | 48.0 | 58.7% | 31.6% |

Memory fell from about 1,160 MB to 1,060. A pan now drops fewer frames than the same terminals do with nothing
moving. There are fewer slow frames in a zoom and a pinch, and the ones that remain are style work, about 25 ms
of each, where before they were half that, and the rest was React's and the wheel's measuring; what asks for it was not traced.

The same job again, on a machine that was having a better hour (e387ac6): slow frames went from 4.7% to 1.4% in a
pan, 19.5% to 10.3% in a zoom and 43.9% to 27.7% in a pinch; p95 from 20.8 to 18.8, 36.3 to 33.4 and 50.4 to 47.8.
So every moving phase is better in both, and how much better depends on the machine. Every
phase still misses 16.7 ms at p95. How the camera is saved changed once more after that, and was not measured apart.
