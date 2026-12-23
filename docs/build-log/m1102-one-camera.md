# M1102: one camera goes through Floor, Room, Screen and Proof

Wheel, pinch, drag and keys move one camera. Zooming in on a thing goes to that thing, and a flight can be stopped at
any moment and comes back exactly.

## How it works

- **Every level is drawn in a box of the window's own size** (`one/camera/levels.ts`, pure). The floor's box is the
  world. A room's sits over its card, shrunk to it. A screen's or a proof's sits over its tile in the room. So a flight
  never changes the size of anything and no terminal is refitted. **At rest the camera and the box cancel out**, and
  the level has no transform at all: text is drawn at its true size.
- **The camera is ZC's store**, an instance of its own. A frame of a flight writes transforms and renders nothing in React.
- **Never a blank.** The next level is in the page before the camera moves: at a press, at the first turn of a wheel,
  and when a room is pointed at or tabbed to. It is solid before the one it grows out of starts to go.
- **The room or tile to go to is chosen when a push starts and kept**, so what you zoom into cannot change under your hand.
- **A push is judged by its direction**: a clear one goes on to the next level, a nudge goes back.
- **Whoever speaks last wins.** A key or a press during a push ends the push. A push during a flight in goes no further than
  that flight was going. The room drawn ahead for the keyboard is never what a push under the pointer goes to.
- **The floor comes back to where it was scrolled**, unless the room you come from is not in that view.
- A room dragged aside has the next one drawn beside it before you let go.
- **At the last level a small pinch moves nothing**: to move is to be in flight, and in flight a terminal you have taken over is put away.
- A wheel over something that scrolls scrolls it, and at its end it does not turn into a zoom. A pinch always zooms.
- **Keys**: Enter or + goes in to what has the keyboard, Escape or − goes out, ⌘0 goes to the floor. In a terminal you have taken over, every
  key without ⌘ is the program's. Going out, the keyboard returns to what you had opened.
- A level you are not at is `inert`: not read out, not reached by Tab.
- **Reduce Motion**: no flight. The place changes and fades in over 200 ms.

## For the parts inside it

- `data-screen-of={panelId}` on a small screen and `data-proof-of={itemId}` on a card of work say where the next level
  grows from. Without them it grows from the middle.
- `shown` is true only at rest at true size.
- Your box is the window's size. Scroll inside it. The top 52 px are the levels and the
  window's drag area, the bottom 128 the prompt bar. A screen is given what is between them.

- A screen's buttons (`.zv-hud`, `.zv-ask`) rise with the prompt bar as it grows. They go over the terminal: making it
  smaller would signal its program at every line typed. The terminal is isolated (`isolation`): drawn by the graphics card it stacks
  layers of its own, and on a Mac those were over the buttons and took the press.

## The app's toasts

The window makes `.app` inert, and the toasts were drawn in it: seen, not closable, not read out. `CanvasToaster` now
draws on the body, above this window and clear of the prompt bar. In the current app they are where they were.

## Traps

- Whatever takes the camera from a flight must see that something still lands, or the window stays deaf to the pointer.
- The browser blurs what becomes `visibility: hidden` and gives the keyboard to nobody. The stage takes it first.

- `.one-stage` is `overflow: clip`. A `hidden` box is still scrolled by the browser when focus lands outside it, and
  the whole camera is then off by that much.
- A card reached by keyboard that is already in view must still stop a scroll under way to the card before it.

- A room's layer writes on its card as it opens. Whatever takes the layer away must give the card back, or it stays blank.

- Coming back from another app, the browser gives the keyboard to the card that had it, and that is a focus event like any
  other. The floor does not scroll for it (`away` in `ZoomStage.tsx`), nor when the camera itself gives the keyboard back.

## Not done

- A flight back to the floor that ends while another app is in front: on return the floor still scrolls to the card. `give()` gets no focus
  event then. Setting `away` there when the page has no focus should do it.
- `away` is cleared only by a focus inside the stage. If code moves the keyboard to the prompt while the window is away, the next Tab back
  to a card does not scroll to it once.
- A room added during a flight from one agent's screen to another room's shows the bare ground for a few frames.
- A question's box rises with the prompt with no upper limit. In a window of 800 by 560, with a trouble line, a draft of eight
  lines and nine files, its answers are above the window until the draft is shorter.
- A tall floor dragged with the mouse during the flight back to it returns to where it stood when it is let go. The wheel is ignored then.
- A room dragged aside and back with the mouse leaves the keyboard on the room, not on the tile that had it. A pinch or a wheel gives it back.
- The floor does not count a request the room's rule allows, also when the runner will not answer it: an agent whose folder is
  outside its present work.

## Tested

`verify:one-floor` (plain): the geometry and what each hand means. `verify:one-floor-zoom` (Electron, the real app):
wheel, pinch, slide, keys, a flight stopped halfway, six changes of mind in a row, every painted frame of a flight,
Reduce Motion, a window made smaller. Not tested: a real trackpad.

## Frame time

`verify:one-floor-page` measures thirty agents in six rooms, with all their shapes moving. On the Mac CI runner, three rounds:

| | median | p95 of each round | slowest frame |
|---|---|---|---|
| At rest | 16.7 ms | 18.7, 18.8, 18.7 | 39 ms |
| Flying in and out | 16.7 ms | 18.7, 33.4, 19.3 | 99 ms |
| Zooming by hand | 16.7 ms | 18.7, 18.7, 18.7 | 66 ms |

There is no "before" for the floor, which is new. The nearest is the current app's canvas with thirty live terminals
(M940), and it is not the same work: a card has shapes and words where a panel has a terminal. A room full of live
screens has not been measured under the camera.
