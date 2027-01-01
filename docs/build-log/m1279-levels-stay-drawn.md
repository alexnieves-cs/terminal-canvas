# M1279: the levels beside you stay drawn, so a movement finds them drawn

With thirty agents at work, 5 to 15 of 100 frames of a pinch or a flight took over 50 ms, and the longest over half a second.
Hardly any of it was ours to compute: the graphics process was making pixels. A level that is hidden has none, so the floor
under a room, and the room under a screen, were drawn from nothing in the middle of the movement that needed them.

Now a level that is in the page is always drawn. Where it is not to be seen it stands at an opacity of 0.001, which the
colours round away, on a layer of its own. It is inert and takes no press, and the shapes that turn for ever in it wait.
What comes in once does run there, so a room made ready under the pointer is whole when it is opened.

The camera also asks less of the page while a hand moves it: where the stage lies, and what scrolls under the pointer, was
read at every wheel event, and the browser worked out the frame it had just been given and then did it again.

**On the Mac runner** (Actions, `bench-panels`, `what: one`, three runs each, 15 terminals and 15 chats):

| | 95 of 100 frames under | longest |
|---|---|---|
| pinch | 117 ms, now 50 | 901 ms, now 216 |
| fly | 84 ms, now 53 | 1187 ms, now 165 |
| an empty window there | 33 ms | |

So the goal (20 ms, none over 50) is still missed in every movement. What an empty window misses there is the machine's.

**Tried on the Mac and dropped.** The paper and the words that fade, in eight steps: no difference. The same on layers of
their own: half as many frames. No animation at all while the camera moves: no difference.

**What can go wrong.**

- At an opacity of nothing the browser draws nothing, and the gain is gone without a word. `visibility: hidden` is the same.
  `zoom.unseen.1` reads what the camera wrote, and compares two pictures of a room, with the floor under it and without.
- Something new that turns for ever inside a level has to join the list in `camera.css`, or it turns unseen (`zoom.unseen.2`).
- An animation that comes in once must not be paused there: held at its first moment it is drawn as nothing.
- A list flicked before Escape still coasts. Wheel events in a flight are asked what they scroll, or they turn the flight round.
- Letters on a layer of their own are smoothed in grey. Linux smooths them in colour otherwise; the Mac is asked for grey anyway.
- A drawn level costs graphics memory, and a change in it is painted though nobody sees it. In a container without a graphics
  card a room at rest took about twice the graphics work; on the Mac runner rest showed no steady difference.
