# M1491: how long a room takes to be drawn for the first time, and why it stays as it is

Pressing a room that is not in the page yet builds it from nothing in the first frame of the flight. `scripts/bench-one.cjs`
now times that, six presses a run: what React does, what style and layout are left after it, and then the time to the start of
the frame after the one that shows the room. That last part waits for the screen, so it moves in steps of about a frame (17 ms).

**On the Mac runner** (run 53122344300, 15 terminals and 15 chats, about 490 things in the room, 18 presses each, medians
worked out from the presses in its log; the bench prints them itself now):

| | dev | with the early layouts taken out |
|---|---|---|
| React, and any layout asked for in it | 18.5 ms | 19 ms |
| style and layout left after it | 0 ms | 0 ms |
| all, to the frame after the one that shows it | 43 ms | 48 ms |
| the longest | 143 ms | 130 ms |

**Tried and dropped.** In the Linux container more than half of a press was layout asked for too early, by five places one
after another: the floor's crossing, the choice's sliding mark, the height of every screen, the talk's scroll, the focus. With all five
waiting, a press cost 30 ms there, not 40. On the Mac nothing was gained: the first row is the one to go by, since the third
cannot show a few ms. So none of it was kept: the layout is
needed anyway. (Nothing was left after React in
either column, so something may still have asked for it early there. The run does not say.) And five places that wait for it are five more ways to draw a wrong first picture.

What is left of a first drawing is the room itself. Drawing fewer things in it is the way to make it cheaper.
