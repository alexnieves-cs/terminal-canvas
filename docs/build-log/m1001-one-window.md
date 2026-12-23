# M1001: the frame of the One zoom window, and what its five parts agree on

`src/renderer/one/` holds the new window: a frame (`OneZoom.tsx`), one contract (`contract.ts`) and an empty
folder for each wave 1 lane. It opens when `labs.oneZoom` is on and has a button back to the current app.

## Decisions worth knowing

- **It covers the canvas and leaves it running.** Panels, sessions, tasks and every verb that starts an agent
  live in the canvas's hooks. A part calls those (`OneEngine`) and has no second way to do the same thing.
- **The app under it is `inert`, not unmounted or hidden.** Hiding it would refit every terminal to nothing.
- **An error in the new window costs the new window** (`OneZoomHost`). The canvas and its agents go on, and there is a way to turn it off.
- **It is loaded on demand.** With the switch off the app loads none of it (`verify:one` `one.lazy.1`).
- **What does the work is always mounted, apart from what shows it** (`Always`). Kept inside a level, the runner would stop when you
  stepped out of the room.
- The browser preview keeps rooms in memory, through the same rule for what may be saved as the app.

## What it does not do yet

- **The covered canvas still hears the keyboard.** Its shortcuts listen on `window`, in capture, and `inert` does
  not stop them. It is why a key can act on a panel nobody can see while the switch is on. Lane ZF's first job.
- Nothing is drawn beyond words. That is wave 1.

## Tested

In Chromium against `npm run dev:web`: on, a room listed, opened, Escape back to the floor, off again, and the shell
usable after. Not tested in Electron.
