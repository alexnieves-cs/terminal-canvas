# M1279: the levels beside you stay drawn, so a movement finds them drawn

With thirty agents at work, 5 to 15 of 100 frames of a pinch or a flight took over 50 ms, and the longest over half a second.
Hardly any of it was ours to compute: the graphics process was making pixels. A level that is hidden has none, so the floor
under a room, and the room under a screen, were drawn from nothing in the middle of the movement that needed them.

Now a level that is in the page is always drawn. Where it is not to be seen it stands at an opacity of 0.001, which the
colours round away, on a layer of its own. It is inert and takes no press, and the shapes that turn for ever in it wait.
What comes in once does run there, so a room made ready under the pointer is whole when it is opened.

The camera also asks less of the page while a hand moves it: where the stage lies, and what scrolls under the pointer, was
read at every wheel event, and the browser worked out the frame it had just been given and then did it again.

**On the Mac runner** (Actions, `bench-panels`, `what: one`, four runs each, 15 terminals and 15 chats, run 53116326625):

| | 95 of 100 frames under | longest | over 50 ms |
|---|---|---|---|
| pinch | 100 ms, now 43 | 797 ms, now 268 | 112 of 1156, now 50 of 1410 |
| fly | 83 ms, now 50 | 496 ms, now 302 | 90 of 1087, now 61 of 1337 |
| pan | 48 ms, now 50 | 415 ms, now 166 | 49 of 1266, now 66 of 1398 |
| at rest in a room | 33 ms, now 33 | 150 ms, now 248 | 12 of 1274, now 17 of 1228 |
| at rest on a screen | 19 ms, now 32 | 195 ms, now 164 | 11 of 1360, now 23 of 1279 |
| an empty window | 33 ms | | |

A run before it said the same of a pinch (117 to 50) and a flight (84 to 53). At rest on a screen both runs were a little
worse: single runs of that swing between 18 and 50, so how much is the room drawn behind it is not settled. The goal (20 ms,
none over 50) is still missed in every movement.

**Tried on the Mac and dropped.** The paper and the words that fade, in eight steps: no difference. The same on layers of
their own: half as many frames. No animation at all while the camera moves: no difference.

**What can go wrong.**

- At an opacity of nothing the browser draws nothing, and the gain is gone without a word. `visibility: hidden` is the same.
  `zoom.unseen.1` reads what the camera wrote, and compares two pictures of a room, with the floor under it and without.
- Something new that turns for ever inside a level has to join the list in `camera.css`, or it turns unseen. `zoom.unseen.2` sees that on the floor only.
- An animation that comes in once must not be paused there: held at its first moment it is drawn as nothing.
- A list flicked before Escape still coasts. Wheel events in a flight are asked what they scroll, or they turn the flight round. One that
  coasts on after the flight has landed still counts as a zoom, as before; so does a tall floor scrolled just before a room is pressed.
- Letters on a layer of their own are smoothed in grey. Linux smooths them in colour otherwise; the Mac is asked for grey anyway.
- A drawn level costs graphics memory, and a change in it is painted though nobody sees it. In a container without a graphics
  card a room at rest took about twice the graphics work; on the Mac runner see the table.
