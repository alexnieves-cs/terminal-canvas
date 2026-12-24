# M1220: a thing can be one line, short, or all of it, and a pinch goes between them

`<Depth>` in `src/renderer/one/depth/` draws one thing in up to three forms. Nothing in the app uses it yet: the agent's
screen is next, then the room, the plan and the proof through the lanes that own them. Behind `labs.oneZoom`.

- **The ways to do it.** Pinch or ⌘ scroll over it, one wheel click with ctrl, `+` and `-`, three marks (one slider), a
  press on its line, and a press on what says how much more there is. One control sets everything in the room.
- **Whose pinch it is** was agreed with the camera's lane. A card takes a push only when it has another form that way, and
  keeps it to its end, leaning when it runs out. The next push is the camera's, and what is the camera's stays so to its end.
  While the camera is moving no card takes one.
- **Your place.** Parts that are in two forms carry the same `data-at`. The one under the pointer is held there on every
  frame. Opened by its title or a key, its top stays and only what is below it moves.
- **What is remembered** is kept by room while anything of that room is on the page, and never written to disk.

## Traps

- A card is `overflow: clip`. With `hidden`, a list laid out as a grid squeezed every card to five pixels.
- The list is told it scrolled even when it did not move, or a list that follows its newest line stops knowing it is not at
  the end.
- A card that went away in the middle of a pinch handed the rest of it to the camera, which left the room. The rest of such a
  push is nobody's.
- A push that is the camera's is remembered. Weighed again at each event, a slow pinch reached it at half its speed.
- Two cards of one list can move at once, so what holds the list still is counted.
- A form that folds away lets go of the keyboard long before the movement ends, so where it was is read at the start.

## Measured

In a software-drawn window on the build machine, with thirty lists each writing a line on every frame, a frame spends about
4 ms on layout, and about 5.5 ms when a card is moving as well.

## Not done

- `<DepthRoom>` is not in `OneZoom.tsx` and the control for everything is not in `extras.tsx`: both files have other owners.
- Tried by hand on a real trackpad, or with a mouse wheel on a Mac, where one slow click may be too small to count as a whole
  form. The check sends one ctrl scroll through Chromium's own input, the rest as wheel events
  in the page.
