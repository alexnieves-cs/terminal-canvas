# M920: the window turns over

Lane MV of the [finish run](../finish/RUN.md). ⌘⇧O, or "Show the back of the window" in the palette, turns the
app's window round. On its back is a watch movement with one small movement for each agent.

## What changed

- **`src/shared/movement/`**: the plates (`layouts.ts`, solved offline by `scripts/movement/solve-layout.mjs`
  for 1, 2, 3, 4, 6, 8, 12, 16, 20 and 24 seats), who sits where, how gears mesh (`layout.ts`), and what
  state drives which part (`state.ts`). No React and no three.js.
- **`src/renderer/movement/`**: the parts (`parts.ts`), the scene (`movement-scene.ts`), the turn's numbers
  (`turn.ts`), the crew read off the app's stores (`useCrew.ts`), and the stage and view that Canvas mounts.

## What each part says

| Part | Recorded fact |
|---|---|
| Balance swinging | the agent is working; quicker with more in the last minute of the feed |
| Halo | its state, in the app's own colour; it breathes when a person is wanted |
| Gilded wheels | plan steps done; all three only when every step is |
| Mainspring | context left, for a chat whose CLI reported it |
| Beads by the halo | the task's checks: passed, failed, running, or run on an older version |
| Blue lever and rod | stopped behind another agent that is itself waiting on a person |
| Pinion down on the gold wheel | its task was accepted; the wheel turns a notch for each accepted task |

A part with no record behind it is not drawn. A terminal agent has no mainspring, because nothing
measured its context.

## Decisions

- **The front is the live app, not a picture of it.** A CSS transform built from the scene's own camera
  matrix lays it on the case. In the web build, four terminals kept their size through a turn there and
  back, with no call to `pty.resize`.
- **Seats are hashed, not dealt**, so the same crew makes the same watch, and a new agent moves nobody
  until the plate is full and a larger one is needed.
- **Raw three.js, drawn only while something moves.** Eight agents cost 144 draw calls and about 730,000
  triangles with shadows.

## Not measured

The frame rate on a real Mac. Every picture so far came from software drawing in a cloud container. The
scene lowers its own resolution when frames run long.
