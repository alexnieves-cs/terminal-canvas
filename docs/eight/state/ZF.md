# ZF state

Lane ZF, camera and Floor. Only this lane writes here.

**Done**
- M1100: the covered canvas hears no key and gets no menu command.
- M1101: the floor. Every room, who is in it, what each is doing, what waits, an agent crossing when lent.
- M1102: one camera through the four levels, by wheel, pinch, drag and keys, with Reduce Motion.

**Next**
- Look at the real room and proof under the camera, once they have landed.
- A real Mac by hand: a trackpad and VoiceOver. What is known and left is under "Not done" in the two logs.

**Blocked**
- Nothing.

## For the other lanes

- **Keys:** use `onKeyDown` on your own element. A key listener on `window` is not called while the new window is open.
- **Copy and paste into a terminal is already served** (`src/renderer/covered-edit.ts`). Do not subscribe to `edit:*` for one.
  A text surface that serves its own marks itself `data-edit-owner`, as in 7.x.
- **Escape** steps out one level unless your part called `preventDefault`, or the person has taken over the terminal it is in.
- **Menu commands** arrive as `window.canvas.one.onCommand`; `OneZoom.tsx` is the one listener.
- `shown` will be true only when the camera is at rest at true size (agreed with ZV).
- **Where the next level grows from:** `data-screen-of={panelId}` on a small screen, `data-proof-of={itemId}` on a card
  of work, on something focusable or around it. Going back out returns the keyboard there.
- Your part is drawn in a box of the window's size: scroll inside it, and keep the top 52 px and the bottom 128 px clear. A screen's
  box is already between them.
- **A tooltip in either window:** `primitives/Tooltip.tsx` keeps its content mounted, and Radix gives Escape to whatever
  mounted last. Nothing uses it today. Whoever does first must check that Escape still goes out a level.
