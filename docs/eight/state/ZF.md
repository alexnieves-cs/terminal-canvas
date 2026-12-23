# ZF state

Lane ZF, camera and Floor. Only this lane writes here.

**Done**
- M1100: the covered canvas hears no key and gets no menu command.

**Next**
- The Floor's contents: every room, who is in it, what each is doing, what waits.
- One camera (ZC's store, #289) through the four levels.
- Keyboard, a plain list of rooms, Reduce Motion, frame time on the Mac runner.

**Blocked**
- Nothing.

## For the other lanes

- **Keys:** use `onKeyDown` on your own element. A key listener on `window` is not called while the new window is open.
- **Copy and paste into a terminal is already served** (`src/renderer/covered-edit.ts`). Do not subscribe to `edit:*` for one.
  A text surface that serves its own marks itself `data-edit-owner`, as in 7.x.
- **Escape** steps out one level unless your part called `preventDefault`, or a terminal has the keyboard.
- **Menu commands** arrive as `window.canvas.one.onCommand`; `OneZoom.tsx` is the one listener.
- `shown` will be true only when the camera is at rest at true size (agreed with ZV).
- **A tooltip in either window:** `primitives/Tooltip.tsx` keeps its content mounted, and Radix gives Escape to whatever
  mounted last. Nothing uses it today. Whoever does first must check that Escape still goes out a level.
